import { readFileSync, statSync } from "node:fs";
import { posix } from "node:path";
import { resolveInside } from "../../files.js";
import { proseUnits, sectionOf, wordCount } from "../../prose.js";
import { runField } from "../../runs.js";

// Script checks that more than one type uses. The Technical report's T4.s and T13.s are written here so that the
// Paper's P6 and P11 (spec 8.2), which ask the same of a baseline, a treatment and the code, can reuse them.

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nonBlank = (v) => typeof v === "string" && v.trim() !== "";

// ---- a baseline and a treatment run (T4.s, P6) -----------------------------------------------------------

// The run ids that a registered result names: each value's `run` and a table's `run` (spec 5.3 rule 5). Observation
// and citation claims name no run, so they back no result here.
function resultRuns(c) {
  const ids = new Set();
  for (const claim of c.evidence?.claims ?? []) {
    if (!isObject(claim) || claim.kind !== "result") continue;
    for (const v of Array.isArray(claim.values) ? claim.values : []) if (isObject(v) && nonBlank(v.run)) ids.add(v.run);
    if (isObject(claim.table) && nonBlank(claim.table.run)) ids.add(claim.table.run);
  }
  return ids;
}

// Why a run's exit code is not 0, or null when it is. The exit code is read as C-S3 reads it: what the wrapper
// observed, else what the author supplied (B04). `unknown` is never 0.
function exitProblem(record) {
  const code = runField(record, "exit_code");
  if (code === 0) return null;
  if (code === "unknown") return "has an unknown exit code";
  if (code === undefined || code === null) return "records no exit code";
  return Number.isInteger(code) ? `exited with code ${code}` : `has the exit code ${JSON.stringify(code)}, which is not 0`;
}

const ROLE_WANTED = {
  baseline: "a baseline run (the old workflow or a simple baseline)",
  treatment: "a treatment run (the new workflow)"
};

// At least one run with `role: baseline` and one with `role: treatment`, each with exit code 0 and each named by a
// registered result value or result table. One problem per role that has no such run; the problem names every run of
// that role and why it does not count.
export function baselineAndTreatment(contribution) {
  const records = (contribution.evidence?.runs ?? []).map((r) => r.data).filter(isObject);
  const named = resultRuns(contribution);
  const problems = [];
  for (const role of ["baseline", "treatment"]) {
    const candidates = records.filter((r) => r.role === role);
    if (candidates.length === 0) {
      problems.push(`no run record has role: ${role}; a Technical report needs ${ROLE_WANTED[role]} with exit code 0 that a registered result names`);
      continue;
    }
    const reasons = candidates.map((r) => {
      const id = nonBlank(r.id) ? r.id : "?";
      const why = [];
      const exit = exitProblem(r);
      if (exit) why.push(`run "${id}" ${exit}`);
      if (!named.has(r.id)) why.push(`no result value or result table in evidence/claims.yaml names run "${id}"`);
      return why;
    });
    if (reasons.some((why) => why.length === 0)) continue;
    problems.push(`no ${role} run both exits with code 0 and backs a registered result: ${reasons.map((why) => why.join(", and ")).join("; ")}`);
  }
  return { ok: problems.length === 0, problems };
}

// ---- named code, or a stated reason for withholding it (T13.s, P11) ----------------------------------------

const CODE_DIR = "evidence/code/";
// A path under evidence/code/ written in the section: plain, in inline code, or as a link target.
const CODE_PATH_RE = /(?:^|[\s`'"(\[=<])(?:\.\/)?(evidence\/code\/[^\s`'"()<>[\]]+)/g;
const COMMENT_RE = /<!--[\s\S]*?(?:-->|$)/g;
const WITHHELD = "withheld";
const MIN_WORDS = 10;

// Every path under evidence/code/ that the section names, each with why it is not a usable file (null when it is).
// A path inside an HTML comment is not named: a reader never sees it. The section is read as written, with code
// spans kept, because a path is usually written as inline code.
export function namedCodeFiles(contribution, sectionName) {
  const section = sectionOf(contribution.body ?? "", sectionName);
  if (!section) return [];
  const text = section.text.replace(COMMENT_RE, " ");
  const seen = new Map();
  for (const m of text.matchAll(CODE_PATH_RE)) {
    const path = posix.normalize(m[1].replace(/[.,;:!?]+$/, ""));
    if (!path.startsWith(CODE_DIR) || seen.has(path)) continue;
    seen.set(path, codeFileProblem(contribution.dir, path));
  }
  return [...seen].map(([path, problem]) => ({ path, problem }));
}

// Why evidence/code/<...> cannot serve as named code, or null when it is a file with a non-blank character.
function codeFileProblem(dir, path) {
  const r = resolveInside(dir, path);
  if (!r.ok) return r.reason === "missing" ? "does not exist" : `is not an allowed path (${r.reason})`;
  try {
    if (!statSync(r.abs).isFile()) return "is not a file";
    return /\S/.test(readFileSync(r.abs, "latin1")) ? null : "is empty";
  } catch {
    return "cannot be read";
  }
}

// True when the section has a `### Withheld` subsection holding a sentence of 10 or more words. Headings inside code
// or comments are not read (the shared tokeniser blanks them); claim markers and citations are not words.
export function withheldSentence(contribution, sectionName) {
  const want = String(sectionName).toLowerCase();
  let inside = false;
  for (const unit of proseUnits(contribution.body ?? "")) {
    if (String(unit.section ?? "").toLowerCase() !== want) {
      inside = false;
      continue;
    }
    if (unit.kind === "heading") {
      if (unit.level === 3) inside = unit.text.toLowerCase() === WITHHELD;
      else if (unit.level < 3) inside = false;
      continue;
    }
    if (!inside) continue;
    const sentences = unit.kind === "sentence" ? [unit.text]
      : unit.kind === "list-item" ? (unit.sentences ?? [unit]).map((s) => s.text)
        : unit.kind === "quote" ? [unit.text] : [];
    if (sentences.some((s) => wordCount(s.replace(/\[claim:[^\]]*\]|\[@[^\]]*\]/g, " ")) >= MIN_WORDS)) return true;
  }
  return false;
}

// The section names a non-empty file under evidence/code/ by path, or has a `### Withheld` subsection with a sentence
// of 10 or more words.
export function withheldOrCode(contribution, sectionName) {
  if (namedCodeFiles(contribution, sectionName).some((f) => f.problem === null)) return true;
  return withheldSentence(contribution, sectionName);
}
