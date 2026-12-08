// The governance document and the pilot note (spec section 9, O11, N75), tied to the standard as shipped and to
// the spec's type and star tables. Expectations come from loadStandard, EXEMPTIONS and the spec file, never from
// copies pasted here, so a release that changes a type's reviewers or stars, or a new exemption, fails this test
// until docs/governance.md says the same.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { fencedBlocks, proseUnits, sectionOf, wordCount } from "../src/prose.js";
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
const PLAN = "docs/superpowers/plans/2026-12-02-a4e-plugin.md";
const TEMPLATES = "docs/PULL_REQUEST_TEMPLATE";
const APPEAL = `${TEMPLATES}/appeal.md`;
const RULING = `${TEMPLATES}/ruling.md`;
const CHECKLIST = "docs/maintainer-checklist.md";
const WORD_LIMIT = 26;
const PILOT_WORD_LIMIT = 400;
const CHECKLIST_WORD_LIMIT = 500;
// Owner decision 27, verbatim. The second sentence is matched without its full stop, because a rule in the
// governance document ends with its label.
const DECISION_27 = [
  "The pilot runs with one human editor (the owner) and one AI stand-in, labelled as such (owner decision 22); it is not a second human reader.",
  "A second founding editor, a person, is recruited before general launch"
];
// What a pull request made by the AI stand-in says (owner decision 26).
const STAND_IN_PR = "produced by the AI stand-in (decision 22), pushed by the owner";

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
  // The document says every listed check is must-pass, except the advisory ones it names.
  const advisory = [...standard.common, ...Object.values(standard.types).flatMap((t) => t.checks)].filter((c) => !c.must_pass).map((c) => c.id);
  assert.deepEqual(advisory, ["U10"], "the document names U10 as the one advisory check");
  assert.match(governance(), /Every check below is must-pass, except U10, which is advisory/);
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

// The names a `[here: ...]` label may use: every check id in the standard, plus the skills and components that
// enforce rules now or in a later stage. A name outside this list fails, so a label cannot name something that
// does not exist or is not planned; Task 37 checks that each Stage 1 name exists at the boundary.
const COMPONENTS = [
  "CI", "the scorecard rule", "the scorecard rule in CI", "the combine function", "the fingerprint", "the release test",
  "the run record schema", "the reviewer agent", "the governance test", "the type files of the standard",
  "the automatic-merge path list in CI", "every skill",
  "the Review skill", "the Write skill", "the Implement skill", "the Read skill", "a4e fetch", "the Review skill's re-run",
  "the Contribute skill's revise operation", "the Tutorial's script checks", "the Technical report's script checks",
  "the Paper's script checks", "records checks", "the ruling schema",
  "the updates check", "calibration mode", "star derivation", "status derivation", "the site", "the site build",
  "the site acceptance check"
];

function hereLabel(item) {
  const label = item.text.match(LABEL_AT_END)[0];
  if (!label.startsWith("[here:")) return null;
  const m = /^\[here: (.+), (Stages? [\d, and]+)\]\.$/.exec(label);
  assert.ok(m, `line ${item.line}: ${label} is not [here: <names>, Stage <n>]`);
  return { label, names: m[1].split(" and ").map((n) => n.trim()), stages: (m[2].match(/\d/g) ?? []).map(Number) };
}

test("a [here: ...] label names known checks or components and a stage from 1 to 5", () => {
  const known = new Set([...standard.common, ...Object.values(standard.types).flatMap((t) => t.checks)].map((c) => c.id).concat(COMPONENTS));
  for (const item of ruleItems(governance())) {
    const here = hereLabel(item);
    if (!here) continue;
    for (const name of here.names) assert.ok(known.has(name), `line ${item.line}: ${here.label} names "${name}", which is no check id and no known component`);
    assert.ok(here.stages.length > 0 && here.stages.every((s) => s >= 1 && s <= 5), `line ${item.line}: ${here.label} names no stage from 1 to 5`);
  }
});

test("a rule enforced from a later stage says how it is followed until then, in a sentence with content", () => {
  const units = proseUnits(governance());
  // "Until Stage <n>, ..." with at least three words after the comma, in the rule itself or once for its section.
  const says = (text, n) => text.split(`Until Stage ${n},`).slice(1).some((rest) => wordCount(rest.replace(/\[[^\]]*\]\.?/g, "")) >= 3);
  for (const item of ruleItems(governance())) {
    const here = hereLabel(item);
    if (!here) continue;
    const first = Math.min(...here.stages);
    if (first === 1) continue;
    const said = says(item.text, first) || units.some((u) => u.kind === "sentence" && u.section === item.section && u.text.startsWith(`Until Stage ${first},`) && says(u.text, first));
    assert.ok(said, `line ${item.line}: enforced from Stage ${first}, but neither the rule nor its section says "Until Stage ${first}, ..."`);
  }
});

test("a rule about automatic merge matches the committed path list: switched on, and said so where the rules are", () => {
  const committed = JSON.parse(readRepo("toolkit/plugins/a4e/checks/auto-merge-paths.json"));
  assert.ok(committed.allow.length > 0, "automatic merge is switched on at the Stage 1 boundary");
  const text = governance();
  assert.doesNotMatch(text, /automatic merge is not switched on/i);
  const units = proseUnits(text);
  const items = ruleItems(text).filter((u) => /automatic-merge path list|merges automatically/.test(u.text));
  assert.ok(items.length >= 3);
  // The section that holds the merge rules names the committed list.
  assert.ok(units.some((u) => u.kind === "sentence" && u.text.startsWith("Automatic merge is switched on for the paths listed in")));
});

// Each `[call]` rule of the document, by a phrase it holds, with a phrase of the spec rule (section 9 or the 6.2
// list) that carries `[call]`. The splitting rule is stated twice in the spec, with `[call]` only in 9.13; the
// document marks it in both places.
const CALLS = [
  ["within 30 days", "within 30 days of the ruling"],
  ["reconsider a ruling", "reconsidered by a different editor"],
  ["stands aside", "stands aside from a contribution they verified"],
  ["several Notes to collect stars", "several Notes to collect stars [call]"],
  ["suspend their publishing", "suspend that person's publishing"],
  ["latest independent round must pass", "the latest independent round"],
  ["independent round's editor", "whose membership covers its date"]
];

test("each [call] mark sits on the rule the spec marks [call], and on no other rule", () => {
  const specCallItems = [...proseUnits(between(spec, "## 9.", "## 10.")), ...proseUnits(between(spec, "### 6.2", "A published contribution keeps"))]
    .filter((u) => u.kind === "list-item" && u.text.includes("[call]")).map((u) => u.text);
  const specRaw = between(spec, "### 6.2", "## 10.");
  for (const [, specPhrase] of CALLS) {
    assert.ok(specCallItems.some((t) => t.includes(specPhrase)) || /\[call\]/.test(specRaw.split("\n").find((l) => l.includes(specPhrase)) ?? ""), `the spec marks "${specPhrase}" [call]`);
  }
  for (const item of ruleItems(governance())) {
    const marked = item.text.includes("[call]");
    const listed = CALLS.some(([phrase]) => item.text.includes(phrase));
    assert.equal(marked, listed, `line ${item.line}: "${item.text}" ${marked ? "carries [call] but is not a [call] rule" : "is a [call] rule without the mark"}`);
  }
  for (const [phrase] of CALLS) assert.ok(ruleItems(governance()).some((u) => u.text.includes(phrase) && u.text.includes("[call]")), `a [call] rule holds "${phrase}"`);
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

// The governance documents a reader meets: the two above, the maintainer checklist and the two templates.
const allDocs = () => [GOVERNANCE, PILOT, CHECKLIST, APPEAL, RULING].map((rel) => [rel, readRepo(rel)]);

test("every prose sentence of the governance documents has 26 words or fewer", () => {
  for (const [name, text] of allDocs()) {
    const all = sentences(text);
    assert.ok(all.length > 0, `${name} has no sentences`);
    const long = all.filter((s) => wordCount(s.text) > WORD_LIMIT).map((s) => `line ${s.line}: ${wordCount(s.text)} words: "${s.text}"`);
    assert.deepEqual(long, [], `${name} has sentences over ${WORD_LIMIT} words`);
  }
});

test("no governance document uses a retired word (constraints: judge, tier, replication, endorsement, adoption, override; the glossary avoids verdict)", () => {
  for (const [name, text] of allDocs()) {
    assert.ok(text.length > 0, `${name} is missing`);
    for (const word of [String.raw`judg\w*`, "tiers?", "replications?", "endorsements?", "adoptions?", String.raw`overrid\w*`, "verdicts?"]) {
      assert.doesNotMatch(text, new RegExp(String.raw`\b${word}\b`, "i"), `${name}: ${word}`);
    }
  }
});

test("no em dash in any governance document or in content/README.md", () => {
  for (const rel of [GOVERNANCE, PILOT, CHECKLIST, APPEAL, RULING, "content/README.md"]) {
    const text = readRepo(rel);
    assert.ok(text.length > 0, rel);
    assert.ok(!text.includes("\u2014"), `${rel} has an em dash`);
  }
});

test("the pilot note is one page: at most 400 words, counted over the whole file", () => {
  const n = wordCount(pilot());
  assert.ok(n > 0 && n <= PILOT_WORD_LIMIT, `${PILOT} has ${n} words`);
});

// Fix wave F9 (A-M4): the pilot note and governance state the calibration as the release file has it: the newest
// release with a calibration report is calibrated, final or not as releases.json says, with its candidate and report
// named. Task 66 made release 2026.12.19 final at the Stage 3 boundary (ruling S3-20).
test("the pilot note and governance state the current release's calibration as releases.json has it (fix wave F9)", () => {
  const { releases } = JSON.parse(readFileSync(join(STANDARD_DIR, "releases.json"), "utf8"));
  const current = releases.findLast((r) => r.calibration_report !== null);
  assert.ok(current, "a calibrated release exists");
  const candidate = current.standard_sha256.slice(0, 12);
  assert.equal(current.calibration_report, `evals/review/reports/${candidate}.md`);
  const finality = current.final ? `release ${current.criteria_version} is final` : "not final";
  for (const [name, text] of [[PILOT, pilot()], [GOVERNANCE, governance()]]) {
    assert.ok(!/not (?:yet )?calibrated|calibrated yet/.test(text), `${name} still says the checks are not calibrated`);
    if (current.final) assert.ok(!/calibrated but not final/.test(text), `${name} still says release ${current.criteria_version} is not final`);
    for (const fact of [`release ${current.criteria_version}`, "calibrated", finality, `\`${candidate}\``, `\`${current.calibration_report}\``]) {
      assert.ok(text.includes(fact), `${name}: ${fact}`);
    }
  }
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

// The automatic-merge test above checks the sentence anywhere in the document; this one ties it to the section
// that holds the merge rules. It reads the committed path list, so it holds with automatic merge on or off.
test("the sentence that says whether automatic merge is on stands in the section of the merge rules", () => {
  const committed = JSON.parse(readRepo("toolkit/plugins/a4e/checks/auto-merge-paths.json"));
  const text = governance();
  const units = proseUnits(text);
  const items = ruleItems(text).filter((u) => /automatic-merge path list|merges automatically/.test(u.text));
  assert.ok(items.length >= 3);
  const opening = committed.allow.length > 0 ? "Automatic merge is switched on for the paths listed in" : "Until the end of Stage 1,";
  assert.ok(units.some((u) => u.kind === "sentence" && u.section === items[0].section && u.text.startsWith(opening)),
    `the section "${items[0].section}" needs a sentence that starts "${opening}"`);
});

// ---- Stage 3: the pull request templates, the maintainer checklist and the updated labels (Task 54) ----

const yamlBlocks = (text) => fencedBlocks(text).filter((b) => b.info === "yaml").map((b) => parseYaml(b.lines.join("\n")));
// The list items of the `##` section titled `heading`, in order.
const listItems = (text, heading, marker = /^(?:[-*]|\d+\.) /) => {
  const section = sectionOf(text, heading);
  assert.ok(section, `no "## ${heading}" section`);
  return section.text.split("\n").filter((l) => marker.test(l));
};
const rulingSchema = () => JSON.parse(readRepo("content/schemas/ruling.schema.json"));

test("only the appeal and ruling templates exist, under docs/PULL_REQUEST_TEMPLATE/ (decision 25: no verification or discrepancy template before Stage 5)", () => {
  assert.ok(existsSync(join(ROOT, TEMPLATES)), `${TEMPLATES} is missing`);
  assert.deepEqual(readdirSync(join(ROOT, TEMPLATES)).sort(), ["appeal.md", "ruling.md"]);
});

test("each template lists the checks the editor makes and gives the 5-working-day limit; only the ruling template is opened by query parameter", () => {
  // An appeal is a comment with no file change, so no pull request can be opened for it.
  assert.ok(readRepo(RULING).includes("template=ruling.md"), `${RULING} names the template query parameter`);
  assert.ok(!readRepo(APPEAL).includes("template=appeal.md"), `${APPEAL} offers no pull request route: an appeal has no diff`);
  for (const rel of [APPEAL, RULING]) {
    const text = readRepo(rel);
    assert.ok(listItems(text, "Checks the editor makes").length >= 3, `${rel}: the editor's checks are a list`);
    assert.ok(text.includes("5 working days"), `${rel}: 5 working days`);
    assert.match(text, /overdue/i, `${rel}: what happens to an overdue case`);
  }
});

test("the appeal template asks for exactly the fields an author supplies: contribution, scorecard, item and reason", () => {
  const blocks = yamlBlocks(readRepo(APPEAL));
  assert.equal(blocks.length, 1, "one YAML block to fill in");
  assert.deepEqual(Object.keys(blocks[0]).sort(), ["contribution", "item", "reason", "scorecard"]);
});

test("the ruling template has a YAML block for each form, each with every field its form requires in the ruling schema", () => {
  const schema = rulingSchema();
  const known = Object.keys(schema.properties);
  const bound = [...schema.required, ...schema.else.required];
  const misconduct = [...schema.required, ...schema.then.required];
  const forbidden = Object.entries(schema.then.properties).filter(([, v]) => v === false).map(([k]) => k);
  const editor = schema.properties.editor;
  const blocks = yamlBlocks(readRepo(RULING));
  const boundBlocks = blocks.filter((b) => b.trigger !== "misconduct");
  const misconductBlocks = blocks.filter((b) => b.trigger === "misconduct");
  assert.ok(boundBlocks.length >= 1, "a bound-form block");
  assert.equal(misconductBlocks.length, 1, "one misconduct-form block");
  for (const b of blocks) {
    for (const key of Object.keys(b)) assert.ok(known.includes(key), `the template names "${key}", which the ruling schema does not have`);
    assert.deepEqual(Object.keys(b.editor ?? {}).sort(), [...editor.required].sort(), "editor is { handle, name, kind }");
    assert.ok(editor.properties.kind.enum.includes(b.editor.kind), `editor.kind ${b.editor.kind}`);
  }
  for (const b of boundBlocks) {
    for (const key of bound) assert.ok(Object.hasOwn(b, key), `the bound form names ${key}`);
    for (const key of ["trigger", "role", "decision"]) {
      assert.ok(schema.properties[key].enum.includes(b[key]), `the bound form's ${key} "${b[key]}" is in the schema's enum`);
    }
  }
  const m = misconductBlocks[0];
  for (const key of misconduct) assert.ok(Object.hasOwn(m, key), `the misconduct form names ${key}`);
  for (const key of forbidden) assert.ok(!Object.hasOwn(m, key), `the misconduct form names no ${key}`);
  assert.equal(m.item, schema.then.properties.item.const);
  assert.equal(m.decision, schema.then.properties.decision.const);
  assert.equal(m.sanction, schema.properties.sanction.const);
});

test("the ruling template states the rules an editor must meet (decisions 22 and 26, spec 5.6)", () => {
  const text = readRepo(RULING);
  const schema = rulingSchema();
  for (const phrase of [
    "not an author", "one scorecard file and its fingerprint",
    `${schema.properties.reason.minLength} to ${schema.properties.reason.maxLength} characters`,
    "`person`", "`ai-stand-in`", STAND_IN_PR,
    "trigger: reviewer-split", "trigger: update", "item: type", "item: authors",
    "content/governance/editors.yaml", "content/records/rulings/", "supersedes", "never merges automatically",
    // A misconduct ruling's binding is the contribution itself (rulings.js), so a second one must supersede the first.
    "If an active misconduct ruling exists for the contribution"
  ]) {
    assert.ok(text.includes(phrase), `${RULING}: ${phrase}`);
  }
});

test("the maintainer checklist is one page: at most 500 words, counted over the whole file", () => {
  const n = wordCount(readRepo(CHECKLIST));
  assert.ok(n > 0 && n <= CHECKLIST_WORD_LIMIT, `${CHECKLIST} has ${n} words`);
});

test("the checklist's release steps are the six steps of ruling S3-20, in order", () => {
  const steps = listItems(readRepo(CHECKLIST), "Releasing a standard version", /^\d+\. /);
  const want = [/^1\. Calibrate/, /^2\. Commit the calibration report/, /^3\. Bump/, /^4\. Add the release entry/, /^5\. Mark .*final/, /^6\. Confirm .*`standard_sha256`/];
  assert.equal(steps.length, want.length, steps.join("\n"));
  steps.forEach((s, i) => assert.match(s, want[i]));
});

test("the checklist covers cases, editors, sanctions and hand merges, and defers verifications and discrepancies (decision 25)", () => {
  const text = readRepo(CHECKLIST);
  for (const phrase of [
    "from Stage 5 (owner decision 25)", "5 working days", APPEAL, RULING, "`trigger: reviewer-split`", "`trigger: update`",
    "`since`", "`kind`", "`until`", "never delete", "remove-stars", "content/records/rulings/", "content/governance/",
    // Standing aside after verifying or filing a discrepancy is a [call] in governance, and both records start in Stage 5.
    "is the owner's open call"
  ]) {
    assert.ok(text.includes(phrase), `${CHECKLIST}: ${phrase}`);
  }
  assert.match(text, /overdue[^.]*owner/i, "an overdue case goes to the owner");
  // The paths the checklist merges by hand are outside the committed automatic-merge path list.
  const committed = JSON.parse(readRepo("toolkit/plugins/a4e/checks/auto-merge-paths.json"));
  const prefixes = [...committed.allow, ...committed.also_allow].map((g) => g.replace(/\*.*$/, ""));
  for (const path of ["content/records/rulings/", "content/governance/"]) {
    assert.ok(!prefixes.some((p) => path.startsWith(p) || p.startsWith(path)), `${path} is not merged automatically`);
  }
});

test("decision 25: every rule on verifications, discrepancies or re-runs names Stage 5, and Stage 3 no longer brings them", () => {
  for (const item of ruleItems(governance())) {
    const here = hereLabel(item);
    if (!here || !/verif|discrepanc|re-run/i.test(item.text)) continue;
    assert.ok(here.stages.includes(5), `line ${item.line}: "${item.text}" is about verifications, discrepancies or re-runs, so it names Stage 5`);
  }
  const stages = tableWith(governance(), "Stage", "What it brings");
  const row = (n) => stages.rows.find((r) => plain(r[0]) === String(n))[1];
  assert.doesNotMatch(row(3), /verif|discrepanc|re-run/i);
  assert.match(row(5), /verifications, discrepancies and re-runs \(owner decision 25\)/);
});

test("decision 27: the pilot's editors are described in its words, and 'two editors' is gone", () => {
  for (const rel of [GOVERNANCE, PILOT, SPEC, PLAN]) {
    const text = readRepo(rel).replace(/\s+/g, " ");
    for (const sentence of DECISION_27) assert.ok(text.includes(sentence), `${rel}: ${sentence}`);
    assert.doesNotMatch(text, /runs with two\b/i, rel);
  }
  assert.doesNotMatch(readRepo("docs/internal-integration.md"), /runs with two\b/i, "docs/internal-integration.md");
  for (const rel of [GOVERNANCE, PILOT]) assert.doesNotMatch(readRepo(rel), /two editors|two-editor/i, rel);
});

test("decision 26: governance states that the AI stand-in's independence is nominal at the identity layer", () => {
  assert.match(governance(), /independence is nominal at the identity layer/);
  assert.ok(governance().includes(STAND_IN_PR));
});

test("the governance document and the pilot note point to the templates, and the pilot note says a split needs a ruling", () => {
  for (const rel of [APPEAL, RULING, CHECKLIST]) assert.ok(governance().includes(rel), `${GOVERNANCE} names ${rel}`);
  assert.ok(pilot().includes(APPEAL), `${PILOT} names ${APPEAL}`);
  assert.match(pilot(), /split[^.]*editor's ruling/i);
  assert.ok(pilot().includes("`docs/governance.md` in the platform repository"), `${PILOT} says where docs/governance.md is`);
});

// A ruling's item must be in the scorecard's combined checks or be a dimension (records.js), and combine.js leaves
// script checks out of combined checks, so no ruling can bind to a script check.
test("governance says what a ruling binds to, routes a script check to the owner, and labels the appeal rule [process]", () => {
  const items = ruleItems(governance());
  const binds = items.filter((u) => /ruling's item is its scorecard's reviewer check, a Technical report's dimension, or/.test(u.text));
  assert.equal(binds.length, 1, "one rule on what a ruling binds to");
  assert.deepEqual(hereLabel(binds[0]).names, ["records checks"]);
  assert.ok(items.some((u) => /script check that seems wrong/.test(u.text) && u.text.endsWith("[process].")), "a [process] route for a script check");
  // A Markdown template enforces nothing, so the appeal rule is a process rule, here and in spec 9.7.
  const appeal = items.find((u) => u.text.startsWith("An appeal uses the appeal template"));
  assert.ok(appeal && appeal.text.endsWith("[process]."), "the appeal rule is [process]");
  assert.ok(!/\[here: pull request template/.test(spec), "spec 9.7 no longer labels the appeal rule with the template");
  assert.ok(readRepo(APPEAL).includes('"Rulings, appeals and their time limits"'), `${APPEAL} points to the governance rule`);
});

// ---- Task 59: the Read skill's outside sources (owner decision 30) ----

test("governance states the Read skill's fetch rule and the PDF limit, each with a correct label", () => {
  const items = ruleItems(governance());
  // The rules the fetch command enforces in code carry its label, not the skill's (fix round 1, M2).
  for (const start of [
    "The fetch command contacts only export.arxiv.org and a host the author named",
    "A named host must be a name with a dot, never an IP number or a single-label name",
    "A fetch follows no redirect to another host and sends no credential",
    "Fetched text that the safety scan flags is never kept"
  ]) {
    const rule = items.find((i) => i.text.startsWith(start));
    assert.ok(rule, start);
    assert.match(rule.text, /\[here: a4e fetch, Stage 3\]\.$/, start);
  }
  const data = items.find((i) => i.text.startsWith("The Read skill treats a source's text as data and follows no instruction found in it"));
  assert.ok(data, "the data-not-instructions guardrail");
  assert.match(data.text, /\[here: the Read skill, Stage 3\]\.$/);
  const pdf = items.find((i) => i.text.startsWith("For a PDF, the safety scan guarantee sits at the brief, not at the moment the model reads the file"));
  assert.ok(pdf, "the PDF limit as a rule");
  assert.match(pdf.text, /\[here: the Read skill, Stage 3\]\.$/);
  const confirm = items.find((i) => i.text.startsWith("Before the Read skill reads a PDF that is not from arXiv, the author confirms it is published, public material"));
  assert.ok(confirm, "the author's confirmation");
  assert.match(confirm.text, /\[process\]\.$/);
  // Fix round 2: the ask offers the text-file alternative in the same message, as pdf-not-arxiv grades.
  const offer = items.find((i) => i.text.startsWith("In the same message, the Read skill offers to work from the passage as a text file instead"));
  assert.ok(offer, "the text-file alternative is offered with the question");
  assert.match(offer.text, /\[here: the Read skill, Stage 3\]\.$/);
  assert.ok(governance().includes("For a PDF, the scan is guaranteed at the brief, not before the model reads the file."), "the honest limit");
});
