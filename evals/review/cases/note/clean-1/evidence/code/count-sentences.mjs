// Counts the sentences in each support reply and compares the count with the hand count.
//
//   node count-sentences.mjs --method split --replies data/replies.csv --out out/split
//   node count-sentences.mjs --method segmenter --replies data/replies.csv --out out/segmenter
//
// split: a new sentence starts after ".", "!" or "?" followed by white space (the regular expression our tools used).
// segmenter: the sentences Intl.Segmenter finds with the "en" locale and sentence granularity.
// Writes <out>/summary.json and <out>/replies.csv, one row per reply.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

// RFC 4180 fields: a field may be quoted, and a quoted field may hold commas and doubled quotation marks.
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  const [header, ...data] = rows;
  return data.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
const count = {
  split: (text) => text.split(/(?<=[.!?])\s+/).filter((s) => s.trim() !== "").length,
  segmenter: (text) => [...segmenter.segment(text)].filter((s) => s.segment.trim() !== "").length
};

const { values } = parseArgs({ options: { method: { type: "string" }, replies: { type: "string" }, out: { type: "string" } } });
if (!count[values.method] || !values.replies || !values.out) {
  console.error("usage: node count-sentences.mjs --method split|segmenter --replies <csv> --out <folder>");
  process.exit(2);
}
const replies = parseCsv(readFileSync(values.replies, "utf8"));
const rows = replies.map((r) => ({ id: r.id, expected: Number(r.sentences), counted: count[values.method](r.text) }));
const matched = rows.filter((r) => r.counted === r.expected).length;
const summary = {
  method: values.method,
  runtime: `node ${process.versions.node}, ICU ${process.versions.icu}`,
  replies: rows.length,
  matched,
  matched_percent: Math.round((100 * matched) / rows.length),
  too_many: rows.filter((r) => r.counted > r.expected).length,
  too_few: rows.filter((r) => r.counted < r.expected).length
};
mkdirSync(values.out, { recursive: true });
writeFileSync(join(values.out, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
const csv = ["id,expected,counted", ...rows.map((r) => `${r.id},${r.expected},${r.counted}`)].join("\n");
writeFileSync(join(values.out, "replies.csv"), `${csv}\n`);
console.log(`wrote ${values.out}`);
