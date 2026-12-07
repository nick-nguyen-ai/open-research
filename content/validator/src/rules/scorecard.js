import { isDeepStrictEqual } from "node:util";
import { basename, relative } from "node:path";
import { combine, dimensionsBlock, effective, ReviewOutputError } from "../combine.js";
import { fingerprint, FingerprintError, manifest } from "../fingerprint.js";
import { activeRulings } from "../rulings.js";
import { formatErrors, getValidator } from "../schemas.js";
import { applicableChecks, typeConfig } from "../standard.js";

// Scorecard verification (spec 5.5, 6.2, 6.6 step 3; B03, B10, B14, N31). What it proves: that a scorecard's
// recorded combined result, failed list and decision (the original decision) follow from its own recorded answers,
// that it is bound to the contribution's current content and the current standard, and that its effective decision,
// after the editors' rulings bound to it, is `pass`. What it does NOT prove: that a reviewer produced the answers (an
// author can hand-write a self-consistent all-pass round), or that the handle on it belongs to the person who ran it
// (an author can add a handle to `authors` and sign with it). The spec admits both limits. The rule is not itself a
// configured check, so it owns no check id and its findings carry `rule: "scorecard"` and no `check` (the report
// groups them by rule). That no scorecard on main is edited is the invariant `scorecard-immutable.js`.
//
// It is a publication rule, and it needs an explicit scope, which only CI gives: with `ctx.scope` null (a push to
// main, `a4e check`, `review prepare`, `submit`) it does nothing. `ctx.scope` must hold two Sets; anything else
// throws, so it never passes silently.
// - Ids in `scope.changed`: schema, numbering, the chain of previous rounds, and for the latest author round the
//   fingerprint, manifest, standard versions, recomputed original decision, effective decision and who ran it. An
//   earlier round is kept as history, whatever standard it was made with; only the latest round decides (B10). A
//   changed contribution with no author scorecard is a finding.
// - Ids in `scope.records` and not in `scope.changed` (reached only by a changed ruling): each role's latest round's
//   effective decision, from the scorecard's own `combined` and `failed`, as a notice. Nothing is compared with the
//   current content or standard, so a record-only pull request never measures an old contribution by a newer rubric.
//   A ruling bound to a scorecard the contribution lacks is the records rule's finding, not reported again here.
//   The runner gives publication rules only the changed contributions; these come from `ctx.allContributions`.
// Independent scorecards (reviews/independent/) are verified from Stage 4.
export const CHECKS = [];
export const KIND = "publication";

const RULE = "scorecard";
const CANONICAL = /^round-[0-9]{2}\.json$/;
const MAX_LISTED = 10;
// A round number for a message: whole digits (never 1e+23), cut after 12 digits; a number beyond float range is named as such.
function roundText(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "a number too large to print";
  const digits = BigInt(Math.trunc(n)).toString();
  return digits.length > 12 ? `${digits.slice(0, 12)}...` : digits;
}
const ids = (failed) => (Array.isArray(failed) ? failed.map((f) => f?.id) : []);

const finding = (file, message, fix) => ({ file, rule: RULE, message, fix });

// ---- the effective decision (spec 5.5, 6.2, 6.5) ---------------------------------------------------------------

// The rulings that apply to one scorecard: those the ruling schema accepts, active (not superseded), and bound to
// this contribution and this scorecard file with its fingerprint, role and round. Any other ruling has no effect
// here; the records rule reports the ones that are wrong.
function boundRulings(content, c, round) {
  const validate = getValidator("ruling");
  const path = relative(c.dir, round.file).split(/[\\/]/).join("/");
  const card = round.data;
  return activeRulings((content.rulings ?? []).filter((r) => validate(r.data))).filter((r) => {
    const d = r.data;
    return d.contribution === c.dirName && d.scorecard === path && d.fingerprint === card.fingerprint &&
      d.role === card.run_by?.role && d.round === card.round;
  });
}

// The effective decision of one scorecard as it was recorded: its own `combined` and `failed`, the rulings bound to
// it, and whether its type's dimensions block (a fact about the type, never the current minimums; ruling S3-8).
// Throws TypeError when the recorded result does not fit its type.
function effectiveOf(content, c, round) {
  const { data } = round;
  const original = { combined: data.combined, failed: data.failed, decision: data.decision };
  return effective(original, boundRulings(content, c, round), { blocksOnDimensions: dimensionsBlock(data.type) });
}

const plural = (list, one, many) => (list.length === 1 ? one : many);

// The finding for a latest round whose effective decision is not `pass`: the items that fail and the must-pass checks
// the reviewers split on with no ruling, and how to resolve each.
function decisionFinding(file, at, data, result) {
  const mustPass = new Set((data.combined?.checks ?? []).filter((x) => x?.must_pass).map((x) => x.id));
  const blocking = (it) => it.kind === "dimension" || mustPass.has(it.id);
  const failed = result.items.filter((it) => blocking(it) && it.effective === "fail").map((it) => it.id);
  const split = result.items.filter((it) => blocking(it) && it.effective === "split").map((it) => it.id);
  const scorecard = `reviews/${basename(file)}`;
  const askEditor = `ask an editor for a ruling on ${plural(split, "it", "each")}, with trigger: reviewer-split, bound to ${scorecard}`;
  if (result.decision === "needs-editor") {
    return finding(file,
      `${at} has effective decision needs-editor: the reviewers split on the must-pass ${plural(split, "check", "checks")} ${split.join(", ")} and no editor has ruled on ${plural(split, "it", "them")}`,
      `request an editor ruling: ${askEditor}; or revise the contribution and run the Review skill again to add a new round`);
  }
  const parts = [];
  if (failed.length) parts.push(`failed: ${failed.join(", ")}`);
  if (split.length) parts.push(`split without a ruling: ${split.join(", ")}`);
  return finding(file,
    `${at} has effective decision ${result.decision}${parts.length ? ` (${parts.join("; ")})` : ""}; an earlier pass does not count`,
    `fix what the scorecard lists, then run the Review skill again to add a new round; if you believe a failed item is wrong, request an appeal: an editor's ruling of pass (trigger: appeal) makes it pass${split.length ? `; for a split check, ${askEditor}` : ""}`);
}

// ---- changed contributions -----------------------------------------------------------------------------------

function manifestDifference(recorded, actual) {
  const was = new Map(recorded.map((e) => [e.path, e.sha256]));
  const now = new Map(actual.map((e) => [e.path, e.sha256]));
  const added = [...now.keys()].filter((p) => !was.has(p));
  const removed = [...was.keys()].filter((p) => !now.has(p));
  const changed = [...now.keys()].filter((p) => was.has(p) && was.get(p) !== now.get(p));
  const parts = [];
  if (added.length) parts.push(`not in the review: ${added.join(", ")}`);
  if (removed.length) parts.push(`reviewed but missing now: ${removed.join(", ")}`);
  if (changed.length) parts.push(`changed since the review: ${changed.join(", ")}`);
  return parts.join("; ");
}

// The contribution's checks against its latest author round.
function checkLatest(c, round, content, ctx, findings) {
  const { file, data } = round;
  const standard = ctx.standard;
  const at = `the latest scorecard (round ${round.round})`;

  let actualFingerprint;
  let actualManifest;
  try {
    actualFingerprint = fingerprint(c.dir);
    actualManifest = manifest(c.dir);
  } catch (err) {
    if (!(err instanceof FingerprintError)) throw err;
    findings.push(finding(file, `${at} cannot be compared with the contribution: ${err.message}`, "remove the file the message names, then run the Review skill again"));
    return;
  }
  if (data.fingerprint !== actualFingerprint) {
    const detail = isDeepStrictEqual(data.manifest, actualManifest) ? "" : ` (${manifestDifference(data.manifest, actualManifest) || "the file list differs"})`;
    findings.push(finding(file, `${at} reviewed other content than the contribution has now${detail}`, "run the Review skill again on the current content"));
  } else if (!isDeepStrictEqual(data.manifest, actualManifest)) {
    findings.push(finding(file, `${at} records a file list that does not match the contribution (${manifestDifference(data.manifest, actualManifest) || "the file list differs"})`, "run the Review skill again; a scorecard is written by the skill and never edited"));
  }

  const wanted = standard.version.criteria_version;
  if (data.type !== c.frontmatter?.type) {
    findings.push(finding(file, `${at} says type ${data.type} but the contribution is ${c.frontmatter?.type}`, "run the Review skill again for the type the contribution has now"));
  }
  const mismatched = [];
  if (data.standard_sha256 !== standard.sha256) mismatched.push("a standard whose files are not the current ones");
  if (data.criteria_version !== wanted) mismatched.push(`criteria version ${data.criteria_version} (current ${wanted})`);
  if (data.reviewer_version?.requested_model_id !== standard.version.model_id) mismatched.push(`reviewer model ${data.reviewer_version?.requested_model_id} (current ${standard.version.model_id})`);
  if (data.reviewer_version?.prompt_sha256 !== standard.promptSha256) mismatched.push("a reviewer prompt that is not the current one");
  if (mismatched.length) {
    findings.push(finding(file, `${at} was made with ${mismatched.join(", ")}`, `update the a4e plugin to version ${wanted} and review again`));
  }

  const typeCfg = typeConfig(standard, c.frontmatter?.type);
  if (!typeCfg) {
    findings.push(finding(file, `${at} cannot be recomputed: type ${JSON.stringify(c.frontmatter?.type)} is not available in version ${wanted} of the A4E standard`, "use a type the standard has and review again"));
  } else {
    let result = null;
    try {
      result = combine(typeCfg, applicableChecks(standard, c.frontmatter), data.reviewers);
    } catch (err) {
      if (!(err instanceof ReviewOutputError)) throw err;
      findings.push(finding(file, `the reviewers' answers in ${at} cannot be combined: ${err.message}`, "run the Review skill again; a scorecard is written by the skill and never edited"));
    }
    if (result) {
      const differs = [];
      if (!isDeepStrictEqual(data.combined, { checks: result.checks, dimensions: result.dimensions })) differs.push("combined");
      if (!isDeepStrictEqual(data.failed, result.failed)) differs.push("failed");
      if (data.decision !== result.decision) differs.push(`decision (recorded ${data.decision}, the answers give ${result.decision})`);
      if (differs.length) {
        findings.push(finding(file, `${at} does not match its own answers: ${differs.join(", ")}`, "restore the scorecard the Review skill wrote, or run the review again; a scorecard is never edited"));
      }
    }
  }

  // The effective decision gates publication (spec 5.5, 6.2): the recorded result with the rulings bound to it.
  let result = null;
  try {
    result = effectiveOf(content, c, round);
  } catch (err) {
    if (!(err instanceof TypeError)) throw err;
    findings.push(finding(file, `the effective decision of ${at} cannot be computed: ${err.message}`, "restore the scorecard the Review skill wrote, or run the review again; a scorecard is never edited"));
  }
  if (result && result.decision !== "pass") findings.push(decisionFinding(file, at, data, result));

  const authors = Array.isArray(c.frontmatter?.authors) ? c.frontmatter.authors.map((a) => a?.handle) : [];
  if (!authors.includes(data.run_by?.handle)) {
    findings.push(finding(file, `${at} was run by "${data.run_by?.handle}", who is not one of the contribution's authors (${authors.join(", ")})`, "ask an author to run the Review skill"));
  }
}

function verify(c, content, ctx, findings) {
  const rounds = c.reviews?.author ?? [];
  if (rounds.length === 0) {
    findings.push(finding(c.file, `the contribution "${c.dirName}" has no author scorecard in reviews/`, "run the Review skill on the contribution and commit the scorecard it writes"));
    return;
  }
  const validate = getValidator("scorecard");
  const valid = new Map();
  for (const r of rounds) {
    if (!validate(r.data)) {
      findings.push(finding(r.file, `the scorecard is not valid: ${formatErrors(validate.errors)}`, "a scorecard is written by the Review skill and never edited; run the review again"));
    } else {
      valid.set(r.round, r);
    }
  }

  const numbers = rounds.map((r) => r.round);
  const highest = numbers[numbers.length - 1];
  const distinct = new Set(numbers);
  const duplicated = [...new Set(numbers.filter((n, i) => numbers.indexOf(n) !== i))];
  const parts = [];
  if (highest > distinct.size) {
    const missing = [];
    for (let n = 1; n < highest && missing.length < MAX_LISTED; n++) if (!distinct.has(n)) missing.push(n);
    const more = highest - distinct.size > missing.length;
    const many = more || missing.length > 1;
    parts.push(`${many ? "rounds" : "round"} ${missing.join(", ")}${more ? " and others" : ""} ${many ? "are" : "is"} missing`);
  }
  if (duplicated.length) parts.push(`${duplicated.length > 1 ? "rounds" : "round"} ${duplicated.map(roundText).join(", ")} ${duplicated.length > 1 ? "have" : "has"} more than one file`);
  if (parts.length) {
    findings.push(finding(rounds[0].file, `author scorecards must be numbered 1 to the last round without gaps or repeats: ${parts.join("; ")} (the highest round is ${roundText(highest)})`, "rounds are never removed or renumbered; restore the missing round files from the work folder or from main, or review again from the first round"));
  }
  for (const r of rounds) {
    if (!CANONICAL.test(basename(r.file))) {
      findings.push(finding(r.file, `the scorecard file name ${basename(r.file)} is not the form round-NN.json with two digits`, "scorecards are written by the Review skill; remove this file and review again"));
    }
  }

  for (const r of rounds) {
    if (!valid.has(r.round)) continue;
    const { file, data } = r;
    if (data.round !== r.round) findings.push(finding(file, `the file is round ${roundText(r.round)} but the scorecard says round ${data.round}`, "never rename or edit a scorecard; run the review again"));
    if (data.contribution !== c.dirName) findings.push(finding(file, `the scorecard is for "${data.contribution}", not for this contribution "${c.dirName}"`, "run the Review skill on this contribution; do not copy a scorecard from another one"));
    if (data.run_by?.role !== "author") findings.push(finding(file, `a scorecard in reviews/ must have been run by an author, but its role is ${data.run_by?.role}`, "an independent scorecard belongs in reviews/independent/; run the Review skill as an author"));
    if (r.round >= 2) {
      const before = valid.get(r.round - 1);
      const prev = data.previous_round;
      if (prev?.round !== r.round - 1) {
        findings.push(finding(file, `previous_round.round is ${prev?.round} but this is round ${roundText(r.round)}`, "never edit a scorecard; run the review again"));
      } else if (before) {
        const recorded = [...(prev.failed ?? [])].sort();
        const actual = ids(before.data.failed).sort();
        if (!isDeepStrictEqual(recorded, actual)) {
          findings.push(finding(file, `previous_round.failed lists ${recorded.join(", ") || "nothing"} but round ${r.round - 1} failed ${actual.join(", ") || "nothing"}`, "never edit a scorecard; run the review again"));
        }
      }
    }
  }

  const latest = rounds[rounds.length - 1];
  if (valid.has(latest.round)) checkLatest(c, latest, content, ctx, findings);
}

// ---- contributions reached only by a record -------------------------------------------------------------------

// A notice per role: the effective decision of the role's latest round, from what the scorecard recorded. It is
// information for the editor merging the record, never a finding.
function recordOnly(c, content, ctx) {
  const validate = getValidator("scorecard");
  for (const [role, label] of [["author", c.dirName], ["independent", `${c.dirName}: independent round`]]) {
    const rounds = c.reviews?.[role] ?? [];
    if (rounds.length === 0) continue;
    const latest = rounds[rounds.length - 1];
    const cannot = (why) => ctx.notices?.push(`${c.dirName}: the effective decision of ${role} round ${roundText(latest.round)} cannot be computed: ${why}`);
    if (!validate(latest.data)) {
      cannot(`the scorecard is not valid (${formatErrors(validate.errors)})`);
      continue;
    }
    try {
      ctx.notices?.push(`${label}: effective decision ${effectiveOf(content, c, latest).decision} after rulings`);
    } catch (err) {
      if (!(err instanceof TypeError)) throw err;
      cannot(err.message);
    }
  }
}

export function check(content, ctx) {
  const findings = [];
  const scope = ctx?.scope;
  if (!scope) return findings;
  if (!(scope.changed instanceof Set) || !(scope.records instanceof Set)) {
    throw new Error("the scorecard rule needs ctx.scope to be null or { changed: Set, records: Set }");
  }
  for (const id of scope.changed) {
    const c = content.contributions.find((x) => x.dirName === id);
    if (c) verify(c, content, ctx, findings);
  }
  const all = ctx.allContributions ?? content.contributions;
  for (const id of scope.records) {
    if (scope.changed.has(id)) continue;
    const c = all.find((x) => x.dirName === id);
    if (c) recordOnly(c, content, ctx);
  }
  return findings;
}
