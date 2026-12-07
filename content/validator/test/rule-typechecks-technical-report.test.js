import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { stringify } from "yaml";
import { check, CHECKS } from "../src/rules/typechecks/technical-report.js";
import { baselineAndTreatment, withheldOrCode } from "../src/rules/typechecks/shared.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContribution } from "../src/load.js";
import { loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);
const sha = (text) => createHash("sha256").update(text).digest("hex");

const front = (extra = {}) => ({ id: "demo", type: "technical-report", title: "A cached retrieval pipeline", ...extra });

// A run recorded after the fact: the role, the exit code the author states, and each output with its hash.
function afterTheFact(id, role, outputs, { exit = 0 } = {}) {
  return {
    id, recorded: "after-the-fact", role,
    observed: { outputs: Object.entries(outputs).map(([path, text]) => ({ path, sha256: sha(text) })), recorded_at: "2026-12-02T10:00:00Z" },
    supplied: { command: "python evidence/code/eval.py", exit_code: exit }
  };
}

const BASE_OUT = "results/base-01/scores.json";
const TREAT_OUT = "results/treat-01/scores.json";
const BASE_SCORES = JSON.stringify({ accuracy: 0.712 });
const TREAT_SCORES = JSON.stringify({ accuracy: 0.789 });
const value = (v, run, file) => ({ value: v, unit: "%", run, file, pointer: "/accuracy", scale: 100 });
const GAIN = {
  id: "acc-gain", kind: "result", text: "Accuracy rose from 71.2% to 78.9%",
  values: [value(71.2, "base-01", BASE_OUT), value(78.9, "treat-01", TREAT_OUT)], rounding: 1
};
const DEFAULT_RUNS = {
  "base-01": afterTheFact("base-01", "baseline", { [BASE_OUT]: BASE_SCORES }),
  "treat-01": afterTheFact("treat-01", "treatment", { [TREAT_OUT]: TREAT_SCORES })
};
const DEFAULT_FILES = {
  "evidence/code/eval.py": "print('scores')\n",
  [`evidence/${BASE_OUT}`]: BASE_SCORES,
  [`evidence/${TREAT_OUT}`]: TREAT_SCORES
};
const APPENDIX = "The evaluation script is `evidence/code/eval.py`.";

function body({ appendix = APPENDIX, extra = "" } = {}) {
  return [
    "## Summary", "Accuracy rose with the cache.", "",
    "## Problem", "Retrieval was slow.", "",
    "## System overview", "One retriever and one model.", "",
    "## Components", "A retriever and a model.", "",
    "## Evaluation setup", "The held-out set.", "",
    "## Results", "Accuracy rose. [claim:acc-gain]", "",
    "## Cost and latency", "Cost fell.", "",
    "## Failure cases and limitations", "Long queries fail.", "",
    "## Lessons", "Cache the index.", "",
    "## Appendix", appendix, extra
  ].join("\n");
}

// files: path relative to the contribution folder, string or Buffer.
function withDir({ frontmatter = front(), text = body(), runs = DEFAULT_RUNS, claims = [GAIN], files = DEFAULT_FILES } = {}, fn) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-report-"));
  try {
    mkdirSync(join(dir, "evidence"), { recursive: true });
    writeFileSync(join(dir, "index.md"), `---\n${stringify(frontmatter)}---\n\n${text}\n`);
    for (const [id, record] of Object.entries(runs)) {
      mkdirSync(join(dir, "evidence", "runs"), { recursive: true });
      writeFileSync(join(dir, "evidence", "runs", `${id}.yaml`), stringify(record));
    }
    if (claims) writeFileSync(join(dir, "evidence", "claims.yaml"), stringify(claims));
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const run = (opts) => withDir(opts, (dir) => check(loadContribution(dir), { standard, contributionDir: dir }));
const only = (findings, id) => findings.filter((f) => f.check === id);
const contributionOf = (opts, fn) => withDir(opts, (dir) => fn(loadContribution(dir).contributions[0]));

test("the rule exports CHECKS for the two Technical report script checks and is registered", () => {
  assert.deepEqual(CHECKS, ["T4.s", "T13.s"]);
  assert.ok(RULES.some((r) => r.CHECKS === CHECKS && r.check === check));
});

test("a complete Technical report passes both Technical report script checks", () => {
  assert.deepEqual(run(), []);
});

test("only a Technical report is checked", () => {
  assert.deepEqual(run({ frontmatter: front({ type: "note" }), text: "No sections.", runs: {}, claims: null, files: {} }), []);
});

// ---- T4.s ------------------------------------------------------------------------------------------

test("T4.s fails with only a treatment run", () => {
  const found = only(run({ runs: { "treat-01": DEFAULT_RUNS["treat-01"] }, claims: [{ ...GAIN, values: [GAIN.values[1]] }] }), "T4.s");
  assert.equal(found.length, 1);
  assert.equal(found[0].rule, "typechecks-technical-report");
  assert.match(found[0].message, /no run record has role: baseline/);
  assert.ok(found[0].fix.length > 0);
});

test("T4.s fails when the baseline run has exit_code 1", () => {
  const runs = { ...DEFAULT_RUNS, "base-01": afterTheFact("base-01", "baseline", { [BASE_OUT]: BASE_SCORES }, { exit: 1 }) };
  const found = only(run({ runs }), "T4.s");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /baseline/);
  assert.match(found[0].message, /run "base-01" exited with code 1/);
});

test("T4.s fails when the baseline run's exit_code is unknown", () => {
  const runs = { ...DEFAULT_RUNS, "base-01": afterTheFact("base-01", "baseline", { [BASE_OUT]: BASE_SCORES }, { exit: "unknown" }) };
  const found = only(run({ runs }), "T4.s");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /run "base-01" has an unknown exit code/);
});

test("T4.s fails when the baseline run backs no registered value", () => {
  const found = only(run({ claims: [{ ...GAIN, text: "Accuracy reached 78.9%", values: [GAIN.values[1]] }] }), "T4.s");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /no result value or result table in evidence\/claims\.yaml names run "base-01"/);
});

test("T4.s does not count a run named only by an observation claim's value", () => {
  const observed = { id: "seen", kind: "observation", text: "x", artifact: "results/base-01/scores.json", values: [{ value: 71.2, unit: "%", run: "base-01" }] };
  const found = only(run({ claims: [{ ...GAIN, values: [GAIN.values[1]] }, observed] }), "T4.s");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /names run "base-01"/);
});

// S3-11: spec 5.3 rule 5 says a table claim names a run, so a run behind a result table backs a registered result.
test("T4.s counts a run named by a result table claim", () => {
  const table = { id: "cost-table", kind: "result", text: "Cost per document", table: { run: "base-01", file: "results/base-01/cost.csv", key: "config", columns: ["cost_usd"] }, rounding: 2 };
  assert.deepEqual(only(run({ claims: [{ ...GAIN, values: [GAIN.values[1]] }, table] }), "T4.s"), []);
});

test("T4.s does not count a result table claim that names another run", () => {
  const table = { id: "cost-table", kind: "result", text: "Cost per document", table: { run: "treat-01", file: "results/treat-01/cost.csv", key: "config", columns: ["cost_usd"] }, rounding: 2 };
  const found = only(run({ claims: [{ ...GAIN, values: [GAIN.values[1]] }, table] }), "T4.s");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /names run "base-01"/);
});

test("T4.s passes when one of several baseline runs qualifies, and reports each run that does not when none does", () => {
  const failed = afterTheFact("base-00", "baseline", {}, { exit: 2 });
  assert.deepEqual(only(run({ runs: { ...DEFAULT_RUNS, "base-00": failed } }), "T4.s"), []);
  const unnamed = afterTheFact("base-02", "baseline", { "results/base-02/scores.json": BASE_SCORES });
  const found = only(run({ runs: { "base-00": failed, "base-02": unnamed, "treat-01": DEFAULT_RUNS["treat-01"] }, claims: [{ ...GAIN, values: [GAIN.values[1]] }] }), "T4.s");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /run "base-00" exited with code 2/);
  assert.match(found[0].message, /names run "base-02"/);
});

test("T4.s gives one finding per missing role, and a run with role other counts for neither", () => {
  const other = afterTheFact("other-01", "other", { [TREAT_OUT]: TREAT_SCORES });
  const found = only(run({ runs: { "other-01": other }, claims: [{ ...GAIN, values: [{ ...GAIN.values[1], run: "other-01" }] }] }), "T4.s");
  assert.equal(found.length, 2);
  assert.match(found[0].message, /role: baseline/);
  assert.match(found[1].message, /role: treatment/);
});

test("baselineAndTreatment gives ok and no problems for a complete report, and the problems otherwise", () => {
  contributionOf({}, (c) => assert.deepEqual(baselineAndTreatment(c), { ok: true, problems: [], details: [] }));
  contributionOf({ runs: {}, claims: null }, (c) => {
    const r = baselineAndTreatment(c);
    assert.equal(r.ok, false);
    assert.equal(r.problems.length, 2);
    assert.deepEqual(r.details, [{ role: "baseline", missing: true }, { role: "treatment", missing: true }]);
  });
});

test("baselineAndTreatment names the type it is given, so the Paper's P6 can reuse it", () => {
  contributionOf({ runs: {}, claims: null }, (c) => {
    assert.match(baselineAndTreatment(c, "a Paper").problems[0], /; a Paper needs a baseline run/);
    assert.doesNotMatch(baselineAndTreatment(c).problems[0], /Technical report/);
  });
});

test("each kind of T4.s problem gets its own fix", () => {
  // No baseline run at all: make one, record it, register its result.
  let [found] = only(run({ runs: { "treat-01": DEFAULT_RUNS["treat-01"] }, claims: [{ ...GAIN, values: [GAIN.values[1]] }] }), "T4.s");
  assert.match(found.fix, /^run the old workflow \(or a simple baseline\) on the same data, record it with role: baseline/);
  assert.match(found.fix, /a supplied exit_code: 0 is accepted/);
  assert.doesNotMatch(found.fix, /wrapper so it exits/);
  // A baseline that failed: run it again; the exit code is never edited.
  const failed = { ...DEFAULT_RUNS, "base-01": afterTheFact("base-01", "baseline", { [BASE_OUT]: BASE_SCORES }, { exit: 1 }) };
  [found] = only(run({ runs: failed }), "T4.s");
  assert.match(found.fix, /^fix what made run "base-01" fail and run the old workflow \(or a simple baseline\) again/);
  assert.match(found.fix, /never edited to 0/);
  // A good baseline that no result names: only register a result from it.
  [found] = only(run({ claims: [{ ...GAIN, text: "Accuracy reached 78.9%", values: [GAIN.values[1]] }] }), "T4.s");
  assert.equal(found.fix, 'register a result value (its run) or a result table (its table.run) in evidence/claims.yaml from the output of run "base-01"');
});

// ---- T13.s -----------------------------------------------------------------------------------------

test("T13.s fails an empty Withheld subsection", () => {
  const found = only(run({ text: body({ appendix: "The prompts are below.\n\n### Withheld\n" }) }), "T13.s");
  assert.equal(found.length, 1);
  assert.equal(found[0].rule, "typechecks-technical-report");
  assert.match(found[0].message, /Appendix/);
  assert.ok(found[0].fix.length > 0);
});

test("T13.s fails when the Appendix names an empty code file", () => {
  const found = only(run({ files: { ...DEFAULT_FILES, "evidence/code/eval.py": "" } }), "T13.s");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /evidence\/code\/eval\.py, which is empty/);
});

test("T13.s passes with a named non-empty config file", () => {
  const files = { ...DEFAULT_FILES, "evidence/code/config.yaml": "model: claude-opus-5-5\ntemperature: 0\n" };
  assert.deepEqual(only(run({ text: body({ appendix: "The settings are in [the config](evidence/code/config.yaml)." }), files }), "T13.s"), []);
});

test("T13.s fails when the Appendix names a file that does not exist or is not under evidence/code/", () => {
  let found = only(run({ text: body({ appendix: "The script is `evidence/code/missing.py`." }) }), "T13.s");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /evidence\/code\/missing\.py, which does not exist/);
  found = only(run({ text: body({ appendix: "The scores are in `evidence/results/base-01/scores.json`." }) }), "T13.s");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /names no file under evidence\/code\//);
});

test("T13.s passes a Withheld subsection with a sentence of exactly 10 words, and fails one of 9 words", () => {
  const ten = "### Withheld\n\nThe prompts are withheld because they quote internal customer tickets.";
  const nine = "### Withheld\n\nThe prompts are withheld because they quote internal tickets.";
  assert.deepEqual(only(run({ text: body({ appendix: ten }) }), "T13.s"), []);
  assert.equal(only(run({ text: body({ appendix: nine }) }), "T13.s").length, 1);
  // A list item's sentence counts as a sentence.
  const item = "### Withheld\n\n- The prompts are withheld because they quote internal customer tickets.";
  assert.deepEqual(only(run({ text: body({ appendix: item }) }), "T13.s"), []);
});

test("T13.s reads only the Appendix: a path or a Withheld heading elsewhere, in code or in a comment does not count", () => {
  const ten = "The prompts are withheld because they quote internal customer support tickets.";
  const cases = [
    body({ appendix: "No code.", extra: "" }).replace("Long queries fail.", "Long queries fail in `evidence/code/eval.py`."),
    body({ appendix: `No code.\n\n\`\`\`\n### Withheld\n\n${ten}\n\`\`\`` }),
    body({ appendix: `No code.\n\n<!--\n### Withheld\n\n${ten}\n-->` }),
    body({ appendix: "No code. <!-- evidence/code/eval.py -->" }),
    body({ appendix: `No code.\n\n## Withheld\n\n${ten}` })
  ];
  for (const text of cases) assert.equal(only(run({ text }), "T13.s").length, 1, text);
});

test("T13.s accepts a path in bold, in italics, in an unpadded table cell or after a label", () => {
  const forms = [
    "The script is **evidence/code/eval.py**.",
    "The script is _evidence/code/eval.py_.",
    "The script is *evidence/code/eval.py*.",
    "| File | Role |\n|---|---|\n|evidence/code/eval.py|scorer|",
    "Code:evidence/code/eval.py",
    "The script is ./evidence/code/eval.py, run once."
  ];
  for (const appendix of forms) assert.deepEqual(only(run({ text: body({ appendix }) }), "T13.s"), [], appendix);
});

test("T13.s resolves a path followed by emphasis or a pipe to the real file", () => {
  // The file is empty, so the finding names the path T13.s resolved: the real file, not "eval.py**".
  for (const appendix of ["The script is **evidence/code/eval.py**.", "|evidence/code/eval.py|", "The script is _evidence/code/eval.py_."]) {
    const found = only(run({ text: body({ appendix }), files: { ...DEFAULT_FILES, "evidence/code/eval.py": "" } }), "T13.s");
    assert.equal(found.length, 1, appendix);
    assert.match(found[0].message, /^the Appendix names evidence\/code\/eval\.py, which is empty,/, appendix);
  }
});

test("T13.s splits a block quote into sentences: two 5-word sentences fail, one 10-word sentence passes", () => {
  const two = "### Withheld\n\n> The prompts quote customer tickets. We cannot share them here.";
  assert.equal(only(run({ text: body({ appendix: two }) }), "T13.s").length, 1);
  const one = "### Withheld\n\n> The prompts are withheld because they quote internal customer tickets.";
  assert.deepEqual(only(run({ text: body({ appendix: one }) }), "T13.s"), []);
});

test("T13.s reads one Appendix: the first, for both the named code and the Withheld subsection", () => {
  const ten = "The prompts are withheld because they quote internal customer tickets.";
  const text = `${body({ appendix: "No code." })}\n\n## Appendix\n\n### Withheld\n\n${ten}`;
  assert.equal(only(run({ text }), "T13.s").length, 1);
});

test("the untouched template, loaded as a Technical report, gives exactly one T13.s finding", () => {
  const template = readFileSync(join(STANDARD_DIR, "templates", "technical-report.md"), "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  const found = only(run({ text: template, files: {} }), "T13.s");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /^the Appendix names no file under evidence\/code\//);
});

test("T13.s leaves a missing Appendix to C-S2", () => {
  assert.deepEqual(only(run({ text: body().replace("## Appendix", "## Notes") }), "T13.s"), []);
});

test("withheldOrCode reads the section it is given, so a Paper's Artefacts section can use it", () => {
  const text = "## Artefacts\n\nThe code is `evidence/code/eval.py`.\n\n## Appendix\n\nNothing.";
  contributionOf({ text }, (c) => {
    assert.equal(withheldOrCode(c, "Artefacts"), true);
    assert.equal(withheldOrCode(c, "Appendix"), false);
    assert.equal(withheldOrCode(c, "Missing section"), false);
  });
});

// ---- through runValidation -------------------------------------------------------------------------

test("through runValidation, a missing baseline run gives one T4.s finding with a fix", () => {
  withDir({ runs: { "treat-01": DEFAULT_RUNS["treat-01"] }, claims: [{ ...GAIN, values: [GAIN.values[1]] }] }, (dir) => {
    const found = only(runValidation(null, { contributionDir: dir, standardDir: STANDARD_DIR }), "T4.s");
    assert.equal(found.length, 1);
    assert.equal(found[0].rule, "typechecks-technical-report");
    assert.match(found[0].message, /role: baseline/);
    assert.ok(found[0].fix.length > 0);
  });
});

test("through runValidation, an Appendix with no code and nothing withheld gives one T13.s finding on its heading", () => {
  withDir({ text: body({ appendix: "Nothing here." }) }, (dir) => {
    const found = only(runValidation(null, { contributionDir: dir, standardDir: STANDARD_DIR }), "T13.s");
    assert.equal(found.length, 1);
    const lines = readFileSync(join(dir, "index.md"), "utf8").split("\n");
    assert.equal(lines[found[0].line - 1], "## Appendix");
  });
});

// A whole Technical report, written to the template's sections, with schema-valid run records: the validator reports nothing.
test("through runValidation, a complete schema-valid Technical report gives no finding at all", () => {
  const frontmatter = {
    id: "cached-retrieval", title: "Caching the retrieval index for support answers", type: "technical-report",
    authors: [{ name: "Eval Author", handle: "eval-author", team: "Model Validation" }],
    category: "rag", tags: ["retrieval"], lifecycle: "published", created: "2026-12-01", updated: "2026-12-01",
    tools: [{ name: "Python", version: "3.12.3" }]
  };
  const text = [
    "## Summary", "", "Accuracy rose from 71.2% with the old pipeline to 78.9% with the cached index. [claim:acc-gain]", "",
    "## Problem", "", "The old pipeline rebuilt its index for every question.", "",
    "## System overview", "", "A retriever reads the cached index and passes passages to the model.", "",
    "## Components", "", "The retriever and the model are listed in the Appendix with their versions.", "",
    "## Evaluation setup", "", "Both pipelines answered the same held-out questions with the same grader.", "",
    "## Results", "", "The cached index answered more questions correctly. [claim:acc-gain]", "",
    "## Cost and latency", "", "We did not measure cost for this report.", "",
    "## Failure cases and limitations", "", "Questions about new products fail until the index is rebuilt.", "",
    "## Lessons", "", "Rebuild the index when the product list changes.", "",
    "## Appendix", "", "The evaluation script is `evidence/code/eval.py`."
  ].join("\n");
  withDir({ frontmatter, text }, (dir) => {
    assert.deepEqual(runValidation(null, { contributionDir: dir, standardDir: STANDARD_DIR }), []);
  });
});
