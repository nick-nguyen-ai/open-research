// Routes IT helpdesk tickets to a support team and scores the routing against hand labels.
//
//   node route.mjs --method keywords --tickets data/eval-tickets.csv --out out/keywords
//   node route.mjs --method centroid --margin 0.05 --train data/train-tickets.csv --tickets data/eval-tickets.csv --out out/centroid
//   node route.mjs --method centroid --sweep 0,0.05,0.1,0.15,0.2 --train data/train-tickets.csv --tickets data/tune-tickets.csv --out out/sweep
//
// keywords: the first team in KEYWORDS with a keyword among the ticket's words; no keyword sends the ticket to the
// triage queue, where a person routes it (the old workflow).
// centroid: TF-IDF vectors from the training tickets; each team's centroid is the mean of its tickets' vectors; a
// ticket goes to the team whose centroid is most similar (cosine) when it leads the next team by at least the
// margin, and to the triage queue otherwise (the new workflow).
// Writes <out>/summary.json and, except for a sweep, <out>/tickets.csv with one row per ticket.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { performance } from "node:perf_hooks";

const TEAMS = ["access", "network", "hardware", "software"];
const TRIAGE = "triage";
// The old workflow's keyword list, checked team by team in this order.
const KEYWORDS = {
  access: ["password", "locked", "login", "mfa", "account"],
  network: ["vpn", "wifi", "internet", "network"],
  hardware: ["laptop", "monitor", "keyboard", "mouse", "screen", "printer", "headset"],
  software: ["install", "licence", "update", "excel", "outlook", "teams"]
};
const STOP_WORDS = new Set([
  "a", "about", "after", "again", "all", "am", "an", "and", "any", "are", "as", "at", "be", "but", "can", "cannot",
  "do", "does", "for", "from", "get", "has", "have", "i", "in", "into", "is", "it", "its", "keeps", "me", "my", "no",
  "not", "of", "on", "or", "please", "since", "so", "still", "that", "the", "this", "to", "today", "was", "when",
  "with", "won", "t", "s", "now", "just", "our", "we", "will", "up", "out", "there", "what", "why", "how"
]);
const TIMING_ROUNDS = 1000;

function readCsv(path) {
  // id,team,text: the text is the last field and holds no comma.
  const [header, ...rows] = readFileSync(path, "utf8").replace(/\r\n?/g, "\n").split("\n").filter((l) => l !== "");
  if (header !== "id,team,text") throw new Error(`${path}: expected the header id,team,text`);
  return rows.map((line) => {
    const [id, team, ...rest] = line.split(",");
    if (!TEAMS.includes(team) || rest.length !== 1) throw new Error(`${path}: bad row ${line}`);
    return { id, team, text: rest[0] };
  });
}

const words = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const terms = (text) => words(text).filter((w) => !STOP_WORDS.has(w));

function keywordRouter() {
  return (ticket) => {
    const ws = new Set(words(ticket.text));
    for (const team of TEAMS) if (KEYWORDS[team].some((k) => ws.has(k))) return { team, score: 1, lead: 1 };
    return { team: TRIAGE, score: 0, lead: 0 };
  };
}

function centroidRouter(training, margin) {
  const df = new Map();
  for (const t of training) for (const w of new Set(terms(t.text))) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = (w) => Math.log((1 + training.length) / (1 + (df.get(w) ?? 0))) + 1;
  const vector = (text) => {
    const tf = new Map();
    for (const w of terms(text)) if (df.has(w)) tf.set(w, (tf.get(w) ?? 0) + 1);
    const v = new Map([...tf].map(([w, n]) => [w, n * idf(w)]));
    const norm = Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0));
    return norm === 0 ? v : new Map([...v].map(([w, x]) => [w, x / norm]));
  };
  const centroids = Object.fromEntries(TEAMS.map((team) => {
    const own = training.filter((t) => t.team === team).map((t) => vector(t.text));
    const sum = new Map();
    for (const v of own) for (const [w, x] of v) sum.set(w, (sum.get(w) ?? 0) + x / own.length);
    const norm = Math.sqrt([...sum.values()].reduce((s, x) => s + x * x, 0));
    return [team, new Map([...sum].map(([w, x]) => [w, x / norm]))];
  }));
  return (ticket) => {
    const v = vector(ticket.text);
    const scores = TEAMS.map((team) => {
      let dot = 0;
      for (const [w, x] of v) dot += x * (centroids[team].get(w) ?? 0);
      return { team, score: dot };
    }).sort((a, b) => b.score - a.score || TEAMS.indexOf(a.team) - TEAMS.indexOf(b.team));
    const lead = scores[0].score - scores[1].score;
    if (scores[0].score === 0 || lead < margin) return { team: TRIAGE, score: scores[0].score, lead };
    return { team: scores[0].team, score: scores[0].score, lead };
  };
}

const pct = (n, d) => Math.round((100 * n) / d);

function evaluate(tickets, route) {
  const rows = tickets.map((t) => ({ ...t, ...{ routed: route(t) } }));
  const correct = rows.filter((r) => r.routed.team === r.team).length;
  const triage = rows.filter((r) => r.routed.team === TRIAGE).length;
  const misrouted = rows.length - correct - triage;
  return {
    rows,
    summary: {
      tickets: rows.length,
      routed_correctly: correct,
      misrouted,
      to_triage: triage,
      correct_percent: pct(correct, rows.length),
      misrouted_percent: pct(misrouted, rows.length),
      triage_percent: pct(triage, rows.length)
    }
  };
}

function timePerThousand(tickets, route) {
  const start = performance.now();
  for (let i = 0; i < TIMING_ROUNDS; i++) for (const t of tickets) route(t);
  const ms = performance.now() - start;
  return Math.round((ms / (TIMING_ROUNDS * tickets.length)) * 1000 * 100) / 100;
}

const { values: args } = parseArgs({
  options: {
    method: { type: "string" }, margin: { type: "string" }, sweep: { type: "string" },
    train: { type: "string" }, tickets: { type: "string" }, out: { type: "string" }
  }
});
if (!["keywords", "centroid"].includes(args.method) || !args.tickets || !args.out) {
  throw new Error("usage: --method keywords|centroid --tickets <csv> --out <dir> [--train <csv>] [--margin m | --sweep m1,m2]");
}
const tickets = readCsv(args.tickets);
const training = args.method === "centroid" ? readCsv(args.train) : [];
mkdirSync(args.out, { recursive: true });

if (args.sweep) {
  const sweep = args.sweep.split(",").map(Number).map((margin) => ({ margin, ...evaluate(tickets, centroidRouter(training, margin)).summary }));
  writeFileSync(join(args.out, "summary.json"), `${JSON.stringify({ method: "centroid", training_tickets: training.length, sweep }, null, 2)}\n`);
} else {
  const margin = args.method === "centroid" ? Number(args.margin) : null;
  const route = args.method === "keywords" ? keywordRouter() : centroidRouter(training, margin);
  const { rows, summary } = evaluate(tickets, route);
  const csv = ["id,team,routed_to,score,lead,correct", ...rows.map((r) =>
    [r.id, r.team, r.routed.team, r.routed.score.toFixed(3), r.routed.lead.toFixed(3), r.routed.team === r.team ? "yes" : "no"].join(","))];
  writeFileSync(join(args.out, "tickets.csv"), `${csv.join("\n")}\n`);
  const out = {
    method: args.method,
    ...(margin === null ? {} : { margin, training_tickets: training.length }),
    ...summary,
    ms_per_thousand_tickets: timePerThousand(tickets, route),
    timing_rounds: TIMING_ROUNDS
  };
  writeFileSync(join(args.out, "summary.json"), `${JSON.stringify(out, null, 2)}\n`);
}
