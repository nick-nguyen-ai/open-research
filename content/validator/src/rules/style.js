// C-S6, style (spec 8.1, "Prose and sentences"): the platform's few machine-checkable writing rules.
//   1. No sentence, list item or table cell over 26 words (a deliberate design choice).
//   2. No em dash character anywhere in index.md.
//   3. Headings in order: no level is skipped on the way down.
//   4. Every image has alt text that is not empty or white space.
//
// Sentences come from the one tokeniser in prose.js; this file never splits text itself. How the
// limit treats each kind of unit (each is a tested, deliberate choice):
// - Claim markers, citations ([@key], [12], (Lewis et al., 2020)) are not counted: they are
//   references, not words the reader reads as prose.
// - A sentence wrapped across source lines is one sentence, reported at its first line.
// - A URL, a file path and inline code each count as one word, and their dots never end a sentence.
// - A block quote is exempt (spec). Text inside quotation marks is exempt too, when the sentence
//   cites its source: an exact quotation is the source's wording, not the author's. The author's
//   own words around it still count, and a quotation with no citation is the author's prose.
// - A list item is split into sentences by the tokeniser and each sentence is limited, like a paragraph's.
// - A table cell is one unit; a cell that is only a URL or a path is one word.
// - A heading is a title, not a sentence: it is exempt from the length limit, not from the other
//   three rules.
// Known limits: "image" alt text that is non-empty but unhelpful ("image") is a reviewer matter
// (C-R3), not checked here; an em dash inside fenced or inline code is not flagged (program text and
// tool output are reproduced exactly); a quotation under the limit rule needs a citation in the same sentence.
import { CITATION_NUMBERS_RE, imageReferences, linesWithoutCode, proseUnits, wordCount } from "../prose.js";
import { lineOffset } from "./claims.js";

export const CHECKS = ["C-S6"];
export const KIND = "publication";
export const WORD_LIMIT = 26;

const EM_DASH = "\u2014";
const MARKER_RE = /\[claim:([a-z0-9][a-z0-9-]*)\]/g;
const KEY_CITATION_RE = /\[@[^[\]]*\]/g;
const AUTHOR_YEAR_RE = /\(\p{Lu}[^()]*\b(?:19|20)\d\d[a-z]?\)/gu;
const QUOTED_RE = /"[^"]+"|“[^”]+”/g;
const SEPARATOR_ROW_RE = /^[\s|:-]*-[\s|:-]*$/;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// The text a reader counts: markers, citations and (when the sentence cites a source) exact
// quotations removed.
function countedText(text, claims) {
  const ids = [...text.matchAll(MARKER_RE)].map((m) => m[1]);
  const cites = ids.some((id) => claims.get(id)?.kind === "citation")
    || /\[@/.test(text) || new RegExp(CITATION_NUMBERS_RE.source).test(text) || new RegExp(AUTHOR_YEAR_RE.source, "u").test(text);
  let t = text.replace(MARKER_RE, " ").replace(KEY_CITATION_RE, " ").replace(CITATION_NUMBERS_RE, " ").replace(AUTHOR_YEAR_RE, " ");
  if (cites) t = t.replace(QUOTED_RE, " ");
  // What a removed citation leaves behind (a lone full stop or comma) is not a word.
  return t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).join(" ");
}

function splitHint(text) {
  if (text.includes(";")) return "it has a semicolon: end the first sentence there";
  const m = /, (?:but|and|which|so|because|while|whereas)\b/.exec(text) ?? / (?:because|while|whereas) /.exec(text);
  if (m) return `it has "${m[0].trim().replace(/^,\s*/, ", ")}": a new sentence can start there`;
  return "put one idea in each sentence";
}

function lengthFinding(file, line, kind, text, count) {
  const start = text.split(/\s+/).slice(0, 6).join(" ");
  const what = kind === "sentence" ? "sentence" : kind === "list-item" ? "list item" : "table cell";
  const fix = kind === "sentence"
    ? `split it into two sentences (${splitHint(text)}), cut words that repeat what the context says, or, if the words are an exact quotation from a source, put them in quotation marks and cite the source in the same sentence or in a block quote`
    : kind === "list-item"
      ? "split the sentence in two, or shorten it to 26 words or fewer; if the words are an exact quotation, put them in quotation marks and cite the source in the same sentence"
      : "shorten the cell to 26 words or fewer; move the explanation into a sentence below the table and keep the cell to a value or a short label";
  return {
    file, rule: "style", check: "C-S6", line,
    message: `line ${line}: the ${what} starting "${start}..." has ${count} words; the limit is ${WORD_LIMIT}`,
    fix
  };
}

// The body line of each table row, in order, with the separator row left out (the tokeniser drops it).
function rowLines(bodyLines, first) {
  const out = [];
  for (let i = first - 1; i < bodyLines.length && bodyLines[i].trim() !== ""; i++) {
    if (bodyLines[i].includes("|") && !SEPARATOR_ROW_RE.test(bodyLines[i])) out.push(i + 1);
  }
  return out;
}

export function check(content) {
  const findings = [];
  for (const c of content.contributions) checkContribution(c, findings);
  return findings;
}

function checkContribution(c, findings) {
  const body = c.body ?? "";
  const offset = lineOffset(c);
  const file = c.file;
  const claims = new Map();
  for (const e of c.evidence?.claims ?? []) if (isObject(e) && typeof e.id === "string" && !claims.has(e.id)) claims.set(e.id, e);
  const bodyLines = String(body).split(/\r\n|\r|\n/);

  // 1. Length, and 3. heading order, from the tokeniser's units.
  let previous = null;
  for (const unit of proseUnits(body)) {
    if (unit.kind === "heading") {
      if (previous !== null && unit.level > previous + 1) {
        findings.push({
          file, rule: "style", check: "C-S6", line: unit.line + offset,
          message: `line ${unit.line + offset}: heading "${unit.text}" is level ${unit.level} but follows a level ${previous} heading; a heading level is skipped`,
          fix: `make it a level ${previous + 1} heading (${"#".repeat(previous + 1)}), or add the missing level ${previous + 1} heading above it`
        });
      }
      previous = unit.level;
    } else if (unit.kind === "sentence" || unit.kind === "list-item") {
      // A list item is limited sentence by sentence, like a paragraph.
      for (const s of unit.sentences ?? [unit]) {
        const count = wordCount(countedText(s.text, claims));
        if (count > WORD_LIMIT) findings.push(lengthFinding(file, s.line + offset, unit.kind, s.text, count));
      }
    } else if (unit.kind === "table") {
      const lines = rowLines(bodyLines, unit.line);
      unit.cells.forEach((row, r) => {
        for (const cell of row) {
          const count = wordCount(countedText(cell, claims));
          if (count > WORD_LIMIT) findings.push(lengthFinding(file, (lines[r] ?? unit.line) + offset, "table-cell", cell, count));
        }
      });
    }
    // A block quote is exempt from the length limit.
  }

  // 2. Em dash: the character in the author's own text, anywhere in index.md (frontmatter, headings,
  // captions and table cells included). Fenced and inline code are program text or tool output,
  // reproduced exactly, so they are not scanned.
  const raw = String(c.raw ?? body).split(/\r\n|\r|\n/);
  const head = raw.length - bodyLines.length;
  const scanned = typeof c.raw === "string" && head >= 0 ? [...raw.slice(0, head), ...linesWithoutCode(body)] : linesWithoutCode(body);
  scanned.forEach((text, i) => {
    const n = [...text].filter((ch) => ch === EM_DASH).length;
    if (n === 0) return;
    findings.push({
      file, rule: "style", check: "C-S6", line: i + 1,
      message: `line ${i + 1}: ${n === 1 ? "an em dash" : `${n} em dashes`} (the character ${EM_DASH}); this platform does not use it`,
      fix: "replace it with a plain hyphen (-), or with a comma, a colon or a full stop where that reads better; inside inline code or a fenced block it is left alone"
    });
  });

  // 4. Alt text.
  for (const img of imageReferences(body)) {
    if (img.alt.trim() !== "") continue;
    findings.push({
      file, rule: "style", check: "C-S6", line: img.line + offset,
      message: `line ${img.line + offset}: an image has empty alt text; every image needs alt text for readers who cannot see it`,
      fix: "describe what the image shows and why it is there in the square brackets, for example ![Latency by cache size, falling from 240 ms to 80 ms](chart.png)"
    });
  }
  findings.sort((a, b) => a.line - b.line);
}
