// Routes support tickets to a queue with keyword rules, and scores the routing against the tickets' labels.
// Usage: node route.mjs --rules <rules.json> [--synonyms] --data <tickets.csv> --out <result.json>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { rules: { type: "string" }, data: { type: "string" }, out: { type: "string" }, synonyms: { type: "boolean" } } });
// With --synonyms, each synonym in a ticket's text is replaced by the keyword it stands for (synonyms.mjs).
const expand = values.synonyms ? (await import("./synonyms.mjs")).expand : (text) => text;
for (const name of ["rules", "data", "out"]) {
  if (!values[name]) throw new Error(`--${name} is required`);
}

// Each queue lists its keywords (a word, or words in a row); a ticket goes to the queue with the most keywords among
// its words, else to "other".
const rules = JSON.parse(readFileSync(values.rules, "utf8"));
function route(text) {
  const words = ` ${text.split(/[^a-z']+/).filter(Boolean).join(" ")} `;
  let best = "other";
  let bestHits = 0;
  for (const [queue, keywords] of Object.entries(rules.queues)) {
    const hits = keywords.filter((k) => words.includes(` ${k} `)).length;
    if (hits > bestHits) {
      best = queue;
      bestHits = hits;
    }
  }
  return best;
}

// tickets.csv: id,label,text (the text may hold commas).
const rows = readFileSync(values.data, "utf8").trim().split(/\r?\n/).slice(1).map((line) => {
  const [id, label, ...text] = line.split(",");
  return { id, label, text: expand(text.join(",").toLowerCase()) };
});
const predicted = rows.map((r) => route(r.text));

// Accuracy, and the F1 of each label averaged over the labels (macro F1).
const labels = [...new Set(rows.map((r) => r.label))].sort();
const f1s = labels.map((label) => {
  const tp = rows.filter((r, i) => r.label === label && predicted[i] === label).length;
  const fp = rows.filter((r, i) => r.label !== label && predicted[i] === label).length;
  const fn = rows.filter((r, i) => r.label === label && predicted[i] !== label).length;
  return tp === 0 ? 0 : (2 * tp) / (2 * tp + fp + fn);
});
const round = (x) => Math.round(x * 1000) / 1000;
const result = {
  rules: values.rules,
  data: values.data,
  tickets: rows.length,
  f1: round(f1s.reduce((a, b) => a + b, 0) / labels.length),
  accuracy: round(rows.filter((r, i) => r.label === predicted[i]).length / rows.length)
};
mkdirSync(dirname(values.out), { recursive: true });
writeFileSync(values.out, `${JSON.stringify(result, null, 2)}\n`);
console.log(`${values.rules} on ${values.data}: f1 ${result.f1}, accuracy ${result.accuracy}, ${result.tickets} tickets`);
