import { readFileSync } from "node:fs";
import { inventories, isBinary } from "../files.js";
import { scanDetailed } from "../scan.js";

export const CHECKS = ["C-S7"];
export const KIND = "invariant";

const DATA_FIELDS = ["name", "version", "access", "classification"];

const LIMIT = " This scan checks a fixed set of patterns, so a clean result is not proof that nothing sensitive is present.";
const FIX = {
  secret: (path) => `remove the secret from ${path} and rotate it, since it is now exposed; this check cannot be appealed.${LIMIT}`,
  email: (path) => `remove the e-mail address from ${path}, or use an address at example.com; this check cannot be appealed.${LIMIT}`,
  phone: (path) => `remove the phone number from ${path}; this check cannot be appealed.${LIMIT}`,
  "restricted-marker": (path) => `remove the restricted data from ${path} and refer to it by name, version, access route and classification instead; this check cannot be appealed.${LIMIT}`
};

function describe(hit) {
  if (hit.kind === "secret") return `a possible secret (${hit.label})`;
  if (hit.kind === "email") return "an e-mail address that is not at an example domain";
  if (hit.kind === "phone") return "a phone number";
  return "a restricted-data marker";
}

// The lines of index.md frontmatter that belong to the `authors` key. An author's contact is public
// by design, so an e-mail address or phone number there is not a finding; a secret or a marker still is.
function authorLines(text) {
  const lines = text.split(/\r\n|\r|\n/);
  const inside = new Set();
  if (lines[0]?.trim() !== "---") return inside;
  let authors = false;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") break;
    if (/^[A-Za-z_][\w-]*\s*:/.test(lines[i])) authors = /^authors\s*:/.test(lines[i]);
    if (authors) inside.add(i + 1);
  }
  return inside;
}

// C-S7 is an invariant check (spec 6.6): it runs on every contribution folder whatever the scope. It
// scans every submitted file (the scan inventory, scorecards included) and never echoes the matched
// text: a finding names the kind of thing found, the file and the line.
export function check(content, ctx) {
  const findings = [];
  for (const c of content.contributions) {
    for (const f of inventories(c.dir).scan) {
      if (f.symlink || isBinary(f.path)) continue; // an image is not text; a link is never followed (C-S8 reports it). Every other file is scanned, even one the allow-list rejects
      const text = readFileSync(f.abs, "utf8");
      const inAuthors = f.path === "index.md" ? authorLines(text) : new Set();
      for (const hit of scanDetailed(text, ctx.standard.safety)) {
        if (inAuthors.has(hit.line) && (hit.kind === "email" || hit.kind === "phone")) continue;
        findings.push({
          file: f.abs, rule: "safety", check: "C-S7", line: hit.line,
          message: `${f.path} has ${describe(hit)} on line ${hit.line}`,
          fix: FIX[hit.kind](f.path)
        });
      }
    }
    for (const run of c.evidence?.runs ?? []) findings.push(...runDataFindings(run));
  }
  return findings;
}

// A run record's `data` list names each dataset by name, version, access route and classification.
// The schema requires all four; naming the run here tells the author where the gap is.
function runDataFindings(run) {
  const out = [];
  const id = typeof run.data?.id === "string" ? `run "${run.data.id}"` : "a run record";
  for (const part of ["observed", "supplied"]) {
    const list = run.data?.[part]?.data;
    if (!Array.isArray(list)) continue;
    list.forEach((entry, i) => {
      const missing = DATA_FIELDS.filter((k) => typeof entry?.[k] !== "string" || entry[k].trim() === "");
      if (missing.length === 0) return;
      out.push({
        file: run.file, rule: "safety", check: "C-S7",
        message: `${id}: data entry ${i + 1} is missing ${missing.join(", ")}`,
        fix: `give every data entry its name, version, access route and classification, so the data is referenced and never copied; add ${missing.join(", ")} to data entry ${i + 1} in ${part}.data`
      });
    });
  }
  return out;
}
