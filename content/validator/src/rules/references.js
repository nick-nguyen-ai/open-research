// C-S5, references (spec 5.3 and the reference-resolution paragraph of section 8): every citation in
// the text has an entry in evidence/references.yaml, every entry is cited, each identifier is
// well-formed, and the recorded online check is not `not-found` and not a metadata `mismatch`.
//
// This rule reads recorded data only and never touches the network: the online check is made once,
// by the Write skill, and written into references.yaml. A reference that could not be reached
// (`inaccessible`) or whose host is not allowed (`unchecked`) is not a fabricated reference, so it
// gives no finding; reviewers are shown it. `metadata: uncertain` gives a notice, not a finding.
//
// Citation syntax in index.md: `[@key]`, or several keys in one bracket separated by semicolons,
// `[@a; @b]`; text after a key in its segment is a locator (`[@a, p. 3]`). Code is not scanned.
// A citation claim's `refs` naming a key with no entry is reported by C-S3 (claims.js), not again here;
// such a key still counts as citing its entry.
//
// What the schema rule already reports (the shape of an entry) is skipped here, so one problem is
// never reported twice. The identifier patterns are exported for the survey checks.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LineCounter, parseDocument } from "yaml";
import { CITATION_NUMBERS_RE, proseUnits } from "../prose.js";
import { lineOffset } from "./claims.js";

export const CHECKS = ["C-S5"];

export const IDENTIFIER_PATTERNS = {
  doi: /^10\.\d{4,9}\/\S+$/,
  // Modern (2007 onwards): 1706.03762, 2401.12345v2. Historical: hep-th/9901001, math.GT/0309136v2.
  arxiv: [/^\d{4}\.\d{4,5}(v\d+)?$/, /^[a-z-]+(\.[A-Z]{2})?\/\d{7}(v\d+)?$/],
  url: /^https:\/\/[^\s/?#]+\S*$/
};

const KEY = String.raw`[A-Za-z0-9][A-Za-z0-9_-]*`;
const BRACKET_RE = /\[(@[^[\]]*)\]/g;
// A key ends at white space, a comma, or the end of the segment; anything else glued to it
// (`@smith.2025`) means the author wrote a key the pattern does not allow.
const SEGMENT_RE = new RegExp(String.raw`^\s*@(${KEY})(?=\s|,|$)`);
const WRITTEN_KEY_RE = /^\s*@([^\s,]+)/;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// The body line of the first citation of `key` at or after body line `from`. A prose unit knows
// only the line where its sentence starts, so the raw lines are searched for the bracket itself;
// the sentence line is the fallback.
function lineOfCitation(lines, from, key) {
  const re = new RegExp(String.raw`[\[;]\s*@${key}(?![A-Za-z0-9_-])`);
  for (let i = from - 1; i < lines.length; i++) if (re.test(lines[i])) return i + 1;
  return from;
}

function lineOfBracket(lines, from) {
  for (let i = from - 1; i < lines.length; i++) if (lines[i].includes("[@")) return i + 1;
  return from;
}

// Every citation key in the text, first use only, every bracket that starts with @ but is not a
// list of keys, and whether the text cites with numbers ([1]). Lines are body lines; the caller adds
// the frontmatter offset.
function citationsIn(body) {
  const keys = new Map();
  const bad = new Map();
  const lines = body.split(/\r\n|\r|\n/);
  let numeric = false;
  for (const unit of proseUnits(body)) {
    if (unit.text.match(CITATION_NUMBERS_RE)) numeric = true;
    for (const m of unit.text.matchAll(BRACKET_RE)) {
      for (const segment of m[1].split(";")) {
        const k = SEGMENT_RE.exec(segment);
        if (k) {
          if (!keys.has(k[1])) keys.set(k[1], lineOfCitation(lines, unit.line, k[1]));
        } else if (!bad.has(m[0])) {
          const written = WRITTEN_KEY_RE.exec(segment)?.[1];
          bad.set(m[0], { line: lineOfBracket(lines, unit.line), segment: segment.trim(), ...(written && /^[A-Za-z0-9]/.test(written) ? { written: `@${written}` } : {}) });
        }
      }
    }
  }
  return { keys, bad, numeric };
}

// Why an identifier is malformed and what to write, or null when it is well-formed.
function identifierProblem(kind, value) {
  if (typeof value !== "string") return null;
  if (kind === "doi") {
    if (IDENTIFIER_PATTERNS.doi.test(value)) return null;
    const bare = value.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "").trim();
    return {
      what: `the DOI "${value}" is not well-formed (a DOI is 10.<4 to 9 digits>/<suffix>, with no spaces and no https://doi.org/ prefix)`,
      fix: IDENTIFIER_PATTERNS.doi.test(bare)
        ? `write the identifier value as the bare DOI ${bare}`
        : "copy the DOI from the publisher's page or from Crossref, for example 10.1234/example.5678, and write it with no prefix"
    };
  }
  if (kind === "arxiv") {
    if (IDENTIFIER_PATTERNS.arxiv.some((re) => re.test(value))) return null;
    const bare = value.replace(/^arxiv:\s*/i, "").replace(/^https?:\/\/arxiv\.org\/abs\//i, "").trim();
    return {
      what: `the arXiv identifier "${value}" is not well-formed (use 1706.03762 or 2401.12345v2, or an older form such as hep-th/9901001)`,
      fix: IDENTIFIER_PATTERNS.arxiv.some((re) => re.test(bare))
        ? `write the identifier value as ${bare}, with no prefix`
        : "copy the identifier from the arXiv abstract page, for example 1706.03762, and write it with no prefix"
    };
  }
  if (kind === "url") {
    if (IDENTIFIER_PATTERNS.url.test(value)) return null;
    if (/^http:\/\//i.test(value)) {
      return { what: `the URL "${value}" uses http://; a reference URL must use https://`, fix: `write the identifier value as ${value.replace(/^http:/i, "https:")}, or cite a source that is served over https` };
    }
    return { what: `the URL "${value}" is not a well-formed https URL`, fix: "write the full address starting with https://, for example https://example.org/paper" };
  }
  return null;
}

// The line of each entry's `key` in references.yaml, by position in the list; undefined when the file
// cannot be read again.
function keyLines(file, list) {
  try {
    const lineCounter = new LineCounter();
    const doc = parseDocument(readFileSync(file, "utf8"), { lineCounter });
    return list.map((_, i) => {
      const node = doc.contents?.items?.[i]?.get?.("key", true);
      return node?.range ? lineCounter.linePos(node.range[0]).line : undefined;
    });
  } catch {
    return [];
  }
}

export function check(content, ctx) {
  const findings = [];
  for (const c of content.contributions) checkContribution(c, ctx, findings);
  return findings;
}

function checkContribution(c, ctx, findings) {
  const evidence = c.evidence ?? { claims: [], references: [], runs: [], files: [] };
  const entries = evidence.references.filter((r) => isObject(r) && typeof r.key === "string");
  const { keys: cited, bad, numeric } = citationsIn(c.body ?? "");
  if (entries.length === 0 && cited.size === 0 && bad.size === 0) return;

  const offset = lineOffset(c);
  const refsFile = join(c.dir, "evidence", "references.yaml");
  const addFinding = (file, message, fix, line) => {
    findings.push({ file, rule: "references", check: "C-S5", ...(line === undefined ? {} : { line }), message, fix });
  };
  const add = addFinding;

  const entryLines = keyLines(refsFile, evidence.references);
  const known = new Set(entries.map((r) => r.key));
  const used = new Set(cited.keys());
  for (const claim of evidence.claims) {
    if (isObject(claim) && claim.kind === "citation" && Array.isArray(claim.refs)) {
      for (const key of claim.refs) if (typeof key === "string") used.add(key);
    }
  }

  // 1. The text: every key has an entry; every bracket that starts with @ is a list of keys.
  for (const [key, line] of cited) {
    if (known.has(key)) continue;
    add(c.file, `the citation [@${key}] on line ${line + offset} has no entry in evidence/references.yaml`,
      `add an entry with key "${key}" to evidence/references.yaml (title, identifier and the online check), or correct the key in the text`,
      line + offset);
  }
  for (const [bracket, { line, segment, written }] of bad) {
    if (written) {
      add(c.file, `the citation ${bracket} on line ${line + offset} has a malformed key: "${written}" (a key is letters, digits, hyphen or underscore, and starts with a letter or digit)`,
        `rewrite "${written}" with only letters, digits, hyphen or underscore, for example ${written.replace(/[^A-Za-z0-9_@-]+/g, "-").replace(/-+$/, "")}, and use the same key in evidence/references.yaml`, line + offset);
      continue;
    }
    add(c.file, `the citation ${bracket} on line ${line + offset} is not a list of keys: "${segment}" does not start with @key`,
      "write each citation as [@key], and several as [@a; @b], with the keys from evidence/references.yaml", line + offset);
  }

  // 2. Each entry: identifier, recorded check, and use.
  for (const [index, r] of evidence.references.entries()) {
    if (!isObject(r) || typeof r.key !== "string") continue;
    const line = entryLines[index];
    const add = (file, message, fix) => addFinding(file, message, fix, line);
    const label = `reference "${r.key}"`;
    const id = isObject(r.identifier) ? r.identifier : null;
    const problem = id ? identifierProblem(id.kind, id.value) : null;
    if (problem) add(refsFile, `${label}: ${problem.what}`, problem.fix);

    const checked = isObject(r.checked) ? r.checked : null;
    if (checked?.status === "not-found") {
      add(refsFile, `${label} was recorded as not-found: the online check found no source for ${id ? `${id.kind} ${id.value}` : "its identifier"}`,
        "correct the identifier if it has a typing error and record the check again; if you cannot find the source, remove the entry and the statements that rely on it");
    }
    if (checked?.metadata === "mismatch") {
      add(refsFile, `${label}: the source behind ${id ? `${id.kind} ${id.value}` : "its identifier"} has a different title or year from the entry${[typeof r.title === "string" ? `"${r.title}"` : null, r.year].filter((v) => v != null).length ? ` (${[typeof r.title === "string" ? `"${r.title}"` : null, r.year].filter((v) => v != null).join(", ")})` : ""}`,
        "correct the title and year in the entry to match the source, or the identifier if it points at the wrong source, and record the check again");
    } else if (checked?.metadata === "uncertain") {
      ctx.notices?.push(`${r.key}: title or year could not be confirmed; reviewers check it`);
    }

    if (!used.has(r.key)) {
      add(refsFile, `${label} is in evidence/references.yaml but is never cited in index.md`,
        numeric
          ? `the text cites with numbers such as [1], which this check does not read; cite the entry as [@${r.key}] after the statement it supports, or remove the entry`
          : `cite it with [@${r.key}] after the statement it supports, or remove the entry`);
    }
  }
}
