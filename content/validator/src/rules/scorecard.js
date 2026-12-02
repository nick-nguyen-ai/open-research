import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { combine, ReviewOutputError } from "../combine.js";
import { fingerprint, FingerprintError, manifest } from "../fingerprint.js";
import { formatErrors, getValidator } from "../schemas.js";
import { applicableChecks } from "../standard.js";

// Scorecard verification (spec 5.5, 6.2, 6.6 step 3). The rule verifies the published result of a
// reviewer run; it is not itself a configured check, so it owns no check id and its findings carry
// `rule: "scorecard"` and no `check` (the report groups them by rule).
//
// Two parts. The immutability invariant runs on every pull request: a scorecard file that is on
// main must be in the pull request with the same bytes (N26). Verification runs only for the
// contributions in `ctx.scope.changed`: schema, numbering, the chain of previous rounds, and for
// the latest author round the fingerprint, manifest, standard versions, recomputed decision and
// who ran it. Independent scorecards (reviews/independent/) are covered by the invariant only
// until Stage 4. Stage 1 has no rulings, so the decision must be `pass` as recorded (Task 51 replaces
// that line with the effective decision).
export const CHECKS = [];

const RULE = "scorecard";
const ROUND_FILE = /^round-([0-9]+)\.json$/;
const ids = (failed) => (Array.isArray(failed) ? failed.map((f) => f?.id) : []);

// Every scorecard file of one contribution folder, author and independent: { rel, abs }.
function scorecardFiles(dir) {
  const found = [];
  for (const sub of ["reviews", "reviews/independent"]) {
    const folder = join(dir, ...sub.split("/"));
    if (!existsSync(folder) || !statSync(folder).isDirectory()) continue;
    for (const name of readdirSync(folder).sort()) {
      const abs = join(folder, name);
      if (ROUND_FILE.test(name) && statSync(abs).isFile()) found.push({ rel: `${sub}/${name}`, abs });
    }
  }
  return found;
}

// N26: no scorecard that is on main is modified or deleted. Compared as bytes, not as parsed JSON.
function immutability(content, ctx, findings) {
  if (!ctx.baseContent || content.partial) return;
  for (const base of ctx.baseContent.contributions) {
    const dir = join(content.root, "contributions", base.dirName);
    for (const { rel, abs } of scorecardFiles(base.dir)) {
      const now = join(dir, ...rel.split("/"));
      const label = `contributions/${base.dirName}/${rel}`;
      let problem = null;
      if (!existsSync(now)) problem = "deleted";
      else if (!readFileSync(abs).equals(readFileSync(now))) problem = "modified";
      if (problem) {
        findings.push({
          file: now, rule: RULE,
          message: `the scorecard ${label} is on main and was ${problem} in this pull request; a scorecard is never changed after it is written`,
          fix: "restore the scorecard from main; add a new round instead"
        });
      }
    }
  }
}

const finding = (file, message, fix) => ({ file, rule: RULE, message, fix });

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
function checkLatest(c, round, ctx, findings) {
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
  const mismatched = [];
  if (data.criteria_version !== wanted) mismatched.push(`criteria version ${data.criteria_version} (current ${wanted})`);
  if (data.reviewer_version?.requested_model_id !== standard.version.model_id) mismatched.push(`reviewer model ${data.reviewer_version?.requested_model_id} (current ${standard.version.model_id})`);
  if (data.reviewer_version?.prompt_sha256 !== standard.promptSha256) mismatched.push("a reviewer prompt that is not the current one");
  if (mismatched.length) {
    findings.push(finding(file, `${at} was made with ${mismatched.join(", ")}`, `update the a4e plugin to version ${wanted} and review again`));
  }

  const typeConfig = standard.types[c.frontmatter?.type];
  if (typeConfig) {
    let result = null;
    try {
      result = combine(typeConfig, applicableChecks(standard, c.frontmatter), data.reviewers);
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

  if (data.decision !== "pass") {
    const failedIds = ids(data.failed);
    findings.push(finding(file, `${at} has decision ${data.decision}${failedIds.length ? ` (${failedIds.join(", ")})` : ""}; an earlier pass does not count`, "fix what the scorecard lists, then run the Review skill again to add a new round"));
  }

  const authors = Array.isArray(c.frontmatter?.authors) ? c.frontmatter.authors.map((a) => a?.handle) : [];
  if (!authors.includes(data.run_by?.handle)) {
    findings.push(finding(file, `${at} was run by "${data.run_by?.handle}", who is not one of the contribution's authors (${authors.join(", ")})`, "ask an author to run the Review skill"));
  }
}

function verify(c, ctx, findings) {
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
  const duplicated = numbers.filter((n, i) => numbers.indexOf(n) !== i);
  const missing = [];
  for (let n = 1; n <= Math.max(...numbers); n++) if (!numbers.includes(n)) missing.push(n);
  if (duplicated.length || missing.length) {
    const parts = [];
    if (missing.length) parts.push(`round ${missing.join(", ")} is missing`);
    if (duplicated.length) parts.push(`round ${[...new Set(duplicated)].join(", ")} has more than one file`);
    findings.push(finding(rounds[0].file, `author scorecards must be numbered 1 to ${rounds.length} without gaps: ${parts.join("; ")} (found ${numbers.join(", ")})`, "rounds are never removed or renumbered; restore the missing round files from the work folder or from main, or review again from the first round"));
  }

  for (const r of rounds) {
    if (!valid.has(r.round)) continue;
    const { file, data } = r;
    if (data.round !== r.round) findings.push(finding(file, `the file is round ${r.round} but the scorecard says round ${data.round}`, "never rename or edit a scorecard; run the review again"));
    if (data.contribution !== c.dirName) findings.push(finding(file, `the scorecard is for "${data.contribution}", not for this contribution "${c.dirName}"`, "run the Review skill on this contribution; do not copy a scorecard from another one"));
    if (data.type !== c.frontmatter?.type) findings.push(finding(file, `the scorecard says type ${data.type} but the contribution is ${c.frontmatter?.type}`, "run the Review skill again for the type the contribution has now"));
    if (data.run_by?.role !== "author") findings.push(finding(file, `a scorecard in reviews/ must have been run by an author, but its role is ${data.run_by?.role}`, "an independent scorecard belongs in reviews/independent/; run the Review skill as an author"));
    if (r.round >= 2) {
      const before = valid.get(r.round - 1);
      const prev = data.previous_round;
      if (prev?.round !== r.round - 1) {
        findings.push(finding(file, `previous_round.round is ${prev?.round} but this is round ${r.round}`, "never edit a scorecard; run the review again"));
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
  if (valid.has(latest.round)) checkLatest(c, latest, ctx, findings);
}

export function check(content, ctx) {
  const findings = [];
  immutability(content, ctx, findings);
  if (!ctx.scope) return findings;
  for (const id of ctx.scope.changed ?? []) {
    const c = content.contributions.find((x) => x.dirName === id);
    if (c) verify(c, ctx, findings);
  }
  return findings;
}
