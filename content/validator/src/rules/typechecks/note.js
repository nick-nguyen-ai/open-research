import { readFileSync } from "node:fs";
import { join } from "node:path";
import { imageHeaderOk, isBinary, isText, resolveInside } from "../../files.js";
import { proseUnits, wordCount } from "../../prose.js";
import { runField } from "../../runs.js";

// The script checks that belong to the Note type only (spec 8.5; note.yaml): N1.s the title length,
// N3.s a usable evidence artifact and a version for every tool (N09, N38), N7 the word limit. Limits
// come from the standard's type file, never from this file.
export const CHECKS = ["N1.s", "N3.s", "N7"];
export const KIND = "publication";

const MARKER_RE = /\[claim:[a-z0-9][a-z0-9-]*\]/g;
const nonBlank = (v) => typeof v === "string" && v.trim() !== "";
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Why the file at evidence/<path> cannot serve as evidence, or null when it can.
function unusable(evidenceDir, path) {
  const resolved = resolveInside(evidenceDir, path);
  if (!resolved.ok) return resolved.reason === "missing" ? "does not exist" : `is not an allowed path (${resolved.reason})`;
  if (isText(path)) {
    let text = "";
    try {
      text = readFileSync(resolved.abs, "utf8");
    } catch {
      // unreadable counts as empty
    }
    return /\S/.test(text) ? null : "has no non-blank line";
  }
  if (isBinary(path)) return imageHeaderOk(resolved.abs) ? null : "is not a non-empty image whose header matches its extension";
  return "is not a text or image file";
}

function titleLine(c) {
  const index = String(c.raw ?? "").split(/\r\n|\r|\n/).findIndex((l, i) => i > 0 && /^title\s*:/.test(l));
  return index > 0 ? index + 1 : undefined;
}

function checkTitle(c, type, findings) {
  const max = type.limits?.title_words_max;
  const title = c.frontmatter?.title;
  if (typeof max !== "number" || typeof title !== "string") return;
  const count = wordCount(title);
  if (count <= max) return;
  findings.push({
    file: c.file, rule: "typechecks-note", check: "N1.s", line: titleLine(c),
    message: `the title has ${count} words; a Note title may have at most ${max}`,
    fix: `shorten the title to ${max} words or fewer: state the claim and leave the qualifications to the Summary`
  });
}

function checkEvidence(c, findings) {
  const evidenceDir = join(c.dir, "evidence");
  const candidates = [];
  for (const claim of c.evidence?.claims ?? []) {
    if (isObject(claim) && claim.kind === "observation" && nonBlank(claim.artifact)) candidates.push({ path: claim.artifact, what: `the artifact of claim "${claim.id}"` });
  }
  for (const record of c.evidence?.runs ?? []) {
    const outputs = runField(record.data, "outputs");
    if (!Array.isArray(outputs)) continue;
    for (const o of outputs) if (nonBlank(o?.path)) candidates.push({ path: o.path, what: `the output of run "${record.data?.id ?? "?"}"` });
  }
  const problems = candidates.map((x) => ({ ...x, reason: unusable(evidenceDir, x.path) }));
  if (problems.some((x) => x.reason === null)) return;
  const detail = problems.length === 0
    ? "the Note registers no observation artifact and no run output"
    : problems.map((x) => `${x.what} "${x.path}" ${x.reason}`).join("; ");
  findings.push({
    file: c.file, rule: "typechecks-note", check: "N3.s",
    message: `the Note has no usable evidence artifact: ${detail}`,
    fix: "save what you observed (a command output, prompt and reply, data sample or screenshot) under evidence/ and register it as an observation claim's artifact or as a run output; a text file needs at least one non-blank line and an image must be a real, non-empty image file"
  });
}

function checkTools(c, findings) {
  const fm = c.frontmatter ?? {};
  if (nonBlank(fm.tools_not_applicable)) return;
  const tools = Array.isArray(fm.tools) ? fm.tools : [];
  if (tools.length === 0) {
    findings.push({
      file: c.file, rule: "typechecks-note", check: "N3.s",
      message: "the frontmatter names no tool and gives no tools_not_applicable reason",
      fix: "list every tool and model you used under tools: with its exact version, or write tools_not_applicable: with the reason no tool applies"
    });
    return;
  }
  const missing = tools.filter((t) => !isObject(t) || !nonBlank(t.version)).map((t) => (isObject(t) && nonBlank(t.name) ? t.name : "(unnamed)"));
  if (missing.length === 0) return;
  findings.push({
    file: c.file, rule: "typechecks-note", check: "N3.s",
    message: `${missing.length === 1 ? "this tool has" : "these tools have"} no version: ${missing.join(", ")}`,
    fix: "add the exact version to each tool under tools: in the frontmatter (a model needs its full name or snapshot)"
  });
}

// Prose words: every sentence, list-item and table-cell unit, with claim markers removed. Headings, fenced
// and inline code, comments and link targets are not counted (the tokeniser blanks them). A caption line is
// a sentence unit and is counted once; the table units contribute their cells only.
function proseWords(body) {
  let total = 0;
  for (const unit of proseUnits(body)) {
    if (unit.kind === "sentence" || unit.kind === "list-item") total += wordCount(unit.text.replace(MARKER_RE, " "));
    else if (unit.kind === "table") for (const row of unit.cells) for (const cell of row) total += wordCount(cell.replace(MARKER_RE, " "));
  }
  return total;
}

function checkLength(c, type, findings) {
  const max = type.limits?.body_words_max;
  if (typeof max !== "number") return;
  const count = proseWords(c.body ?? "");
  if (count <= max) return;
  findings.push({
    file: c.file, rule: "typechecks-note", check: "N7",
    message: `the Note has ${count} words of prose; the limit is ${max} (lists and tables count, code does not)`,
    fix: `cut ${count - max} or more words: remove background the evidence does not need, or move detail into a file under evidence/ and link it`
  });
}

export function check(content, ctx) {
  const findings = [];
  for (const c of content.contributions) {
    if (c.frontmatter?.type !== "note") continue;
    const type = ctx.standard.types.note;
    if (!type) continue;
    checkTitle(c, type, findings);
    checkEvidence(c, findings);
    checkTools(c, findings);
    checkLength(c, type, findings);
  }
  return findings;
}
