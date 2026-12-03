// The governance document and the pilot note (spec section 9, O11, N75), tied to the standard as shipped and to
// the spec's type and star tables. Expectations come from loadStandard, EXEMPTIONS and the spec file, never from
// copies pasted here, so a release that changes a type's reviewers or stars, or a new exemption, fails this test
// until docs/governance.md says the same.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { proseUnits, wordCount } from "../src/prose.js";
import { loadStandard } from "../src/standard.js";
import { EXEMPTIONS } from "../src/rules/numbers.js";
import { STANDARD_DIR } from "./standard-dir.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const readRepo = (rel) => {
  const path = join(ROOT, rel);
  return existsSync(path) ? readFileSync(path, "utf8").replace(/\r\n?/g, "\n") : "";
};
const GOVERNANCE = "docs/governance.md";
const PILOT = "docs/pilot-note.md";
const SPEC = "docs/superpowers/specs/2026-12-02-a4e-plugin-design.md";
const WORD_LIMIT = 26;
const PILOT_WORD_LIMIT = 400;

const standard = loadStandard(STANDARD_DIR);
const spec = readRepo(SPEC);
const governance = () => readRepo(GOVERNANCE);
const pilot = () => readRepo(PILOT);

// The text from the line starting with `from` up to the next line starting with `to`.
function between(text, from, to) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.startsWith(from));
  assert.ok(start >= 0, `no line starts with ${from}`);
  const end = lines.findIndex((l, i) => i > start && l.startsWith(to));
  return lines.slice(start, end < 0 ? undefined : end).join("\n");
}

// Every Markdown table in `text`, as { header, rows } of raw cells (trimmed, separator row dropped).
function tables(text) {
  const out = [];
  let block = null;
  for (const line of text.split("\n")) {
    if (/^\s*\|/.test(line)) {
      const cells = line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
      if (!block) out.push((block = { header: cells, rows: [] }));
      else block.rows.push(cells);
    } else block = null;
  }
  return out;
}

const plain = (cell) => cell.replace(/\*\*/g, "").replace(/`/g, "").trim();
const typeKey = (name) => plain(name).toLowerCase().replace(/\s+/g, "-");
const column = (table, name) => {
  const i = table.header.findIndex((h) => plain(h) === name);
  assert.ok(i >= 0, `table ${table.header.join(" | ")} has no column ${name}`);
  return i;
};
const tableWith = (text, ...names) => {
  const found = tables(text).filter((t) => names.every((n) => t.header.some((h) => plain(h) === n)));
  assert.equal(found.length, 1, `expected one table with the columns ${names.join(", ")}, found ${found.length}`);
  return found[0];
};

// Spec 5.1: reviewers and author stars per type. Spec 9.11: stars per verification per type.
function specTypes() {
  const table = tableWith(between(spec, "### 5.1", "### 5.2"), "Type", "Reviewers", "Author stars");
  const types = {};
  for (const row of table.rows) {
    types[typeKey(row[column(table, "Type")])] = {
      name: plain(row[column(table, "Type")]),
      reviewers: Number(row[column(table, "Reviewers")]),
      author_stars: Number(row[column(table, "Author stars")])
    };
  }
  const stars = tableWith(between(spec, "### 9.11", "### 9.12"), "Event", "Stars");
  const verification = stars.rows.find((r) => /^Verification recorded/.test(plain(r[0])));
  assert.ok(verification, "spec 9.11 has the verification row");
  for (const [, name, n] of plain(verification[1]).matchAll(/([A-Z][a-z]+(?: [a-z]+)?) (\d+)/g)) types[typeKey(name)].verifier_stars = Number(n);
  return types;
}

// What the governance document must say for each type: the standard for an available type, the spec otherwise.
function expectedTypes() {
  const out = {};
  for (const [key, t] of Object.entries(specTypes())) {
    const config = Object.hasOwn(standard.types, key) ? standard.types[key] : null;
    out[key] = {
      name: t.name,
      available: config !== null,
      reviewers: config ? config.reviewers : t.reviewers,
      author_stars: config ? config.author_stars : t.author_stars,
      verifier_stars: config ? config.verifier_stars : t.verifier_stars
    };
  }
  return out;
}

const LABEL_START = /\[(?:here:|process|deployment)/g;
// R9: a label starts with [here:, [process or [deployment, and ends the bullet (the bullet's full stop after it).
const LABEL_AT_END = /\[(?:here:|process|deployment)[^[\]]*\]\.$/;

const ruleItems = (text) => proseUnits(text).filter((u) => u.kind === "list-item" && u.section !== null);

// Every sentence a reader reads as prose: paragraph sentences, each sentence of a list item, and each sentence
// of a table cell. Headings are titles, not sentences.
function sentences(text) {
  const out = [];
  for (const unit of proseUnits(text)) {
    if (unit.kind === "sentence") out.push(unit);
    else if (unit.kind === "list-item" || unit.kind === "quote") out.push(...(unit.sentences ?? [unit]).map((s) => ({ ...s, line: s.line ?? unit.line })));
    else if (unit.kind === "table") {
      for (const cell of unit.cells.flat()) for (const s of proseUnits(cell)) if (s.kind === "sentence") out.push({ text: s.text, line: unit.line });
    }
  }
  return out;
}

test("both documents exist", () => {
  assert.ok(governance().length > 0, `${GOVERNANCE} is missing`);
  assert.ok(pilot().length > 0, `${PILOT} is missing`);
});

test("the governance document follows spec section 9 in order: one ## heading per spec 9.x section", () => {
  const titles = [...between(spec, "## 9.", "## 10.").matchAll(/^### 9\.\d+ (.+)$/gm)].map((m) => m[1].replace(/\s*\[[^\]]*\]\s*$/, "").trim());
  assert.equal(titles.length, 16);
  const headings = proseUnits(governance()).filter((u) => u.kind === "heading" && u.level === 2).map((u) => u.text);
  let at = -1;
  for (const title of titles) {
    const i = headings.indexOf(title);
    assert.ok(i > at, `"## ${title}" is missing or out of order (headings: ${headings.join(" / ")})`);
    at = i;
  }
});

test("every check id of the common checks and of every available type is listed with its kind", () => {
  const ids = new Map([...standard.common, ...Object.values(standard.types).flatMap((t) => t.checks)].map((c) => [c.id, c.kind]));
  const listed = new Map();
  for (const t of tables(governance()).filter((t) => t.header.some((h) => plain(h) === "Check"))) {
    for (const row of t.rows) listed.set(plain(row[column(t, "Check")]), plain(row[column(t, "Kind")]));
  }
  assert.deepEqual([...listed.keys()].sort(), [...ids.keys()].sort(), "the check tables list exactly the standard's checks");
  for (const [id, kind] of ids) assert.equal(listed.get(id), kind, `${id} is a ${kind} check`);
  // The document says every listed check is must-pass.
  for (const c of [...standard.common, ...Object.values(standard.types).flatMap((t) => t.checks)]) assert.equal(c.must_pass, true, `${c.id} is must-pass`);
  // Each id also appears as a whole token, so C-S1 is never satisfied by C-S10.
  for (const id of ids.keys()) {
    const re = new RegExp(`(?<![A-Za-z0-9.-])${id.replace(/[.]/g, "\\.")}(?![A-Za-z0-9-]|\\.[A-Za-z0-9])`);
    assert.match(governance(), re, id);
  }
});

test("the type table equals the standard for available types and spec 5.1 for the others", () => {
  const table = tableWith(governance(), "Type", "Reviewers", "Author stars", "Available now");
  const expected = expectedTypes();
  const seen = {};
  for (const row of table.rows) {
    seen[typeKey(row[column(table, "Type")])] = {
      name: plain(row[column(table, "Type")]),
      available: plain(row[column(table, "Available now")]) === "yes",
      reviewers: Number(row[column(table, "Reviewers")]),
      author_stars: Number(row[column(table, "Author stars")])
    };
  }
  const want = Object.fromEntries(Object.entries(expected).map(([k, t]) => [k, { name: t.name, available: t.available, reviewers: t.reviewers, author_stars: t.author_stars }]));
  assert.deepEqual(seen, want);
});

test("the star table equals the standard for available types and spec 5.1 and 9.11 for the others", () => {
  const table = tableWith(governance(), "Type", "Stars for publishing", "Stars for each verification");
  const seen = {};
  for (const row of table.rows) {
    seen[typeKey(row[column(table, "Type")])] = {
      author_stars: Number(row[column(table, "Stars for publishing")]),
      verifier_stars: Number(row[column(table, "Stars for each verification")])
    };
  }
  const want = Object.fromEntries(Object.entries(expectedTypes()).map(([k, t]) => [k, { author_stars: t.author_stars, verifier_stars: t.verifier_stars }]));
  assert.deepEqual(seen, want);
});

test("every bullet under a section heading ends with exactly one enforcement label", () => {
  const items = ruleItems(governance());
  assert.ok(items.length > 50, `expected the full framework, found ${items.length} rules`);
  for (const item of items) {
    assert.match(item.text, LABEL_AT_END, `line ${item.line}: "${item.text}" does not end with a label`);
    assert.equal(item.text.match(LABEL_START).length, 1, `line ${item.line}: "${item.text}" has more than one label`);
  }
});

test("a [here: ...] label names a stage, and a rule enforced from a later stage says how it is followed until then", () => {
  const units = proseUnits(governance());
  for (const item of ruleItems(governance())) {
    const label = item.text.match(LABEL_AT_END)[0];
    if (!label.startsWith("[here:")) continue;
    const stages = [...label.matchAll(/Stages? (\d)(?: and (\d))?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean).map(Number);
    assert.ok(stages.length > 0 && stages.every((s) => s >= 1 && s <= 5), `line ${item.line}: ${label} names no stage from 1 to 5`);
    const first = Math.min(...stages);
    if (first === 1) continue;
    // "Until Stage <n>, ..." in the rule itself, or once for its whole section.
    const until = `Until Stage ${first},`;
    const said = item.text.includes(until) || units.some((u) => u.kind === "sentence" && u.section === item.section && u.text.startsWith(until));
    assert.ok(said, `line ${item.line}: enforced from Stage ${first}, but neither the rule nor its section says "${until} ..."`);
  }
});

test("the rules the owner has not decided carry [call], as many as in spec section 9 and the list of 6.2 it restates", () => {
  const calls = (text) => proseUnits(text).filter((u) => u.kind === "list-item").reduce((n, u) => n + (u.text.match(/\[call\]/g) ?? []).length, 0);
  const specCalls = calls(between(spec, "## 9.", "## 10.")) + calls(between(spec, "### 6.2", "A published contribution keeps"));
  const docCalls = ruleItems(governance()).reduce((n, u) => n + (u.text.match(/\[call\]/g) ?? []).length, 0);
  assert.ok(specCalls > 0);
  assert.equal(docCalls, specCalls);
});

test("every exemption of C-S4 is listed by name, in the words of EXEMPTIONS", () => {
  const table = tableWith(governance(), "Exemption", "What C-S4 does not count");
  const rows = new Map(table.rows.map((r) => [r[0], r[1]]));
  assert.deepEqual([...rows.keys()], EXEMPTIONS.map((e) => `\`${e.id}\``));
  for (const e of EXEMPTIONS) assert.equal(rows.get(`\`${e.id}\``), e.text, e.id);
});

test("the two open decisions on stars are recommendations awaiting the owner, marked provisional", () => {
  const items = ruleItems(governance()).filter((u) => /^(?:\*\*)?Open decision [12]\b/.test(u.text));
  assert.equal(items.length, 2, "Open decision 1 and Open decision 2");
  for (const item of items) {
    assert.ok(item.text.includes("Recommendation, awaiting the owner"), item.text);
    assert.match(item.text, /provisional/i, item.text);
    assert.equal(item.section, "Stars");
  }
});

test("every prose sentence of both documents has 26 words or fewer", () => {
  for (const [name, text] of [[GOVERNANCE, governance()], [PILOT, pilot()]]) {
    const all = sentences(text);
    assert.ok(all.length > 0, `${name} has no sentences`);
    const long = all.filter((s) => wordCount(s.text) > WORD_LIMIT).map((s) => `line ${s.line}: ${wordCount(s.text)} words: "${s.text}"`);
    assert.deepEqual(long, [], `${name} has sentences over ${WORD_LIMIT} words`);
  }
});

test("neither document uses a retired word (constraints: judge, tier, replication, endorsement, adoption, override; the glossary avoids verdict)", () => {
  for (const [name, text] of [[GOVERNANCE, governance()], [PILOT, pilot()]]) {
    for (const word of [String.raw`judg\w*`, "tiers?", "replications?", "endorsements?", "adoptions?", String.raw`overrid\w*`, "verdicts?"]) {
      assert.doesNotMatch(text, new RegExp(String.raw`\b${word}\b`, "i"), `${name}: ${word}`);
    }
  }
});

test("no em dash in either document or in content/README.md", () => {
  for (const rel of [GOVERNANCE, PILOT, "content/README.md"]) {
    const text = readRepo(rel);
    assert.ok(text.length > 0, rel);
    assert.ok(!text.includes("—"), `${rel} has an em dash`);
  }
});

test("the pilot note is one page: at most 400 words, counted over the whole file", () => {
  const n = wordCount(pilot());
  assert.ok(n > 0 && n <= PILOT_WORD_LIMIT, `${PILOT} has ${n} words`);
});

test("the pilot note gives an author what they meet in the pilot, and where the full rules are", () => {
  const text = pilot();
  for (const phrase of ["pilot", "5 working days", "the owner", "tag the owner", "nick-nguyen-ai", "second founding editor", "docs/governance.md"]) {
    assert.ok(text.includes(phrase), `${PILOT}: ${phrase}`);
  }
  assert.ok(governance().includes("docs/pilot-note.md"), "the governance document points to the pilot note");
  assert.ok(readRepo("content/README.md").includes("docs/governance.md"), "content/README.md points to the governance document");
  assert.ok(!readRepo("content/README.md").includes("until\ndocs/governance.md exists") && !/until\s+docs\/governance\.md\s+exists/.test(readRepo("content/README.md")));
});
