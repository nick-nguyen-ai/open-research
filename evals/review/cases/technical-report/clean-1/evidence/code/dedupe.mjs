// Flags pairs of FAQ questions as duplicates and scores the flags against hand labels.
//
//   node dedupe.mjs --method exact --pairs data/eval-pairs.csv --out out/exact
//   node dedupe.mjs --method overlap --threshold 0.5 --pairs data/eval-pairs.csv --out out/overlap
//   node dedupe.mjs --method overlap --sweep 0.3,0.4,0.5,0.6,0.7 --pairs data/tune-pairs.csv --out out/sweep
//
// exact: the two questions are equal once lower-cased, with punctuation and repeated spaces removed (the old workflow).
// overlap: the Jaccard overlap of the two questions' content words is at least the threshold (the new workflow).
// Writes <out>/summary.json and, except for a sweep, <out>/pairs.csv with one row per pair.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { performance } from "node:perf_hooks";

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "can", "do", "does", "for", "how", "i", "in", "is", "it", "my", "of", "on", "or",
  "the", "to", "what", "when", "where", "which", "why", "with", "you", "your"
]);
const TIMING_ROUNDS = 1000;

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

const normalise = (q) => q.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const contentWords = (q) => new Set(normalise(q).split(" ").filter((w) => w && !STOP_WORDS.has(w)));

function overlap(a, b) {
  const wa = contentWords(a);
  const wb = contentWords(b);
  const shared = [...wa].filter((w) => wb.has(w)).length;
  const union = new Set([...wa, ...wb]).size;
  return union === 0 ? 0 : shared / union;
}

const score = {
  exact: (p) => (normalise(p.question_a) === normalise(p.question_b) ? 1 : 0),
  overlap: (p) => overlap(p.question_a, p.question_b)
};

const round = (x, digits) => Number(x.toFixed(digits));
const percent = (n, d) => (d === 0 ? 0 : Math.round((100 * n) / d));

function evaluate(pairs, method, threshold) {
  const rows = pairs.map((p) => {
    const s = score[method](p);
    const flagged = method === "exact" ? s === 1 : s >= threshold;
    return { pair_id: p.pair_id, label: p.label, score: round(s, 2), flagged: flagged ? "yes" : "no" };
  });
  const dup = rows.filter((r) => r.label === "duplicate");
  const flagged = rows.filter((r) => r.flagged === "yes");
  const found = dup.filter((r) => r.flagged === "yes").length;
  const falseFlags = flagged.filter((r) => r.label !== "duplicate").length;
  return {
    rows,
    summary: {
      pairs: rows.length,
      duplicate_pairs: dup.length,
      flagged: flagged.length,
      duplicates_found: found,
      false_flags: falseFlags,
      recall_percent: percent(found, dup.length),
      precision_percent: percent(flagged.length - falseFlags, flagged.length)
    }
  };
}

// The time to score every pair, measured over many rounds so the clock's resolution does not dominate.
function msPerThousandPairs(pairs, method) {
  const start = performance.now();
  for (let r = 0; r < TIMING_ROUNDS; r++) for (const p of pairs) score[method](p);
  const elapsed = performance.now() - start;
  return round((1000 * elapsed) / (TIMING_ROUNDS * pairs.length), 2);
}

const { values } = parseArgs({
  options: {
    method: { type: "string" },
    threshold: { type: "string" },
    sweep: { type: "string" },
    pairs: { type: "string" },
    out: { type: "string" }
  }
});
if (!score[values.method] || !values.pairs || !values.out) {
  console.error("usage: node dedupe.mjs --method exact|overlap [--threshold <t> | --sweep <t,t,...>] --pairs <csv> --out <folder>");
  process.exit(2);
}
const pairs = parseCsv(readFileSync(values.pairs, "utf8"));
mkdirSync(values.out, { recursive: true });

if (values.sweep) {
  const thresholds = values.sweep.split(",").map(Number);
  const sweep = thresholds.map((t) => ({ threshold: t, ...evaluate(pairs, values.method, t).summary }));
  writeFileSync(join(values.out, "summary.json"), `${JSON.stringify({ method: values.method, sweep }, null, 2)}\n`);
} else {
  const threshold = values.method === "overlap" ? Number(values.threshold) : null;
  const { rows, summary } = evaluate(pairs, values.method, threshold);
  const result = { method: values.method, threshold, ...summary, ms_per_thousand_pairs: msPerThousandPairs(pairs, values.method), timing_rounds: TIMING_ROUNDS };
  writeFileSync(join(values.out, "summary.json"), `${JSON.stringify(result, null, 2)}\n`);
  const csv = ["pair_id,label,score,flagged", ...rows.map((r) => `${r.pair_id},${r.label},${r.score},${r.flagged}`)].join("\n");
  writeFileSync(join(values.out, "pairs.csv"), `${csv}\n`);
}
console.log(`wrote ${values.out}`);
