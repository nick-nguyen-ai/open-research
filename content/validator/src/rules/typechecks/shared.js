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
// that role and why it does not count. `typeName` is how the problem names the type that needs the runs ("a Technical
// report", "a Paper"). `details` says, per problem, what is wrong, so a caller can give a fix for exactly that:
// `{ role, missing: true }` when no run has the role, else `{ role, missing: false, exit: [ids], unnamed: [ids] }`, the
// runs of that role whose exit code is not 0 and those that no registered result names.
export function baselineAndTreatment(contribution, typeName = "the contribution") {
  const records = (contribution.evidence?.runs ?? []).map((r) => r.data).filter(isObject);
  const named = resultRuns(contribution);
  const problems = [];
  const details = [];
  for (const role of ["baseline", "treatment"]) {
    const candidates = records.filter((r) => r.role === role);
    if (candidates.length === 0) {
      problems.push(`no run record has role: ${role}; ${typeName} needs ${ROLE_WANTED[role]} with exit code 0 that a registered result names`);
      details.push({ role, missing: true });
      continue;
    }
    const detail = { role, missing: false, exit: [], unnamed: [] };
    const reasons = candidates.map((r) => {
      const id = nonBlank(r.id) ? r.id : "?";
      const why = [];
      const exit = exitProblem(r);
      if (exit) {
        why.push(`run "${id}" ${exit}`);
        detail.exit.push(id);
      }
      if (!named.has(r.id)) {
        why.push(`no result value or result table in evidence/claims.yaml names run "${id}"`);
        detail.unnamed.push(id);
      }
      return why;
    });
    if (reasons.some((why) => why.length === 0)) continue;
    problems.push(`no ${role} run both exits with code 0 and backs a registered result: ${reasons.map((why) => why.join(", and ")).join("; ")}`);
    details.push(detail);
  }
  return { ok: problems.length === 0, problems, details };
}

// ---- named code, or a stated reason for withholding it (T13.s, P11) ----------------------------------------

const CODE_DIR = "evidence/code/";
// A path under evidence/code/ written in the section: plain, in inline code, as a link target, in bold or italics, in a
// table cell, or after a label (`Code:evidence/code/x.py`). Any character that cannot be part of a path may come
// before it; a path stops at white space, a quotation mark, a bracket, a pipe or an asterisk.
const CODE_PATH_RE = /(?:^|[^A-Za-z0-9./-])(?:\.\/)?(evidence\/code\/[^\s`'"()<>[\]|*]+)/g;
// Sentence punctuation, Markdown emphasis and a table's pipe after a path are not part of it.
const PATH_TRAILER_RE = /[.,;:!?*_~|]+$/;
const COMMENT_RE = /<!--[\s\S]*?(?:-->|$)/g;
const WITHHELD = "withheld";
const MIN_WORDS = 10;

// The section, found once by sectionOf (the first `## <name>` outside code), so both halves of the check read the same
// text: { text, startLine } or null.
export function sectionText(contribution, sectionName) {
  return sectionOf(contribution.body ?? "", sectionName);
}

// Every path under evidence/code/ that the section names, each with why it is not a usable file (null when it is).
// A path inside an HTML comment is not named: a reader never sees it. The section is read as written, with code
// spans kept, because a path is usually written as inline code.
export function namedCodeFiles(contribution, sectionName) {
  const section = sectionText(contribution, sectionName);
  if (!section) return [];
  const text = section.text.replace(COMMENT_RE, " ");
  const seen = new Map();
  for (const m of text.matchAll(CODE_PATH_RE)) {
    const path = posix.normalize(m[1].replace(PATH_TRAILER_RE, ""));
    if (!path.startsWith(CODE_DIR) || path === CODE_DIR || seen.has(path)) continue;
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

// The sentences of a prose unit, each split by the shared tokeniser: a paragraph's sentence, each sentence of a list
// item, and each sentence of a block quote.
function sentencesOf(unit) {
  if (unit.kind === "sentence") return [unit.text];
  if (unit.kind === "list-item") return (unit.sentences ?? [unit]).map((s) => s.text);
  if (unit.kind === "quote") return proseUnits(unit.text).filter((u) => u.kind === "sentence").map((u) => u.text);
  return [];
}

// True when the section has a `### Withheld` subsection holding a sentence of 10 or more words. Headings inside code
// or comments are not read (the shared tokeniser blanks them); claim markers and citations are not words.
export function withheldSentence(contribution, sectionName) {
  const section = sectionText(contribution, sectionName);
  if (!section) return false;
  let inside = false;
  for (const unit of proseUnits(section.text)) {
    if (unit.kind === "heading") {
      if (unit.level === 3) inside = unit.text.toLowerCase() === WITHHELD;
      else if (unit.level < 3) inside = false;
      continue;
    }
    if (!inside) continue;
    if (sentencesOf(unit).some((s) => wordCount(s.replace(/\[claim:[^\]]*\]|\[@[^\]]*\]/g, " ")) >= MIN_WORDS)) return true;
  }
  return false;
}

// The section names a non-empty file under evidence/code/ by path, or has a `### Withheld` subsection with a sentence
// of 10 or more words.
export function withheldOrCode(contribution, sectionName) {
  if (namedCodeFiles(contribution, sectionName).some((f) => f.problem === null)) return true;
  return withheldSentence(contribution, sectionName);
}
