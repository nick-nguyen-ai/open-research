import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError, applicableChecks, loadStandard, standardHash } from "../src/standard.js";
import { RULES, runValidation } from "../src/runner.js";
import { main } from "../src/cli.js";
import { STANDARD_DIR } from "./standard-dir.js";

const validRoot = fileURLToPath(new URL("./fixtures/valid-root/", import.meta.url));
const reviewerAgent = fileURLToPath(new URL("../../../toolkit/plugins/a4e/agents/reviewer.md", import.meta.url));
const ID = /^(C-[SR]\d+|[A-Z]\d+(\.[sr])?)$/;
const logical = (checks) => new Set(checks.map((c) => c.id.replace(/\.[sr]$/, "")));

// A scratch copy of the real standard, so a test can change it without touching the plugin.
function withCopy(fn) {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-standard-"));
  const dir = join(tmp, "standard");
  cpSync(STANDARD_DIR, dir, { recursive: true });
  try {
    return fn(dir);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const standard = loadStandard(STANDARD_DIR);
const note = standard.types.note;
const tutorial = standard.types.tutorial;
const report = standard.types["technical-report"];

test("the standard loads with its version, the four dimensions and the lists", () => {
  assert.equal(standard.version.criteria_version, "2026.12.18");
  const agentModel = readFileSync(reviewerAgent, "utf8").match(/^model:\s*(\S+)\s*$/m)[1];
  assert.equal(standard.version.model_id, agentModel);
  assert.deepEqual(standard.dimensions.map((d) => d.id), ["soundness", "evidence", "clarity", "usefulness"]);
  for (const d of standard.dimensions) {
    assert.ok(d.question.length > 0);
    assert.deepEqual(Object.keys(d.anchors).sort(), ["1", "2", "3", "4"]);
  }
  assert.deepEqual(Object.keys(standard.numbers).sort(), [
    "comparison_words", "count_nouns", "currency_symbols", "exempt_columns", "exempt_lines", "exempt_sections", "labels", "months", "multiplier_words", "names", "number_words", "suffixes",
    "unit_forms", "units"
  ]);
  assert.deepEqual(Object.keys(standard.safety).sort(), ["example_email_domains", "restricted_markers"]);
  assert.match(standard.promptSha256, /^[0-9a-f]{64}$/);
  assert.match(standard.sha256, /^[0-9a-f]{64}$/);
  assert.equal(standard.sha256, standardHash(STANDARD_DIR));
  assert.deepEqual(Object.keys(standard.types), ["note", "technical-report", "tutorial"]);
});

test("the dimension anchors for 3 are spec section 8.6's, word for word", () => {
  const three = Object.fromEntries(standard.dimensions.map((d) => [d.id, d.anchors[3]]));
  assert.deepEqual(three, {
    soundness: "No error that changes a conclusion; method fits the question",
    evidence: "Another team with access could repeat the main result",
    clarity: "A busy reader gets the main point from the first screen and the figures",
    usefulness: "A reader in a similar role knows what to do differently"
  });
});

test("the Note has one reviewer, no dimension minimums, one star each and its limits", () => {
  assert.equal(note.reviewers, 1);
  assert.equal(note.dimension_minimums, null);
  assert.equal(note.author_stars, 1);
  assert.equal(note.verifier_stars, 1);
  assert.deepEqual(note.limits, { body_words_max: 1200, title_words_max: 15 });
  assert.deepEqual(note.sections, {
    required: ["Summary", "Context", "Evidence", "Limitations", "References"],
    when: [{ applies_when: { compares_items: true }, required: ["Method", "Results"] }]
  });
});

test("the Tutorial has one reviewer, no dimension minimums, two author stars, one verifier star, its sections and no limits", () => {
  assert.equal(tutorial.reviewers, 1);
  assert.equal(tutorial.dimension_minimums, null);
  assert.equal(tutorial.author_stars, 2);
  assert.equal(tutorial.verifier_stars, 1);
  assert.equal(tutorial.limits, undefined);
  assert.deepEqual(tutorial.sections, {
    required: ["Outcome", "Prerequisites", "Setup", "Steps", "Verify", "Troubleshooting", "Tested on", "Next steps"]
  });
});

test("the Tutorial has 12 logical checks in 13 entries; only U10 is advisory", () => {
  assert.equal(tutorial.checks.length, 13);
  assert.deepEqual([...logical(tutorial.checks)], ["U1", "U2", "U3", "U4", "U5", "U6", "U7", "U8", "U9", "U10", "U11", "U12"]);
  const kinds = Object.fromEntries(tutorial.checks.map((c) => [c.id, c.kind]));
  assert.deepEqual(kinds, {
    U1: "reviewer", U2: "reviewer", U3: "script", U4: "script", U5: "reviewer", U6: "reviewer", U7: "reviewer", U8: "reviewer",
    U9: "script", U10: "reviewer", "U11.s": "script", "U11.r": "reviewer", U12: "script"
  });
  for (const c of tutorial.checks) assert.equal(c.must_pass, c.id !== "U10", c.id);
  for (const c of tutorial.checks) assert.equal(c.applies_when, undefined, c.id);
});

test("the Tutorial's check text is the spec's wording", () => {
  const text = (id) => tutorial.checks.find((c) => c.id === id).text;
  assert.equal(text("U1"), "The opening states the end result in one sentence and shows it");
  assert.equal(text("U3"), "Every install command in the Setup section pins a version (`pip`, `uv pip`, `npm`, `pnpm`, `yarn` and `conda` forms), or names a lock file under `evidence/code/` that the setup installs from. Other installers are a reviewer matter under U2");
  assert.equal(text("U4"), "In the Steps and Verify sections, every fenced block is either code in a named language or an output block tagged `output file=<path>`; each output block equals that file, which is an output of a successful run record");
  assert.equal(text("U9"), "The Tested on section has `Work:`, `Environment:` and `Date:` lines; the date is not after today and within 6 months of it");
  assert.equal(text("U10"), "Explanation is 3 sentences or fewer per step, with background linked out");
  assert.equal(text("U11.s"), "No image's alt text names code, a terminal or a console");
  assert.equal(text("U11.r"), "No code or terminal output appears only as an image");
  assert.equal(text("U12"), "`evidence/code/` holds at least one non-empty source file, and one run record with exit code 0 and `environment_clean: true` lists every output file that U4 refers to");
  for (const c of tutorial.checks) {
    assert.doesNotMatch(c.text, /\((S|R|N\d+|\d\.\d|design choice|advisory[^)]*)\)|\[added/, `${c.id} keeps a spec annotation`);
  }
});

test("the Technical report has two reviewers, its dimension minimums, four author stars, two verifier stars, its sections and no limits", () => {
  assert.equal(report.reviewers, 2);
  assert.deepEqual(report.dimension_minimums, { soundness: 3, evidence: 3, clarity: 2, usefulness: 2 });
  assert.equal(report.author_stars, 4);
  assert.equal(report.verifier_stars, 2);
  assert.equal(report.limits, undefined);
  assert.deepEqual(report.sections, {
    required: ["Summary", "Problem", "System overview", "Components", "Evaluation setup", "Results", "Cost and latency", "Failure cases and limitations", "Lessons", "Appendix"]
  });
});

test("the Technical report has 13 logical checks in 15 entries, all must-pass", () => {
  assert.equal(report.checks.length, 15);
  assert.deepEqual([...logical(report.checks)], ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12", "T13"]);
  const kinds = Object.fromEntries(report.checks.map((c) => [c.id, c.kind]));
  assert.deepEqual(kinds, {
    T1: "reviewer", T2: "reviewer", T3: "reviewer", "T4.s": "script", "T4.r": "reviewer", T5: "reviewer", T6: "reviewer", T7: "reviewer",
    T8: "reviewer", T9: "reviewer", T10: "reviewer", T11: "reviewer", T12: "reviewer", "T13.s": "script", "T13.r": "reviewer"
  });
  for (const c of report.checks) assert.equal(c.must_pass, true, c.id);
  for (const c of report.checks) assert.equal(c.applies_when, undefined, c.id);
});

// The checks whose pass rests on a reported number being right: the headline result (T1), the comparison of results
// (T4.r), the grader's agreement with people (T7), the runs or sample size behind each estimate (T8), and cost and
// latency (T9). Each says what to confirm before a cited number is accepted; no other check carries it.
const RESULT_CHECKS = ["T1", "T4.r", "T7", "T8", "T9"];
const CHECKLIST = [
  "the cited run record names the variant and configuration the sentence claims",
  "the cited lines of the result file hold that number",
  "no result is taken from a run's status, a summary or memory"
];

test("the Technical report's check text starts with the spec's wording", () => {
  const text = (id) => report.checks.find((c) => c.id === id).text;
  const spec = {
    T1: "The first 150 words give the headline result as a number next to the old workflow's result",
    T2: "A system diagram shows every component and data flow and names each tool or model",
    T3: "Every tool and model is listed with a version or date and its key settings",
    "T4.s": "At least one run record with `role: baseline` (the old workflow or a simple baseline) and one with `role: treatment`, each with exit code 0 and each backing a registered result",
    "T4.r": "Results compare on the same data with the same evaluation setup",
    T5: "The evaluation data's source, size and sampling are stated, and it was kept apart from data used to tune prompts",
    T6: "Each metric is defined and tied to a success criterion stated before the results",
    T7: "If an AI model grades outputs, it is named and its agreement with human ratings is reported",
    T8: "Results give the number of runs or the sample size alongside point estimates",
    T9: "Cost and latency are reported per unit, with assumptions",
    T10: "At least three concrete failure cases are shown, each with its cause",
    T11: "Limitations say where the workflow should not be used and what was not tested",
    T12: "Lessons are sentences a reader could act on",
    "T13.s": "The Appendix names at least one non-empty file under `evidence/code/` by path, or has a `### Withheld` subsection of at least one sentence of 10 or more words",
    "T13.r": "The prompts, configurations and code pointer are complete, or the reason for withholding is adequate"
  };
  assert.deepEqual(Object.keys(spec), report.checks.map((c) => c.id));
  for (const [id, words] of Object.entries(spec)) {
    if (RESULT_CHECKS.includes(id)) assert.ok(text(id).startsWith(`${words}. `), id);
    else assert.equal(text(id), words, id);
  }
  for (const c of report.checks) {
    assert.doesNotMatch(c.text, /\((S|R|N\d+|\d\.\d|design choice|advisory[^)]*)\)|\[added|\[\d+\/10\]/, `${c.id} keeps a spec annotation`);
  }
});

test("the reviewer text of each result-judging Technical report check holds the three points of the result-citation checklist", () => {
  const text = (id) => report.checks.find((c) => c.id === id).text;
  for (const id of RESULT_CHECKS) {
    assert.equal(report.checks.find((c) => c.id === id).kind, "reviewer", id);
    assert.match(text(id), /Before a cited number is accepted, confirm that /, id);
    for (const point of CHECKLIST) assert.ok(text(id).includes(point), `${id}: ${point}`);
  }
  // The same sentence in each, so a reviewer reads one rule, not five.
  const tails = new Set(RESULT_CHECKS.map((id) => text(id).slice(text(id).indexOf("Before a cited number"))));
  assert.equal(tails.size, 1);
  for (const c of report.checks.filter((c) => !RESULT_CHECKS.includes(c.id))) assert.ok(!c.text.includes("Before a cited number"), c.id);
});

test("check ids are well formed, unique across common and the type, and never both bare and suffixed", () => {
  for (const [type, config] of Object.entries(standard.types)) {
    const all = [...standard.common, ...config.checks];
    const ids = all.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length, `${type}: duplicate check id`);
    for (const id of ids) assert.match(id, ID);
    for (const id of ids.filter((i) => !/\.[sr]$/.test(i))) {
      assert.ok(!ids.includes(`${id}.s`) && !ids.includes(`${id}.r`), `${type}: ${id} is both bare and suffixed`);
    }
    for (const c of all) {
      if (/(^C-S|\.s$)/.test(c.id)) assert.equal(c.kind, "script", c.id);
      if (/(^C-R|\.r$)/.test(c.id)) assert.equal(c.kind, "reviewer", c.id);
    }
  }
});

test("common has 14 logical checks in 14 entries; the Note has 8 logical checks in 10 entries", () => {
  assert.equal(standard.common.length, 14);
  assert.equal(logical(standard.common).size, 14);
  assert.deepEqual(standard.common.map((c) => c.id), [
    "C-S1", "C-S2", "C-S3", "C-S4", "C-S5", "C-S6", "C-S7", "C-S8",
    "C-R1", "C-R2", "C-R3", "C-R4", "C-R5", "C-R6"
  ]);
  assert.equal(note.checks.length, 10);
  assert.deepEqual([...logical(note.checks)], ["N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8"]);
  const kinds = Object.fromEntries(note.checks.map((c) => [c.id, c.kind]));
  assert.deepEqual(kinds, {
    "N1.s": "script", "N1.r": "reviewer", N2: "reviewer", "N3.s": "script", "N3.r": "reviewer",
    N4: "reviewer", N5: "reviewer", N6: "reviewer", N7: "script", N8: "reviewer"
  });
  for (const c of [...standard.common, ...note.checks]) assert.equal(c.must_pass, true, c.id);
});

test("check text is the spec's wording", () => {
  const text = (id) => [...standard.common, ...note.checks].find((c) => c.id === id).text;
  assert.equal(text("C-S1"), "Metadata is valid and the type is declared and available");
  assert.equal(text("C-S6"), "No sentence over 26 words; no em dash; headings in order; alt text on every image, not blank");
  assert.equal(text("C-R5"), "Limitations name at least one concrete condition where the result may not hold");
  assert.equal(text("N1.s"), "The title is 15 words or fewer");
  assert.equal(text("N1.r"), "The title is a statement of the claim");
  assert.equal(text("N3.r"), "The artifact is enough to reproduce the observation");
  assert.equal(text("N7"), "The Note is within 1,200 words of prose, counted with the shared tokeniser, including prose in lists and tables");
  for (const c of [...standard.common, ...note.checks]) {
    assert.doesNotMatch(c.text, /\((S|R|N\d+|\d\.\d|design choice)\)|\[added/, `${c.id} keeps a spec annotation`);
  }
});

test("applicableChecks gives common plus the type's checks, with N5 only when items are compared", () => {
  const plain = applicableChecks(standard, { type: "note" }).map((c) => c.id);
  assert.equal(plain.length, 14 + 9);
  assert.ok(!plain.includes("N5"));
  assert.ok(plain.includes("C-S1") && plain.includes("N8"));
  assert.ok(!applicableChecks(standard, { type: "note", compares_items: false }).some((c) => c.id === "N5"));
  assert.ok(applicableChecks(standard, { type: "note", compares_items: true }).some((c) => c.id === "N5"));
  assert.throws(() => applicableChecks(standard, { type: "paper" }), /paper/);
  assert.equal(applicableChecks(standard, { type: "tutorial" }).length, 14 + 13);
  assert.equal(applicableChecks(standard, { type: "technical-report" }).length, 14 + 15);
});

test("one byte of the reviewer prompt changes promptSha256 and the standard hash", () => {
  withCopy((dir) => {
    const before = loadStandard(dir);
    appendFileSync(join(dir, "reviewer-prompt.md"), " ");
    const after = loadStandard(dir);
    assert.notEqual(after.promptSha256, before.promptSha256);
    assert.notEqual(after.sha256, before.sha256);
    assert.notEqual(standardHash(dir), before.sha256);
  });
});

test("the standard hash ignores releases.json and line endings", () => {
  withCopy((dir) => {
    const before = standardHash(dir);
    appendFileSync(join(dir, "releases.json"), "\n");
    assert.equal(standardHash(dir), before);
    const common = join(dir, "common.yaml");
    writeFileSync(common, readFileSync(common, "utf8").replace(/\r?\n/g, "\r\n"));
    assert.equal(standardHash(dir), before);
  });
});

test("a type file with reviewers: 4 fails the schema with a ConfigError naming the file", () => {
  withCopy((dir) => {
    const file = join(dir, "types", "note.yaml");
    writeFileSync(file, readFileSync(file, "utf8").replace(/^reviewers: 1(?=\r?$)/m, "reviewers: 4"));
    assert.throws(() => loadStandard(dir), (err) => err instanceof ConfigError && err.message.includes(file) && /reviewers/.test(err.message));
  });
});

test("a missing folder, a missing file or a bad check id is a ConfigError naming the path", () => {
  const missing = join(tmpdir(), "a4e-no-such-standard");
  assert.throws(() => loadStandard(missing), (err) => err instanceof ConfigError && err.message === `no A4E standard found at ${missing}`);
  withCopy((dir) => {
    rmSync(join(dir, "numbers.yaml"));
    assert.throws(() => loadStandard(dir), (err) => err instanceof ConfigError && err.message.includes(join(dir, "numbers.yaml")));
  });
  withCopy((dir) => {
    const file = join(dir, "types", "note.yaml");
    writeFileSync(file, readFileSync(file, "utf8").replace("id: N2", "id: N4"));
    assert.throws(() => loadStandard(dir), (err) => err instanceof ConfigError && /N4 is used twice/.test(err.message));
  });
  withCopy((dir) => {
    const file = join(dir, "types", "note.yaml");
    writeFileSync(file, readFileSync(file, "utf8").replace("id: N7", "id: N1"));
    assert.throws(() => loadStandard(dir), (err) => err instanceof ConfigError && /N1 is listed both bare and as N1\.s/.test(err.message));
  });
  withCopy((dir) => {
    const file = join(dir, "types", "note.yaml");
    writeFileSync(file, readFileSync(file, "utf8").replace(/id: N1\.s(\r?\n) {4}kind: script/, "id: N1.s$1    kind: reviewer"));
    assert.throws(() => loadStandard(dir), (err) => err instanceof ConfigError && /N1\.s must be kind script/.test(err.message));
  });
});

test("runValidation without standardDir throws ConfigError; with it, rules see ctx.standard", () => {
  assert.throws(() => runValidation(validRoot), ConfigError);
  const seen = [];
  RULES.push({ KIND: "publication", CHECKS: [], check: (content, ctx) => (seen.push(ctx.standard), []) });
  try {
    runValidation(validRoot, { standardDir: STANDARD_DIR });
  } finally {
    RULES.pop();
  }
  assert.equal(seen[0].version.criteria_version, "2026.12.18");
  assert.equal(seen[0].sha256, standard.sha256);
});

test("the command line exits 2 when the standard is missing or not given", async () => {
  const run = async (argv) => {
    let out = "";
    let err = "";
    const code = await main(argv, { stdout: { write: (s) => (out += s) }, stderr: { write: (s) => (err += s) } });
    return { code, out, err };
  };
  const missing = join(tmpdir(), "a4e-no-such-standard");
  let r = await run(["--root", validRoot, "--standard", missing]);
  assert.equal(r.code, 2);
  assert.ok(r.err.includes(`no A4E standard found at ${missing}`), r.err);
  r = await run(["--root", validRoot]);
  assert.equal(r.code, 2);
  assert.match(r.err, /--standard/);
  r = await run(["--root", validRoot, "--standard", STANDARD_DIR]);
  assert.equal(r.code, 0, r.err);
});

test("numbers.yaml carries unit_forms: a unit, then its written forms with {n}", () => {
  const forms = loadStandard(STANDARD_DIR).numbers.unit_forms;
  assert.ok(forms.USD.includes("${n}"));
  assert.ok(forms["%"].includes("{n} percent"));
  for (const list of Object.values(forms)) for (const form of list) assert.equal(form.split("{n}").length, 2);
});

test("number_words missing, or with an upper-case word, a value above 99 or a non-integer, is a ConfigError naming numbers.yaml", () => {
  const cases = [
    ["", /expected number_words/],
    ["number_words: { Ten: 10 }\n", /number_words\.Ten must map a lower-case word/],
    ["number_words: { hundred: 100 }\n", /number_words\.hundred must map a lower-case word to a whole number from 0 to 99/],
    ["number_words: { half: 0.5 }\n", /number_words\.half must map a lower-case word to a whole number from 0 to 99/]
  ];
  for (const [replacement, message] of cases) {
    withCopy((dir) => {
      const file = join(dir, "numbers.yaml");
      const text = readFileSync(file, "utf8");
      const next = text.replace(/^number_words:[^}]*\}\r?\n/m, replacement);
      assert.notEqual(next, text);
      writeFileSync(file, next);
      assert.throws(() => loadStandard(dir), (err) => err instanceof ConfigError && err.message.includes("numbers.yaml") && message.test(err.message), replacement);
    });
  }
});

test("a unit form without {n}, or twice, or an empty list is a ConfigError naming numbers.yaml", () => {
  for (const bad of ['["dollars"]', '["{n} {n}"]', "[]"]) {
    withCopy((dir) => {
      const file = join(dir, "numbers.yaml");
      writeFileSync(file, readFileSync(file, "utf8").replace(/^unit_forms:[\s\S]*$/m, `unit_forms:
  USD: ${bad}
`));
      assert.throws(() => loadStandard(dir), (err) => err instanceof ConfigError && err.message.includes("numbers.yaml") && err.message.includes("unit_forms.USD"), bad);
    });
  }
});

test("an exempt_lines entry not written \"<section>: <label>\" is a ConfigError naming numbers.yaml", () => {
  for (const bad of ['["Time"]', '["Outcome:"]', '[": Time"]', '["Outcome: Time: x"]']) {
    withCopy((dir) => {
      const file = join(dir, "numbers.yaml");
      writeFileSync(file, readFileSync(file, "utf8").replace(/^exempt_lines:.*$/m, `exempt_lines: ${bad}`));
      assert.throws(() => loadStandard(dir), (err) => err instanceof ConfigError && err.message.includes("numbers.yaml") && err.message.includes("exempt_lines"), bad);
    });
  }
});
