import { existsSync, lstatSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { isPlainDir, isPlainFile, listFiles } from "../files.js";
import { formatErrors, getValidator } from "../schemas.js";
import { activeRulings, bindingKey, editorOn, rulingName } from "../rulings.js";
import { dimensionsBlock } from "../combine.js";

// Records (spec 5.6, 6.5, 9.7, 9.12): the editors file and the ruling records under records/rulings/.
// It runs on every record in every scope. What it proves: each ruling file is named for its contribution
// and a unique seq and has the ruling schema's shape; it binds to a scorecard that is in the contribution
// with the same fingerprint, role and round, and to an item that scorecard can have; its editor is listed,
// with the same kind, in the editors file the checks trust (`ctx.governance`, main's in CI) on the
// ruling's date and is not an author, in the pull request or on main; at most one ruling per binding is active, and supersession goes
// backward without cycles. What it does NOT prove: that the named editor wrote the ruling (identity is a
// handle by convention, spec 6.5), or anything about the effective decision (the scorecard rule, Task 51).
// Verification and discrepancy records are not available until Stage 5 (owner decision 25), so any file
// under records/ outside rulings/ is refused, and so a discrepancy ruling cannot validate before then.
// The rule is not a configured check: it owns no check id and its findings carry `rule: "records"`.
export const CHECKS = [];
export const KIND = "invariant";

const RULE = "records";
const NAME = /^([a-z0-9]+(?:-[a-z0-9]+)*)--([0-9]{3})\.yaml$/;
const DIMENSIONS = ["soundness", "evidence", "clarity", "usefulness"];
const UPDATE_ITEMS = ["type", "authors"];
const STAGE_5 = "verifications and discrepancies are not available until Stage 5 (owner decision 25)";
const FIX_REWRITE = "a ruling is written from the ruling template; correct the field the message names";
const FIX_EDITOR = "a ruling is made by an editor listed in content/governance/editors.yaml on main whose membership covers the ruling's date; a pull request cannot appoint its own editor, because the editors file changes only through its own pull request, merged by an editor or the owner";

const FIX_LINK = "replace the link with the files themselves, or remove it; content/records/ and everything in it must be real folders and files in the repository";

const finding = (file, message, fix) => ({ file, rule: RULE, message, fix });
function lstatOrNull(path) {
  try {
    return lstatSync(path);
  } catch {
    return null;
  }
}

// ---- the editors files ----------------------------------------------------------------------------

function editorsProblems(list) {
  const validate = getValidator("editors");
  const problems = validate(list) ? [] : [`the editors file is not valid: ${formatErrors(validate.errors)}`];
  (Array.isArray(list) ? list : []).forEach((e, i) => {
    if (typeof e?.since === "string" && typeof e?.until === "string" && e.until < e.since) {
      problems.push(`entry ${i + 1} ("${e.handle}") ends on ${e.until}, before it begins on ${e.since}`);
    }
  });
  return problems;
}

// Checks the content tree's own editors file, and returns the editors the rule trusts: those of
// `ctx.governance` when its file is valid, otherwise none.
function editors(content, ctx, findings) {
  const own = join(content.root, "governance", "editors.yaml");
  const fix = "give each entry handle, name, kind (person or ai-stand-in), since and, after the editor leaves, until, as content/schemas/editors.schema.json says; never delete an entry";
  if (existsSync(own)) {
    for (const p of editorsProblems(content.editors ?? [])) findings.push(finding(own, p, fix));
  }
  const gov = ctx.governance;
  if (!gov?.file) return [];
  const same = resolve(gov.file) === resolve(own);
  if (!same) findings.push(...(gov.errors ?? []));
  if ((gov.errors ?? []).length) return [];
  const problems = editorsProblems(gov.editors ?? []);
  if (problems.length === 0) return gov.editors;
  if (!same) {
    findings.push(finding(gov.file, `the editors file the checks read is not valid, so no ruling can be valid: ${problems.join("; ")}`, `fix ${basename(gov.file)} on main: ${fix}`));
  }
  return [];
}

// ---- files under records/ -------------------------------------------------------------------------

function strayFiles(content, findings) {
  const dir = join(content.root, "records");
  if (!lstatOrNull(dir)) return;
  if (!isPlainDir(dir)) {
    findings.push(finding(dir, "content/records is a symbolic link or not a folder; records are read only from a real folder, and nothing under it was read", FIX_LINK));
    return;
  }
  for (const f of listFiles(dir)) {
    const parts = f.path.split("/");
    if (f.symlink) {
      findings.push(finding(f.abs, `records/${f.path} is a symbolic link; links under content/records/ are not followed, so nothing behind it was read`, FIX_LINK));
    } else if (parts[0] !== "rulings") {
      findings.push(finding(f.abs, STAGE_5, "remove this file; verification and discrepancy records are accepted from Stage 5"));
    } else if (parts.length !== 2 || !parts[1].endsWith(".yaml")) {
      findings.push(finding(f.abs, `records/${f.path} is not a ruling file: a ruling is a file content/records/rulings/<contribution>--<seq>.yaml, not in a subfolder`, "move the ruling to content/records/rulings/<contribution>--<seq>.yaml, or remove the file"));
    }
  }
}

// ---- one ruling ------------------------------------------------------------------------------------

const handles = (c) => (Array.isArray(c?.frontmatter?.authors) ? c.frontmatter.authors.map((a) => a?.handle).filter((h) => typeof h === "string") : []);

function scorecardOf(c, path) {
  for (const r of [...(c.reviews?.author ?? []), ...(c.reviews?.independent ?? [])]) {
    if (relative(c.dir, r.file).split(/[\\/]/).join("/") === path) return r;
  }
  return null;
}

function checkBound(r, c, findings) {
  const d = r.data;
  const sc = scorecardOf(c, d.scorecard);
  if (!sc) {
    const there = existsSync(join(c.dir, ...d.scorecard.split("/")));
    findings.push(finding(r.file, `the ruling names the scorecard ${d.scorecard}, which is not in the contribution "${c.dirName}"${there ? " as a readable scorecard" : ""}`, "name the scorecard file the ruling applies to, as a path inside the contribution folder such as reviews/round-02.json"));
    return;
  }
  const card = sc.data ?? {};
  const fix = `copy fingerprint, role and round from ${d.scorecard}; a ruling applies to one scorecard as it was written`;
  if (d.fingerprint !== card.fingerprint) findings.push(finding(r.file, `the ruling's fingerprint ${d.fingerprint} differs from the scorecard's (${card.fingerprint}) in ${d.scorecard}`, fix));
  if (d.role !== card.run_by?.role) findings.push(finding(r.file, `the ruling's role ${d.role} differs from the scorecard's ${card.run_by?.role} in ${d.scorecard}`, fix));
  if (d.round !== card.round) findings.push(finding(r.file, `the ruling's round ${d.round} differs from the scorecard's round ${card.round} in ${d.scorecard}`, fix));

  if (d.trigger === "update") {
    if (!UPDATE_ITEMS.includes(d.item)) {
      findings.push(finding(r.file, `the ruling's item is "${d.item}", but an update ruling's item is type or authors`, "set item to type for a change of type, or authors for a change of the author list"));
    }
    return;
  }
  const checks = Array.isArray(card.combined?.checks) ? card.combined.checks.map((x) => x?.id) : [];
  if (!checks.includes(d.item) && !DIMENSIONS.includes(d.item)) {
    findings.push(finding(r.file, `the ruling's item "${d.item}" is neither a check in the scorecard's combined checks nor a dimension (${DIMENSIONS.join(", ")})`, `name a check id listed in ${d.scorecard} under combined.checks, or a dimension`));
    return;
  }
  // Only a Technical report's dimensions block (combine.js), so a ruling on another type's dimension would pass and
  // change nothing. It is refused, by the type the scorecard recorded, as the scorecard rule reads it.
  if (!checks.includes(d.item) && !dimensionsBlock(card.type)) {
    findings.push(finding(r.file, `the ruling's item "${d.item}" is a dimension, but ${d.scorecard} is a ${card.type} scorecard, whose dimensions are published and never block, so a ruling on one changes nothing`, `name a check id listed in ${d.scorecard} under combined.checks; only a Technical report's dimensions can be ruled on`));
  }
}

function checkDiscrepancy(r, content, findings) {
  const d = r.data;
  const missing = ["reported_by", "discrepancy", "confirms_discrepancy"].filter((k) => d[k] === undefined);
  if (missing.length) {
    findings.push(finding(r.file, `a discrepancy ruling needs reported_by, discrepancy and confirms_discrepancy; it has no ${missing.join(", ")}`, "add who filed the discrepancy, the path of its record and whether the editor confirms it"));
  }
  if (typeof d.discrepancy === "string") {
    // The schema allows only content/records/discrepancies/<one file name>.yaml. No link on the way is followed.
    const records = join(content.root, "records");
    const file = join(records, "discrepancies", basename(d.discrepancy));
    if (!isPlainDir(records) || !isPlainDir(join(records, "discrepancies")) || !isPlainFile(file)) {
      findings.push(finding(r.file, `the ruling names the discrepancy ${d.discrepancy}, which does not exist; ${STAGE_5}`, "rule on a discrepancy only once its record is in content/records/discrepancies/; until Stage 5, remove this ruling"));
    }
  }
}

function checkEditor(r, c, trusted, ctx, findings) {
  const d = r.data;
  if (typeof ctx.today === "string" && d.date > ctx.today) {
    findings.push(finding(r.file, `the ruling is dated ${d.date}, after today (${ctx.today})`, "date the ruling on the day the editor makes it"));
  }
  const entry = editorOn(trusted, d.editor.handle, d.date);
  if (!entry) {
    findings.push(finding(r.file, `the ruling's editor "${d.editor.handle}" is not an editor on ${d.date}: no entry in the editors file the checks read covers that date`, FIX_EDITOR));
  } else if (entry.kind !== d.editor.kind) {
    findings.push(finding(r.file, `the ruling's editor has kind ${d.editor.kind}, but the editors file lists "${entry.handle}" as ${entry.kind}`, `copy kind from the editors file: ${entry.kind}; it is read from there, never typed in`));
  }
  // An author in the pull request or on main (`ctx.baseContent`): an editor removed from the author list in the same
  // pull request still never rules on that work, the removal of their own name included.
  const lower = d.editor.handle.toLowerCase();
  const isAuthor = (x) => handles(x).some((h) => h.toLowerCase() === lower);
  const onMain = ctx.baseContent?.contributions?.find((x) => x.dirName === d.contribution) ?? null;
  const fix = "ask an editor who is not an author of the contribution, in the pull request or on main, to make the ruling";
  if (c && isAuthor(c)) {
    findings.push(finding(r.file, `the ruling's editor "${d.editor.handle}" is an author of "${c.dirName}"; an editor never rules on their own work`, fix));
  } else if (onMain && isAuthor(onMain)) {
    findings.push(finding(r.file, `the ruling's editor "${d.editor.handle}" is an author of "${onMain.dirName}" on main; an editor never rules on their own work, the removal of their own name included`, fix));
  }
}

// ---- names, supersession and bindings --------------------------------------------------------------

function checkNames(rulings, findings) {
  const seqs = new Map();
  for (const r of rulings) {
    const name = basename(r.file);
    const m = NAME.exec(name);
    const contribution = typeof r.data?.contribution === "string" ? r.data.contribution : null;
    if (!m || (contribution !== null && m[1] !== contribution)) {
      findings.push(finding(r.file, `the file name ${name} is not <contribution>--<seq>.yaml${contribution ? ` for the contribution "${contribution}" it names` : ""}, with seq three digits`, `name the file ${contribution ?? "<contribution>"}--<seq>.yaml, where seq is the next unused number for that contribution, from 001`));
    }
    const key = contribution ?? m?.[1];
    if (key && r.seq !== null) {
      const at = `${key}|${r.seq}`;
      if (!seqs.has(at)) seqs.set(at, []);
      seqs.get(at).push(r);
    }
  }
  for (const [at, group] of seqs) {
    if (group.length < 2) continue;
    const [contribution, seq] = at.split("|");
    for (const r of group.slice(1)) {
      findings.push(finding(r.file, `seq ${seq} is used by more than one ruling on "${contribution}" (${group.map((g) => basename(g.file)).join(", ")})`, "give each ruling on a contribution its own seq; seq counts that contribution's rulings from 001"));
    }
  }
}

function checkSupersession(valid, findings) {
  const byName = new Map(valid.map((r) => [rulingName(r), r]));
  for (const r of valid) {
    const target = r.data.supersedes;
    if (target === undefined) continue;
    const own = rulingName(r);
    if (target === own) {
      findings.push(finding(r.file, `the ruling ${own} supersedes itself`, "name in supersedes the earlier ruling this one replaces, or remove supersedes"));
      continue;
    }
    const t = byName.get(target);
    if (!t) {
      findings.push(finding(r.file, `the ruling supersedes ${target}, which does not exist as a valid ruling`, "name in supersedes an earlier ruling in content/records/rulings/, without .yaml"));
      continue;
    }
    if (bindingKey(t) !== bindingKey(r)) {
      findings.push(finding(r.file, `the ruling supersedes ${target}, which binds ${bindingKey(t)}, not ${bindingKey(r)}`, "a ruling supersedes only an earlier ruling on the same contribution, scorecard and item"));
    }
    if (!(typeof t.seq === "number" && typeof r.seq === "number" && t.seq < r.seq)) {
      findings.push(finding(r.file, `the ruling supersedes ${target}, whose seq is not lower than its own`, "supersession goes backward: a ruling names only an earlier ruling, one with a lower seq"));
    }
  }

  // Cycles (a self-reference is reported above).
  const reported = new Set();
  for (const start of valid) {
    const path = [rulingName(start)];
    let cur = start;
    while (true) {
      const next = cur.data.supersedes;
      if (typeof next !== "string" || next === rulingName(cur)) break;
      const n = byName.get(next);
      if (!n) break;
      if (next === path[0]) {
        const key = [...path].sort().join(",");
        if (!reported.has(key)) {
          reported.add(key);
          const loop = [...path, path[0]].join(" -> ");
          for (const name of path) {
            findings.push(finding(byName.get(name).file, `the rulings ${loop} form a supersession cycle, so none of them is active`, "supersession goes backward only: remove supersedes from the earliest ruling of the cycle"));
          }
        }
        break;
      }
      if (path.includes(next)) break; // a cycle that does not pass through `start`; found from its own members
      path.push(next);
      cur = n;
    }
  }

  const groups = new Map();
  for (const r of activeRulings(valid)) {
    const key = bindingKey(r);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  for (const [key, group] of groups) {
    if (group.length < 2) continue;
    group.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    const names = group.map(rulingName);
    for (const r of group.slice(1)) {
      findings.push(finding(r.file, `${names.join(" and ")} are both active rulings on ${key}; one binding has one active ruling`, `name the ruling this one replaces in supersedes (supersedes: ${names[0]}), or remove it`));
    }
  }
}

export function check(content, ctx) {
  const findings = [];
  if (content.partial) return findings;
  const trusted = editors(content, ctx ?? {}, findings);
  strayFiles(content, findings);

  const rulings = content.rulings ?? [];
  checkNames(rulings, findings);
  const validate = getValidator("ruling");
  const valid = [];
  for (const r of rulings) {
    if (!validate(r.data)) {
      findings.push(finding(r.file, `the ruling is not valid: ${formatErrors(validate.errors)}`, FIX_REWRITE));
    } else {
      valid.push(r);
    }
  }

  for (const r of valid) {
    const d = r.data;
    const c = content.contributions.find((x) => x.dirName === d.contribution) ?? null;
    if (!c) {
      findings.push(finding(r.file, `the ruling is on the contribution "${d.contribution}", which does not exist`, "name a contribution under content/contributions/; a ruling arrives with or after the contribution it rules on"));
    } else if (d.trigger !== "misconduct") {
      checkBound(r, c, findings);
    }
    if (d.trigger === "discrepancy") checkDiscrepancy(r, content, findings);
    checkEditor(r, c, trusted, ctx ?? {}, findings);
  }
  checkSupersession(valid, findings);
  return findings;
}
