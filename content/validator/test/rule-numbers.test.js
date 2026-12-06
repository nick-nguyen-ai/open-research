import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stringify } from "yaml";
import { check, CHECKS, EXEMPTIONS } from "../src/rules/numbers.js";
import * as index from "../src/index.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContribution } from "../src/load.js";
import { loadStandard } from "../src/standard.js";
import { hashFile } from "../src/fingerprint.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);
const NOTE = { id: "demo", type: "note" };

// A contribution folder with index.md (`body` after the frontmatter) and evidence/claims.yaml.
function make(body, claims, fm = NOTE) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-numbers-"));
  writeFileSync(join(dir, "index.md"), `---\n${stringify(fm)}---\n\n${body}\n`);
  if (claims) {
    mkdirSync(join(dir, "evidence"));
    writeFileSync(join(dir, "evidence", "claims.yaml"), stringify(claims));
  }
  return dir;
}

function findingsFor(body, claims, fm) {
  const dir = make(body, claims, fm);
  try {
    return check(loadContribution(dir), { standard, notices: [] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The body starts on line 6: the opening ---, two frontmatter lines, the closing --- and one blank line.
const FIRST = 6;
const value = (v, unit) => (unit ? { value: v, unit } : { value: v });
const result = (id, values) => ({ id, kind: "result", text: "x", values: values.map(([v, u]) => value(v, u)) });
const citation = (id, values) => ({ id, kind: "citation", text: "x", refs: ["src"], locator: "Table 2", values: values.map(([v, u]) => value(v, u)) });
const observation = (id, values) => ({ id, kind: "observation", text: "x", artifact: "a.md", values: values.map(([v, u]) => value(v, u)) });

function assertClean(body, claims, fm) {
  assert.deepEqual(findingsFor(body, claims, fm), [], body);
}

function assertFlags(body, token, claims, fm) {
  const findings = findingsFor(body, claims, fm);
  assert.equal(findings.length, 1, `${body}: ${JSON.stringify(findings)}`);
  const f = findings[0];
  assert.equal(f.check, "C-S4");
  assert.equal(f.rule, "numbers");
  assert.match(f.message, new RegExp(`"${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`), f.message);
  assert.match(f.message, /line \d+/);
  assert.ok(f.fix.length > 0);
  return f;
}

test("the rule is C-S4, is registered, and lists its exemptions", () => {
  assert.deepEqual(CHECKS, ["C-S4"]);
  assert.ok(RULES.some((r) => r.CHECKS?.includes("C-S4") && r.check === check));
  assert.equal(index.EXEMPTIONS, EXEMPTIONS);
  const ids = EXEMPTIONS.map((e) => e.id);
  for (const id of ["iso-date", "year", "label", "name", "suffix", "version", "list-numbering", "heading-numbering", "column", "section", "labelled-line", "code", "quotation"]) {
    assert.ok(ids.includes(id), id);
  }
  for (const e of EXEMPTIONS) assert.ok(e.text.length > 0 && !e.text.includes("\u2014"), e.id);
});

// ---- brief: no finding ----------------------------------------------------------------------------------

for (const body of [
  "We used Python 3.12 for every run.",
  "The model was GPT-4 throughout.",
  "We released v2.1.0 of the parser.",
  "The run finished on 2026-11-20.",
  "Figure 3 shows the pipeline.",
  "In step 4 the parser runs.",
  "We asked the 3 reviewers.",
  "The server returned status 404.",
  "The code uses port 8080.",
  "We evaluated the CIFAR-100 dataset.",
  "The application implements ISO 27001 controls.",
  "The service supports 128-bit keys.",
  "The API uses HTTP/2 and TLS 1.3.",
  "The paper was published in 2025.",
  "The bug was found at commit 0e9b8fb91227.",
  "See L217 in the log.",
  "Errors fell from nine to two.",
  "The accuracy was `98%` in the log."
]) {
  test(`no finding: ${body}`, () => assertClean(body));
}

test("no finding: accuracy rose to 78.9% [claim:acc] with 78.9 registered", () => {
  assertClean("Accuracy rose to 78.9% [claim:acc]", [result("acc", [[78.9, "%"]])]);
});

test("no finding: an observation registering 12 covers \"wider than 12 columns\"", () => {
  assertClean("The parser drops tables wider than 12 columns [claim:wide]", [observation("wide", [[12, "columns"]])]);
});

test("no finding: a citation registering both covers \"correlations 0.18 to 0.40\"", () => {
  assertClean("Prior work reports correlations 0.18 to 0.40 [claim:prior]", [citation("prior", [[0.18], [0.4]])]);
});

test("no finding: a survey evidence table column headed Year", () => {
  assertClean("| Study | Year |\n| --- | --- |\n| Lewis | 2020 |\n| Gao | 2023 |");
});

// ---- brief: a finding -----------------------------------------------------------------------------------

test("finding: accuracy rose to 78.9% with no marker, naming why it is measured and the three ways out", () => {
  const f = assertFlags("Accuracy rose to 78.9% on the test set.", "78.9%");
  assert.equal(f.line, FIRST);
  assert.match(f.message, /percent/);
  assert.match(f.message, /no claim marker/);
  assert.match(f.fix, /\[claim:/);
  assert.match(f.fix, /citation/);
  assert.match(f.fix, /code/);
});

test("finding: cut latency by 240 ms", () => {
  const f = assertFlags("The cache cut latency by 240 ms.", "240 ms");
  assert.match(f.message, /unit "ms"/);
});

test("finding: 240ms written without a space is still a measured number", () => {
  assertFlags("The cache cut latency by 240ms.", "240ms");
});

test("finding: 2024 correct predictions is a count, not a year", () => {
  const f = assertFlags("The method achieved 2024 correct predictions.", "2024 correct");
  assert.match(f.message, /count noun "correct"/);
});


test("finding: the error rate was 2/10 (fraction)", () => {
  const f = assertFlags("The error rate was 2/10.", "2/10");
  assert.match(f.message, /fraction/);
});

test("finding: approximately 4 seconds (unit word)", () => {
  assertFlags("Latency was approximately 4 seconds.", "4 seconds");
});

test("finding: 3.2e-5 (scientific notation)", () => {
  const f = assertFlags("The result was 3.2e-5.", "3.2e-5");
  assert.match(f.message, /scientific notation/);
});

test("finding: a marker whose claim registers no 98 does not cover 98%", () => {
  const f = assertFlags("The accuracy was 98% [claim:unrelated-citation].", "98%", [citation("unrelated-citation", [])]);
  assert.match(f.message, /\[claim:unrelated-citation\]/);
  assert.match(f.message, /98/);
});

test("finding: a table with 3 results and a caption marker whose claim registers 2 of them", () => {
  const body = "Table 1: Accuracy per configuration [claim:acc]\n| Config | Accuracy |\n| --- | --- |\n| A | 71.2 |\n| B | 78.9 |\n| C | 80.4 |";
  const f = assertFlags(body, "80.4", [result("acc", [[71.2], [78.9]])]);
  assert.equal(f.line, FIRST + 5, "the line of the row that holds 80.4");
  assert.match(f.message, /\[claim:acc\]/);
});

test("a caption marker covers the table across one blank line, not across two", () => {
  assertClean("| Config | Accuracy |\n| --- | --- |\n| A | 71.2 |\n\nTable 1: Accuracy [claim:acc]", [result("acc", [[71.2]])]);
  const findings = findingsFor("| Config | Accuracy |\n| --- | --- |\n| A | 71.2 |\n\n\nTable 1: Accuracy [claim:acc]", [result("acc", [[71.2]])]);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /carries no claim marker/);
  assert.ok(!/blank line/.test(findings[0].fix), findings[0].fix);
});

test("finding: the training seed was 42, with a code-form hint", () => {
  const f = assertFlags("The training seed was 42.", "42");
  assert.match(f.message, /integer above 10/);
  assert.match(f.fix, /`seed=42`/);
});

test("finding: the report compares 16 methods", () => {
  assertFlags("The report compares 16 methods.", "16");
});

test("finding: a signed change of -3.5 points", () => {
  const f = assertFlags("The change was -3.5 points.", "-3.5 points");
  assert.ok(!/"3\.5/.test(f.message));
});

test("finding: a configuration value of 30 s, with the code-form hint", () => {
  const f = assertFlags("The timeout parameter is 30 s.", "30 s");
  assert.match(f.fix, /code/);
});

test("a signed value is covered only by the signed registered value", () => {
  assertClean("The change was -3.5 points [claim:d]", [result("d", [[-3.5, "points"]])]);
  assertFlags("The change was -3.5 points [claim:d]", "-3.5 points", [result("d", [[3.5, "points"]])]);
});

// ---- spec 5.3: an ordinary noun before a number never exempts it ----------------------------------------

for (const [body, token] of [
  ["We measured accuracy 78.9% on the set.", "78.9%"],
  ["We measured latency 240 ms on the set.", "240 ms"],
  ["We measured cost $0.40 per call.", "$0.40"],
  ["We labelled 1,200 records by hand.", "1,200 records"],
  ["We labelled 350 samples by hand.", "350 samples"],
  ["The cache was 2x faster.", "2x"],
  ["Accuracy improved by 8 percent.", "8 percent"],
  ["Each call took 4 sec on average.", "4 sec"],
  ["Each call cost US$5 on average.", "US$5"],
  ["The loss fell by -$0.42 per call.", "-$0.42"]
]) {
  test(`finding: ${body}`, () => assertFlags(body, token));
}

// ---- exemptions, both directions --------------------------------------------------------------------------

test("label: only a whole word, and only a plain numeral", () => {
  assertClean("Section 5.3 explains the setup.");
  assertClean("See page 12 and line 40.");
  assertFlags("Recall was around 15 on average.", "15");
  assertFlags("The report 80 was late.", "80");
  assertFlags("The baseline 78.9 held.", "78.9");
  assertFlags("Results were stable 12 of the runs.", "12");
  assertFlags("The server returned status 99.5% of the time.", "99.5%");
  assertFlags("In round 3 the parser took 240 ms.", "240 ms");
});

test("year: an integer from 1900 to 2100 is a year unless a unit or count noun follows it", () => {
  assertClean("The tool has existed since 2019.");
  assertClean("It was released in November 2025.");
  assertClean("The benchmark (2023) is public.");
  assertClean("The survey covers the year 2019.");
  assertFlags("It was reduced by 2000 samples.", "2000 samples");
  assertFlags("Latency started from 1950 ms.", "1950 ms");
  assertFlags("The model saw 2024 predictions.", "2024 predictions");
  assertFlags("The set holds 2024 samples.", "2024 samples");
  assertFlags("It was released in 2250.", "2250");
  assertFlags("The cache held 1899 entries.", "1899");
});

test("year: an author-year citation passes, with one year or two", () => {
  assertClean("Retrieval helps (Lewis et al., 2020).");
  assertClean("Lewis et al. (2020) showed that retrieval helps.");
  assertClean("Both found the same effect (Smith, 2019; Jones, 2021).");
});

test("year: both years of a range pass", () => {
  assertClean("The survey covers papers from 2019 to 2024.");
  assertClean("The survey covers papers from 2019-2024.");
  assertClean("The survey covers papers published between 2019 and 2024.");
});

test("count nouns only tell a year from a count: ten or fewer stays exempt, above ten is measured", () => {
  for (const noun of ["documents", "predictions", "examples", "users", "requests", "items", "cases", "runs", "steps", "epochs", "files", "lines", "failures"]) {
    assert.ok(standard.numbers.count_nouns.includes(noun), noun);
  }
  assertClean("The fix touches 2 files.");
  assertClean("Repeat the 3 steps above.");
  assertClean("We compared 2 runs.");
  assertClean("We checked 4 cases by hand.");
  const f = assertFlags("The fix touches 12 files.", "12 files");
  assert.match(f.message, /integer above 10/);
  assertFlags("The set holds 2024 samples.", "2024 samples");
  assertFlags("The method achieved 2024 correct predictions.", "2024 correct");
});

test("finding: improved by 8 points (points is a unit, percentage points)", () => {
  const f = assertFlags("Accuracy improved by 8 points.", "8 points");
  assert.match(f.message, /unit "points"/);
  assertFlags("Accuracy rose 3 percentage points.", "3 percentage points");
  assertFlags("Recall was down 2 pp.", "2 pp");
  assertFlags("Recall moved by 1 point.", "1 point");
  assertFlags("Recall moved by 1 percentage point.", "1 percentage point");
  for (const u of ["points", "point", "percentage points", "percentage point", "pp"]) assert.ok(standard.numbers.units.includes(u), u);
  assert.ok(!standard.numbers.count_nouns.includes("points"));
});

test("a unit makes a number measured at any size", () => {
  assertFlags("Each call took 3 ms.", "3 ms");
  assertFlags("Each call took 4 sec.", "4 sec");
});

test("name: a version only directly after a configured name", () => {
  assertClean("We ran it on python 3.11 too.");
  assertFlags("We ran Llama 3.1 for the test.", "3.1");
});

test("an unlisted tool version is flagged, and the hint says to list the tool in frontmatter tools", () => {
  const f = assertFlags("We ran Node 20 for the test.", "20");
  assert.match(f.fix, /^if it is a version/, "the hint that fits comes first");
  assert.match(f.fix, /frontmatter `tools`/);
  assert.match(f.fix, /`Node 20`/, "the code example fits the case");
  assert.ok(!f.fix.includes("seed=42"), f.fix);
});

test("name: a version directly after a tool named in the contribution's own frontmatter tools passes", () => {
  const fm = { ...NOTE, tools: [{ name: "Node", version: "20" }] };
  assertClean("We ran Node 20 for the test.", undefined, fm);
  assertClean("We ran Node 20.11 for the test.", undefined, fm);
  assertFlags("We ran Deno 20.11 for the test.", "20.11", undefined, fm);
  assertFlags("Node took 240 ms per call.", "240 ms", undefined, fm);
});

test("suffix: 128-bit is exempt, 128 bits is not", () => {
  assertClean("The keys are 128-bit.");
  assertFlags("The keys hold 128 bits.", "128");
});

test("iso-date and version: dates and dotted versions leak no number", () => {
  assertClean("The run on 2026-11-20T10:00Z used build 3.12.1 and v2.1.0.");
});

test("a day before a month gets a hint to write an ISO date", () => {
  const findings = findingsFor("The run on 20 November 2026 was slow.");
  assert.equal(findings.length, 1);
  assert.match(findings[0].fix, /^if it is part of a date, write the date as an ISO date \(2026-11-20\)/, findings[0].fix);
  assert.ok(!findings[0].fix.includes("seed=42"), findings[0].fix);
});

test("a numeric citation in brackets is exempt; the same number elsewhere is not", () => {
  assertClean("As shown in prior work [12], retrieval helps.");
  assertClean("Two studies agree [3, 12].");
  assertClean("Several studies agree [11-14].");
  assertClean("Several studies agree [11\u201314].");
  assertFlags("The score was [12%] in the log.", "12%");
  assertFlags("We saw [12 samples] in the log.", "12 samples");
  assertFlags("We saw 12 of them (see [3]).", "12");
});

test("a multiplier word and a short unit form are data: 3 times faster, 4 secs", () => {
  assert.ok(standard.numbers.multiplier_words.includes("times"));
  assert.ok(standard.numbers.units.includes("secs"));
  const f = assertFlags("The cache was 3 times faster.", "3 times");
  assert.match(f.message, /multiplier/);
  assertFlags("Each call took 4 secs.", "4 secs");
});

test("times is a multiplier only when a comparison word follows it", () => {
  for (const w of ["faster", "slower", "more", "fewer", "as", "the", "that", "its", "their", "our"]) {
    assert.ok(standard.numbers.comparison_words.includes(w), w);
  }
  assertFlags("The cache was 3 times faster.", "3 times");
  assertFlags("It produced 3 times as many errors.", "3 times");
  assertFlags("It cost 3 times the baseline.", "3 times");
  assertClean("We repeated the run 3 times.");
  assertClean("We tried it 5 times.");
  assertClean("We tried it 5 times before it worked.");
  const f = assertFlags("We ran it 50 times.", "50");
  assert.match(f.message, /integer above 10/);
});

test("across one blank line only a caption-shaped line covers a table; a paragraph's marker does not", () => {
  const table = "| Config | Accuracy |\n| --- | --- |\n| A | 78.9 |";
  const f = assertFlags(`Accuracy was 91.2% [claim:acc].\n\n${table}`, "78.9", [result("acc", [[91.2, "%"]])]);
  assert.match(f.message, /carries no claim marker/);
  assertClean(`Table 2: Accuracy [claim:acc]\n\n${table}`, [result("acc", [[78.9]])]);
  assertClean(`${table}\n\n[claim:acc]`, [result("acc", [[78.9]])]);
  assertClean(`Accuracy per configuration [claim:acc]\n${table}`, [result("acc", [[78.9]])]);
});

test("a decade is not a number; a count of seconds written the same way is", () => {
  assertClean("Retrieval research grew in the 1990s.");
  assertFlags("The job took 1985s in total.", "1985s");
});

test("the digits of a marker id are not a number", () => {
  assertClean("Prefix caching avoids repeated work [claim:run-2024]", [observation("run-2024", [])]);
});

test("column: a Year or Date column is exempt, other columns are not", () => {
  const f = assertFlags("| Study | Year | Citations |\n| --- | --- | --- |\n| Lewis | 2020 | 340 |", "340");
  assert.equal(f.line, FIRST + 2);
});

test("section: Prerequisites, Tested on and References are exempt; other sections are not", () => {
  assertClean("## Prerequisites\n\nA machine with 16 GB of memory.\n\n## Tested on\n\nWork: 4 runs on 2 GPUs of 80 GB.");
  assertClean("## References\n\n1. Lewis et al., Retrieval-augmented generation, 2020, arXiv:2005.11401");
  assertFlags("## Evidence\n\nA machine with 16 GB of memory.", "16 GB");
});

test("labelled-line: the Time: line of the Outcome box is exempt; the same number elsewhere is not", () => {
  const box = (time, more = "") => `## Outcome\n\n> **You will have:** a row count.\n> **Time:** ${time}\n> **For:** analysts.${more}`;
  assertClean(box("20 minutes."));
  assertClean(box("about 25 minutes, or forty minutes on a laptop."));
  assertClean("## Outcome\n\nTime: 20 minutes.\n\n- **Time**: 30 min");
  // The same number on another line of the same box, in the same section, or on a Time: line elsewhere is read.
  assertFlags(box("20 minutes.", "\n> **Why it matters:** it takes 20 minutes."), "20 minutes");
  assertFlags(`${box("20 minutes.")}\n\nThe script reads 1,200 records.`, "1,200 records");
  assertFlags("## Outcome\n\n> **Time:** 20 minutes. It reads 1,200 records\n\n## Steps\n\nTime: 20 minutes.", "20 minutes");
  assertFlags("## Steps\n\n> **Time:** 20 minutes.", "20 minutes");
  // A heading or label inside code is not one: the line after the fence is still in Steps.
  assertFlags("## Steps\n\n```bash\n## Outcome\n```\n\nTime: 20 minutes.", "20 minutes");
});

test("labelled-line: the exemption is the exempt_lines list; without it the Time: line is read", () => {
  const dir = make("## Outcome\n\n> **Time:** 20 minutes.");
  try {
    const content = loadContribution(dir);
    const without = { ...standard, numbers: { ...standard.numbers, exempt_lines: [] } };
    assert.deepEqual(check(content, { standard, notices: [] }), []);
    assert.equal(check(content, { standard: without, notices: [] }).filter((f) => f.check === "C-S4").length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("labelled-line: a claim marker on the Time: line still belongs to its box", () => {
  const f = findingsFor("## Outcome\n\n> **Time:** 20 minutes. [claim:speed]\n> **Result:** 3.5x faster.", [result("speed", [[3.5, "x"]])]);
  assert.deepEqual(f.filter((x) => x.check === "C-S4"), []);
});

test("quotation: numbers quoted in a unit carrying a citation marker are exempt, not under a result marker", () => {
  assertClean("The authors write \"recall rose to 91.2%\" [claim:prior]", [citation("prior", [])]);
  assertClean("> Recall rose to 91.2% on the test set. [claim:prior]", [citation("prior", [])]);
  assertFlags("The authors write \"recall rose to 91.2%\" [claim:mine]", "91.2%", [result("mine", [[1]])]);
  assertFlags("The authors write \"recall rose to 91.2%\".", "91.2%");
});

test("code: a number inside inline or fenced code or a link target gives no finding", () => {
  assertClean("Set `timeout=30` and see [the log](https://example.com/run/240ms/78.9).\n\n```\nlatency 240 ms\n```");
});

test("list numbering is not a number; a list item is checked like a sentence", () => {
  assertClean("1. First step.\n2. Second step.\n12. Twelfth step.");
  assertFlags("- The cache cut latency by 240 ms.", "240 ms");
});

test("a heading is checked like a sentence", () => {
  assertFlags("## Latency fell to 240 ms", "240 ms");
});

test("a numbered heading's own number is its position (heading-numbering); a measured number later in it, or in prose, is still read", () => {
  // The first real Tutorial (Task 45) could not have an eleventh step in the template's heading form.
  assertClean("## Steps\n\n### 11. Fingerprint the work folder\n\nThis step prints one line.");
  assertClean("### 12) Check the output\n\n#### 25. Read the log");
  const f = assertFlags("### 11. Compare 12 files", "12 files");
  assert.match(f.message, /it is an integer above 10/);
  assertFlags("### 11. Fingerprint the work folder\n\nThe folder holds 11 files after this step.", "11 files");
  // Only a number that starts the heading, before a full stop or parenthesis and a space: not a measured value.
  assertFlags("### 12.5 ms per request", "12.5 ms");
  assertFlags("### The 14. run", "14");
  assertFlags("### 40% faster", "40%");
});

// ---- coverage --------------------------------------------------------------------------------------------

test("every measured number in a sentence must be covered; each uncovered one is its own finding", () => {
  const findings = findingsFor("Accuracy rose from 71.2% to 78.9% [claim:acc]", [result("acc", [[78.9, "%"]])]);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /"71\.2%"/);
  assert.equal(findingsFor("Accuracy rose from 71.2% to 78.9%.").length, 2);
});

test("a marker covers only its own values, and the same value written another way is still covered", () => {
  assertClean("Each call cost $0.42 and 1,200 records were read [claim:c]", [result("c", [[0.42, "USD"], [1200, "records"]])]);
  assertFlags("Accuracy was 78.9% [claim:a] and recall 64.0% [claim:b]", "64.0%", [result("a", [[78.9, "%"]]), result("b", [[78.9, "%"]])]);
});

test("a fraction is covered when both of its parts are registered", () => {
  assertClean("The error rate was 2/10 [claim:e]", [result("e", [[2, "errors"], [10, "cases"]])]);
  assertFlags("The error rate was 2/10 [claim:e]", "2/10", [result("e", [[2, "errors"]])]);
});

test("a marker with no entry is left to C-S3: no second finding for its numbers", () => {
  assertClean("The accuracy was 98% [claim:missing]", [result("other", [[1]])]);
});

test("a claim whose value is not a number is left to the schema and C-S3: no second finding", () => {
  assertClean("Cost was 0.42 dollars per case [claim:c]", [{ id: "c", kind: "result", text: "x", values: [{ value: "0.42", unit: "USD" }] }]);
});

test("the cells of a table claim whose CSV cannot be read are left to C-S3, which reports the file", () => {
  const body = "| Config | Cost |\n| --- | --- |\n| A | 0.42 |\nTable 1: Cost [claim:cost]";
  assertClean(body, [{ id: "cost", kind: "result", text: "x", table: { run: "r", file: "results/r/cost.csv" } }]);
});

// ---- table claims (spec 5.3 rule 7, N05) --------------------------------------------------------------------

const COST_CSV = "config,cost_usd,latency_s\nbaseline,0.42,1.5\ntreatment,0.31,1.25\n";
const costClaim = (table = {}) => ({
  id: "cost", kind: "result", text: "Cost per document",
  table: { run: "cost-01", file: "results/cost-01/cost.csv", key: "config", columns: ["cost_usd", "latency_s"], ...table }, rounding: 2
});

// Through runValidation: a contribution with the CSV, the run record that wrote it, and `claims`.
function validateTable(body, claims) {
  const dir = make(body, claims);
  try {
    mkdirSync(join(dir, "evidence", "results", "cost-01"), { recursive: true });
    mkdirSync(join(dir, "evidence", "runs"));
    writeFileSync(join(dir, "evidence", "results", "cost-01", "cost.csv"), COST_CSV);
    writeFileSync(join(dir, "evidence", "runs", "cost-01.yaml"), stringify({
      id: "cost-01", recorded: "after-the-fact", role: "other",
      observed: { outputs: [{ path: "results/cost-01/cost.csv", sha256: hashFile(join(dir, "evidence", "results", "cost-01", "cost.csv")) }], recorded_at: "2026-12-02T10:00:00Z" },
      supplied: { command: "python cost.py", exit_code: 0 }
    }));
    return runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const COST_TABLE = "| Config | cost_usd | latency_s |\n| --- | --- | --- |\n| baseline | 0.42 | 1.50 |\n| treatment | 0.31 | 1.25 |\n\nTable 1: Cost per document [claim:cost]";

test("a contribution whose only claim is a table validates with no C-S4 finding", () => {
  const findings = validateTable(COST_TABLE, [costClaim()]);
  assert.deepEqual(findings.filter((f) => f.check === "C-S3" || f.check === "C-S4"), []);
  // Unkeyed, too: every cell is found in the CSV, so every cell is covered.
  const unkeyed = validateTable(COST_TABLE, [costClaim({ key: undefined, columns: undefined })]);
  assert.deepEqual(unkeyed.filter((f) => f.check === "C-S3" || f.check === "C-S4"), []);
});

test("a table whose caption carries a table claim but which also holds an unrelated measured number gives a C-S4 finding", () => {
  const body = "| Config | cost_usd | latency_s | tokens |\n| --- | --- | --- | --- |\n| baseline | 0.42 | 1.50 | 1200 |\n| treatment | 0.31 | 1.25 | 9 |\n\nTable 1: Cost per document [claim:cost]";
  const findings = validateTable(body, [costClaim()]);
  assert.deepEqual(findings.filter((f) => f.check === "C-S3"), []);
  const cs4 = findings.filter((f) => f.check === "C-S4");
  assert.equal(cs4.length, 1, JSON.stringify(cs4));
  assert.match(cs4[0].message, /"1200" on line 8 is read as a measured number \(it is an integer above 10\), but no claim under \[claim:cost\] in this table registers 1200/);
  assert.equal(cs4[0].line, FIRST + 2);
  // A column the claim lists but whose cell is not a plain number is C-S3's, not read twice.
  const dollars = validateTable(COST_TABLE.replace("| 0.42 |", "| $0.42 |"), [costClaim()]);
  assert.equal(dollars.filter((f) => f.check === "C-S3").length, 1);
  assert.deepEqual(dollars.filter((f) => f.check === "C-S4"), []);
});

// ---- the line of a finding inside a block quote or a list item (stage 2 review T3) ---------------------------

test("through runValidation, a number on a later line of a block quote is reported on that line", () => {
  const dir = make("> The Outcome box has several lines.\n> It names the end result.\n> The reply came in 240 ms on the last line.");
  try {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S4");
    assert.equal(findings.length, 1, JSON.stringify(findings));
    assert.equal(findings[0].line, FIRST + 2);
    assert.match(findings[0].message, new RegExp(`"240 ms" on line ${FIRST + 2} `));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // Inline code that spans a line break and a lazy continuation line keep the count true.
  const f = assertFlags("> The run `a\nb` ended\nlate, at 240 ms.", "240 ms");
  assert.equal(f.line, FIRST + 2);
});

test("a number on a later line of a list item is reported on that line", () => {
  const f = assertFlags("- The first line of the item\n  goes on here\n  and ends at 240 ms.", "240 ms");
  assert.equal(f.line, FIRST + 2);
  assert.match(f.message, new RegExp(`on line ${FIRST + 2} `));
});

// ---- names: SHA-256 (owner decision, release 2026.12.17) ------------------------------------------------------

test("through runValidation, SHA-256 is a name and gives no C-S4 finding, while 256 samples still gives one", () => {
  const dir = make("Each file is hashed with SHA-256 before it is compared. The set held 256 samples.");
  try {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S4");
    assert.equal(findings.length, 1, JSON.stringify(findings));
    assert.match(findings[0].message, /^"256 samples" on line 6 /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.ok(standard.numbers.names.includes("SHA"));
});

// ---- quantities written in words (numbers.yaml number_words) ----------------------------------------------------

test("words: \"<n> of <n>\" and \"<n> out of <n>\" with a word on either side are counts", () => {
  assertFlags("Seven of ten runs failed.", "Seven of ten");
  assertFlags("Seven of ten failed.", "Seven of ten");
  assertFlags("Three out of 5 runs failed.", "Three out of 5");
  assertFlags("In 7 of ten runs the answer changed.", "7 of ten");
  assertFlags("Seven of the ten runs failed.", "Seven of the ten");
});

test("fraction: \"<n> of <n>\" and \"<n> out of <n>\" in digits are fractions, as 7/10 is", () => {
  const f = assertFlags("7 of 10 runs failed.", "7 of 10");
  assert.match(f.message, /it is a count out of a total, read as a fraction/);
  assert.match(f.fix, /list 7 and 10 among/);
  assertFlags("In 3 out of 5 runs the answer changed.", "3 out of 5");
  assertFlags("Two of the 3 runs failed.", "Two of the 3");
  assertClean("7 of 10 runs failed [claim:r].", [result("r", [[7], [10]])]);
  assert.match(assertFlags("7 of 10 runs failed [claim:r].", "7 of 10", [result("r", [[7]])]).message, /registers 7 and 10/);
});

test("fraction: a position after a label and a year on either side are not counts", () => {
  assertClean("See page 2 of 10.");
  assertClean("This is step 3 of 5.");
  assertClean("It was 1 of 2024's best models.");
  assertClean("It was one of 2024's best models.");
  assertClean("We saw 3 of 2025 releases slip.");
});

test("fraction: a number inside a phrase is reported once, with the phrase", () => {
  assertFlags("Seven of 12 runs failed.", "Seven of 12");
  assertFlags("Seven of 12 runs failed [claim:r].", "Seven of 12", [result("r", [[12]])]);
});

test("fraction: a total from 1900 to 2100 before a unit or count noun is no year (spec 5.3): both numbers are read", () => {
  const f = assertFlags("It failed on 7 of 2000 samples.", "7 of 2000");
  assert.match(f.fix, /list 7 and 2000 among/);
  assert.match(assertFlags("It failed on 7 of 2000 samples [claim:r].", "7 of 2000", [result("r", [[2000]])]).message, /registers 7 and 2000/);
  assertClean("It failed on 7 of 1999 samples [claim:r].", [result("r", [[7], [1999]])]);
  // With no unit or count noun after it, the total is still a year.
  assertClean("We saw 3 of 2025 releases slip.");
  // A unit glued to the total is a unit all the same.
  const g = assertFlags("7 of 2000ms were idle.", "7 of 2000");
  assert.match(g.fix, /list 7 and 2000 among/);
});

test("fraction: a decade is no total, while a unit glued to a total is read", () => {
  assertClean("3 of the 2010s papers were retracted.");
  assertClean("Two of the 2010s' most cited papers used it.");
  assertClean("3 of the 1990s releases slipped.");
  assertFlags("7 of 10s were spent waiting.", "7 of 10");
  assertFlags("7 of 2005s were spent waiting.", "7 of 2005");
});

test("fraction: run, stage, part and version are no labels, so a count after them is read", () => {
  assertFlags("Run 2 of 3 failed.", "2 of 3");
  assertFlags("Stage 1 of 5 is done.", "1 of 5");
  assertFlags("3 of 5 runs failed.", "3 of 5");
  // The re-review's sentences, each a real count after one of those words.
  assertFlags("In this run 7 of 10 requests failed.", "7 of 10");
  assertFlags("At this stage 3 of 5 runs failed.", "3 of 5");
  assertFlags("In this version 7 of 10 tests fail.", "7 of 10");
  assertFlags("Part 3 of 5 runs failed.", "3 of 5");
  assertFlags("We run 1000 trials.", "1000");
  assertFlags("Each night we run 300 queries.", "300");
  assertFlags("We run 64 iterations per seed.", "64");
});

test("fraction: after step or round, a position passes and a count with a unit or count noun after it is read", () => {
  assertClean("This is step 3 of 5.");
  assertClean("It failed at step 2 of 5 and passed in round 4 of 6.");
  assertFlags("At each step 7 of 10 requests failed.", "7 of 10");
  assertFlags("In each round 7 of 10 runs failed.", "7 of 10");
  assertFlags("In round 2, 7 of 10 runs failed.", "7 of 10");
  assertFlags("At step 3 of 5 seconds the cache warmed.", "3 of 5");
  assertClean("At each step 7 of 10 requests failed [claim:r].", [result("r", [[7], [10]])]);
});

test("fraction: a side may group thousands with commas", () => {
  assertFlags("It failed on 7 of 1,200 samples.", "7 of 1,200");
  assertClean("It failed on 7 of 1,200 samples [claim:r].", [result("r", [[7], [1200]])]);
});

test("fraction: a decimal is not a side of a phrase", () => {
  assertFlags("A weight of 0.7 of ten was used.", "0.7");
  assertFlags("Seven of 10.5 was used.", "10.5");
});

test("words: \"one of <n>\" is an idiom: the total is read as it would be alone", () => {
  assertClean("We route each ticket to one of six queues.");
  assertClean("The note comes in one of two forms.");
  assertFlags("It failed on one of twelve runs.", "twelve runs");
  assertFlags("It failed on one of 12 runs.", "12 runs");
  // The total alone is "ten runs", exempt as "10 runs" is.
  assertClean("It failed on one of ten runs.");
  // "one out of <n>" is a count, not the idiom.
  assertFlags("One out of ten runs failed.", "One out of ten");
});

test("words: a number word before a unit, or above 10 before a count noun, is a quantity", () => {
  assertFlags("We repeated the request on twelve runs.", "twelve runs");
  assertFlags("Eleven errors appeared.", "Eleven errors");
  assertFlags("Twenty-one requests timed out.", "Twenty-one requests");
  // "tokens" is a unit as well as a count noun: a unit wins, as it does for "5 tokens".
  assertFlags("The reply used five tokens.", "five tokens");
  assertFlags("The cache saved three seconds per call.", "three seconds");
  assertFlags("Five percent of answers changed.", "Five percent");
});

test("words: a count of 10 or fewer before a count noun is exempt, as its digits are (owner decision 17)", () => {
  for (const [words, digits] of [["We repeated the request on ten runs.", "We repeated the request on 10 runs."],
    ["Two runs failed.", "2 runs failed."], ["Zero errors appeared.", "0 errors appeared."], ["We compared three files.", "We compared 3 files."]]) {
    assertClean(words);
    assertClean(digits);
  }
  // Above 10, both are read.
  assertFlags("We compared eleven files.", "eleven files");
  assertFlags("We compared 11 files.", "11 files");
  // A count out of a total is still read, and so is a word before a unit.
  assertFlags("Seven of ten runs failed.", "Seven of ten");
  assertFlags("It took two seconds.", "two seconds");
  assertFlags("Two percent of answers changed.", "Two percent");
  // The Review fixture's "two left it out": "left" is no count noun, so the word is not read at all.
  assertClean("Two left it out without comment.");
});

test("words: wording that is not a quantity is not read", () => {
  for (const body of ["One of the reasons is cost.", "It was a one-off.", "On the one hand, it is simple.", "One point stands out.",
    "Two points stand out.", "We used a two-step setup.", "One second thought changed the plan.", "See page two of ten.", "Two of them agreed.",
    "We compared both setups."]) {
    assertClean(body);
  }
  assertFlags("The score rose by 8 points.", "8 points");
});

test("words: a count in words is covered like a fraction: both numbers registered", () => {
  assertClean("Seven of ten runs failed [claim:r].", [result("r", [[7], [10]])]);
  assertClean("It failed on twelve runs [claim:r].", [result("r", [[12]])]);
  const f = assertFlags("Seven of ten runs failed [claim:r].", "Seven of ten", [result("r", [[7]])]);
  assert.match(f.message, /it is a count out of a total, written in words/);
  assert.match(f.message, /registers 7 and 10/);
});

test("words: the digits hint is part of registering, never a way out on its own", () => {
  const f = assertFlags("Seven of ten runs failed.", "Seven of ten");
  assert.match(f.fix, /^register it: put a \[claim:<id>\] marker in this sentence and list 7 and 10 among that claim's values in evidence\/claims\.yaml, then write it in digits \(7 of 10\), the form check C-S3 compares; /);
  const g = assertFlags("Twenty-one requests timed out.", "Twenty-one requests");
  assert.match(g.fix, /^register it: .*, then write it in digits \(21 requests\)/);
  assert.match(g.message, /it is a number written as a word before the count noun "requests"/);
  const h = assertFlags("7 of 10 runs failed.", "7 of 10");
  assert.doesNotMatch(h.fix, /write it in digits/);
});

test("words: an exempt section, inline code and a citing quotation exempt words as they exempt digits", () => {
  assertClean("## References\n\nSeven of ten runs failed.");
  assertClean("The flag was `seven of ten` here.");
  assertClean("The source says \"seven of ten runs failed\" [claim:src].", [citation("src", [[1]])]);
});

test("limit: after step or round, a count with no unit or count noun after it is not read", () => {
  assertClean("In each round 300 queries ran.");
  assertClean("At each step 7 of 10 failed.");
  assertClean("At each step 7 of 10 queries failed.");
  // Without the label, the same counts are read.
  assertFlags("Each night we ran 300 queries.", "300");
  assertFlags("In each round, 7 of 10 failed.", "7 of 10");
});

test("limit: a count noun used as a verb after a position is read as a count", () => {
  assertFlags("Step 2 of 5 runs the linter.", "2 of 5");
  assertFlags("Section 2 of 3 records the setup.", "2 of 3");
});

// ---- accepted limits, asserted so they stay documented --------------------------------------------------------

test("limit: a number word outside the two forms C-S4 reads is not detected", () => {
  assertClean("Errors fell from nine to two.");
  assertClean("The second run was twice as fast.");
  assertClean("We ran two hundred queries.");
  assertClean("Nine in ten passed.");
});
test("limit: a measured number in inline code escapes", () => assertClean("Accuracy was `98%` here."));
test("limit: a small integer without a unit escapes, even before a count noun", () => {
  assertClean("Accuracy improved by 8.");
  assertClean("We compared 8 files.");
});

// ---- end to end -------------------------------------------------------------------------------------------

test("through runValidation, \"cut latency by 240 ms\" gives one C-S4 finding", () => {
  const dir = make("The cache cut latency by 240 ms.");
  try {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S4");
    assert.equal(findings.length, 1);
    assert.equal(findings[0].line, FIRST);
    assert.match(findings[0].message, /"240 ms"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("through runValidation, the Note template's Results table with a registered caption marker gives no C-S4 finding", () => {
  const template = readFileSync(join(STANDARD_DIR, "templates", "note.md"), "utf8").replace(/\r\n/g, "\n");
  const results = /## Results\n[\s\S]*?(?=\n-->)/.exec(template)[0];
  assert.match(results, /\|\n\nTable 1: .*\[claim:table-result\]/, "the template keeps one blank line between the table and its caption");
  let n = 0;
  const body = results
    .replace("<first item>", "Baseline").replace("<second item>", "Cached")
    .replace(/<value>/g, () => ["71.2%", "78.9%"][n++])
    .replace("<what the table shows>", "Accuracy per configuration");
  const dir = make(body, [result("table-result", [[71.2, "%"], [78.9, "%"]])]);
  try {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S4");
    assert.deepEqual(findings, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const partial = findingsFor(body, [result("table-result", [[71.2, "%"]])]);
  assert.equal(partial.length, 1, "the caption marker is read: a cell its claim does not register is flagged");
  assert.match(partial[0].message, /"78\.9%".*\[claim:table-result\]/);
});

test("a Unicode minus is a sign, in the number and in an exponent", () => {
  assertClean("The change was \u22123.5 points [claim:d]", [result("d", [[-3.5, "points"]])]);
  assertFlags("The rate was 4e\u22125 per call.", "4e\u22125");
});

test("code: a bare URL is a link target, and the text around it is still checked", () => {
  assertClean("The dashboard is at http://localhost:8080/runs/4521 for every run.");
  assertFlags("The dashboard at https://example.com/runs shows 240 ms.", "240 ms");
});

// ---- limits found in self-review, pinned so they stay documented ---------------------------------------

test("limit: coverage is by value, so a registered 100% also covers 100 samples in the same sentence", () => {
  assertClean("Across 100 samples accuracy was 100% [claim:acc]", [result("acc", [[100, "%"]])]);
});

test("limit: a plain integer from 1900 to 2100 reads as a year, after by or from or anywhere", () => {
  assertClean("Throughput improved by 2000.");
  assertClean("Latency fell from 2000 to 1500 ms [claim:l]", [result("l", [[1500, "ms"]])]);
  assertClean("Throughput was 2000 on the busiest day.");
});
