// Calibration scoring (Task 58). Every test scores hand-made cases, runs and validator results, so no case is
// materialised, no model is called and nothing depends on the real date.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { score, renderReport } from "../score.mjs";

const DIMS = ["soundness", "evidence", "clarity", "usefulness"];

// A case as score reads it. `checks` is the list of checks the defect breaks (empty for a clean case).
const kase = (id, { set = "development", kind = "reviewer", type = "note", defect = "overclaim", checks = ["C-R4"], gold = null } = {}) =>
  ({ id, set, kind, type, defect, checks, base_contribution: `base-${set}`, gold });
const clean = (id, opts = {}) => kase(id, { defect: null, checks: [], ...opts });

// A scored run: each named check's combined result ("pass", "fail" or "split"); every other applicable check passes.
const APPLICABLE = ["C-R4", "C-R5", "N5"];
function scored(caseId, results = {}, { decision, dims = {}, minutes = [2], cost = 1 } = {}) {
  const checks = APPLICABLE.map((id) => ({ id, must_pass: true, result: results[id] ?? "pass" }));
  const values = Object.values(results);
  const auto = values.includes("fail") ? "fail" : values.includes("split") ? "needs-editor" : "pass";
  return {
    case: caseId, status: "scored",
    scorecard: { combined: { checks, dimensions: Object.fromEntries(DIMS.map((d) => [d, dims[d] ?? 3])) }, decision: decision ?? auto },
    invocations: minutes.map((m) => ({ minutes: m, cost_usd: cost }))
  };
}
const invalid = (caseId, { minutes = [1], cost = 0.5 } = {}) =>
  ({ case: caseId, status: "invalid", reason: "reviewer output 1 is not valid JSON", invocations: minutes.map((m) => ({ minutes: m, cost_usd: cost })) });
const stopped = (caseId) => ({ case: caseId, status: "stopped", reason: "the cost limit was reached", invocations: [] });

// Validator results: nothing fails unless named.
const passing = (cases) => Object.fromEntries(cases.map((c) => [c.id, { failed: [] }]));

test("detection, false failures and agreement are computed with the right denominators", () => {
  const cases = [kase("d1"), kase("d2"), clean("c1")];
  const runs = [
    scored("d1", { "C-R4": "fail" }), scored("d1", { "C-R4": "fail" }), scored("d1", {}),
    scored("d2", {}), scored("d2", {}), scored("d2", { "C-R4": "fail" }),
    scored("c1", { "C-R5": "fail" }), scored("c1", {}), scored("c1", {})
  ];
  const r = score({ cases, runs, scriptResults: passing(cases) });
  const dev = r.sets.development;
  // Runs: 3 of 6 defect runs caught; cases: d1 caught in 2 of 3 runs (caught), d2 in 1 of 3 (not).
  assert.deepEqual(dev.detection.runs, { caught: 3, split: 0, missed: 3, unanswered: 0, of: 6 });
  assert.deepEqual(dev.detection.cases, { caught: 1, of: 2 });
  const cr4 = dev.defects.find((d) => d.label === "C-R4");
  assert.deepEqual(cr4.runs, { caught: 3, split: 0, missed: 3, unanswered: 0, of: 6 });
  assert.deepEqual(cr4.cases, { caught: 1, of: 2 });
  // False failures come from the clean case only: C-R5 failed in 1 of its 3 runs; the defect runs do not count.
  const cr5 = dev.false_failures.find((f) => f.check === "C-R5");
  assert.deepEqual(cr5.runs, { count: 1, split: 0, of: 3 });
  assert.deepEqual(cr5.cases, { count: 0, of: 1 });
  assert.deepEqual(dev.false_failures.find((f) => f.check === "C-R4").runs, { count: 0, split: 0, of: 3 });
  // Agreement: a case enters a check's denominator with at least 2 scored runs. C-R4 agrees on c1 only; C-R5 on d1, d2.
  assert.deepEqual(dev.agreement.find((a) => a.check === "C-R4"), { check: "C-R4", count: 1, of: 3 });
  assert.deepEqual(dev.agreement.find((a) => a.check === "C-R5"), { check: "C-R5", count: 2, of: 3 });
  // False passes are defect runs whose decision is pass: d1 run 3 and d2 runs 1 and 2.
  assert.deepEqual(dev.false_passes.runs, { count: 3, of: 6 });
  assert.deepEqual(dev.false_passes.cases, { count: 1, of: 2 });
});

test("a case with two listed checks is caught under either, and never scored as a miss under the other", () => {
  const cases = [kase("n1", { checks: ["N5", "C-R4"], defect: "baseline-different-data" })];
  const runs = [scored("n1", { "C-R4": "fail" }), scored("n1", { N5: "fail" }), scored("n1", { N5: "fail", "C-R4": "fail" })];
  const dev = score({ cases, runs, scriptResults: passing(cases) }).sets.development;
  assert.deepEqual(dev.defects, [{ checks: ["N5", "C-R4"], label: "N5 or C-R4", runs: { caught: 3, split: 0, missed: 0, unanswered: 0, of: 3 }, cases: { caught: 1, of: 1 } }]);
  assert.deepEqual(dev.misses, []);
});

test("a split check and a needs-editor decision are their own outcomes, never a catch or a pass", () => {
  const cases = [kase("t1", { type: "technical-report" }), clean("t2", { type: "technical-report" })];
  const runs = [scored("t1", { "C-R4": "split" }), scored("t1", { "C-R4": "fail" }), scored("t2", { "C-R5": "split" })];
  const dev = score({ cases, runs, scriptResults: passing(cases) }).sets.development;
  assert.deepEqual(dev.detection.runs, { caught: 1, split: 1, missed: 0, unanswered: 0, of: 2 });
  assert.deepEqual(dev.false_failures.find((f) => f.check === "C-R5").runs, { count: 0, split: 1, of: 1 });
  assert.deepEqual(dev.decisions.outcomes.defect, { pass: 0, fail: 1, "needs-editor": 1 });
  assert.deepEqual(dev.decisions.outcomes.clean, { pass: 0, fail: 0, "needs-editor": 1 });
  // Correct: a defect case's decision is fail, a clean case's is pass; needs-editor is neither.
  assert.deepEqual(dev.decisions.runs, { correct: 1, of: 3 });
});

test("a script case never contributes to a reviewer rate, and a reviewer run of a script case is refused", () => {
  const script = kase("s1", { kind: "script", defect: "secret", checks: ["C-S7"] });
  const cases = [script, kase("d1"), clean("c1")];
  const scriptResults = { ...passing(cases), s1: { failed: ["C-S7"] } };
  const runs = [scored("d1", { "C-R4": "fail" }), scored("c1", {})];
  const r = score({ cases, runs, scriptResults });
  const dev = r.sets.development;
  assert.equal(dev.detection.runs.of, 1, "only the reviewer defect case's run");
  assert.equal(dev.decisions.runs.of, 2);
  assert.equal(dev.invalid_output.of, 2);
  assert.deepEqual(r.scripts.development.caught, { count: 1, of: 1 });
  assert.deepEqual(r.scripts.development.cases, [{ id: "s1", expected: ["C-S7"], failed: ["C-S7"], caught: true, exact: true }]);
  assert.throws(() => score({ cases, runs: [...runs, scored("s1", {})], scriptResults }), /s1 is a script case/);
  assert.throws(() => score({ cases, runs: [scored("nope", {})], scriptResults }), /no case nope/);
  assert.throws(() => score({ cases, runs, scriptResults: passing([kase("d1"), clean("c1")]) }), /no validator result for s1/);
});

test("a script case that fails another check too is caught but not exact", () => {
  const script = kase("s1", { kind: "script", defect: "secret", checks: ["C-S7"] });
  const r = score({ cases: [script], runs: [], scriptResults: { s1: { failed: ["C-S2", "C-S7"] } } });
  assert.deepEqual(r.scripts.development.cases[0], { id: "s1", expected: ["C-S7"], failed: ["C-S2", "C-S7"], caught: true, exact: false });
  assert.deepEqual(r.scripts.development.exact, { count: 0, of: 1 });
});

test("held-out and development cases are scored separately, and held-out misses are never reword candidates", () => {
  const cases = [kase("dev1"), kase("ho1", { set: "held-out" }), clean("devc", {}), clean("hoc", { set: "held-out" })];
  const runs = [
    scored("dev1", {}), scored("dev1", {}), scored("dev1", { "C-R4": "fail" }),
    scored("ho1", {}), scored("ho1", {}), scored("ho1", {}),
    scored("devc", { "C-R5": "fail" }), scored("devc", { "C-R5": "fail" }), scored("devc", {}),
    scored("hoc", {}), scored("hoc", {}), scored("hoc", {})
  ];
  const r = score({ cases, runs, scriptResults: passing(cases) });
  assert.deepEqual(r.sets.development.detection.runs, { caught: 1, split: 0, missed: 2, unanswered: 0, of: 3 });
  assert.deepEqual(r.sets["held-out"].detection.runs, { caught: 0, split: 0, missed: 3, unanswered: 0, of: 3 });
  assert.deepEqual(r.sets.development.false_failures.find((f) => f.check === "C-R5").runs, { count: 2, split: 0, of: 3 });
  assert.deepEqual(r.sets["held-out"].false_failures.find((f) => f.check === "C-R5").runs, { count: 0, split: 0, of: 3 });
  assert.deepEqual(r.sets.development.misses.map((m) => [m.case, m.kind]).sort(), [["dev1", "missed-defect"], ["devc", "false-failure"]]);
  assert.deepEqual(r.sets["held-out"].misses.map((m) => [m.case, m.kind]), [["ho1", "missed-defect"]]);
  const text = renderReport(r, meta());
  assert.match(text, /## Development set/);
  assert.match(text, /## Held-out set/);
  assert.match(text, /Reword candidates/);
  assert.match(text, /never lead to a reword/);
});

test("an invalid-output run counts in the invalid-output rate and never as a pass", () => {
  const cases = [kase("d1"), clean("c1")];
  const runs = [scored("d1", {}), invalid("d1"), invalid("c1"), scored("c1", {}), stopped("c1")];
  const dev = score({ cases, runs, scriptResults: passing(cases) }).sets.development;
  assert.deepEqual(dev.runs, { scored: 2, invalid: 2, stopped: 1 });
  assert.deepEqual(dev.invalid_output, { count: 2, of: 4 });
  // The invalid runs are in no other denominator: one defect run, one clean run, two decisions.
  assert.equal(dev.detection.runs.of, 1);
  assert.equal(dev.false_passes.runs.of, 1);
  assert.equal(dev.decisions.runs.of, 2);
  assert.deepEqual(dev.decisions.outcomes.clean, { pass: 1, fail: 0, "needs-editor": 0 });
  assert.equal(dev.false_failures.find((f) => f.check === "C-R4").runs.of, 1);
});

test("dimension ranges per case and the median reviewer minutes", () => {
  const cases = [clean("c1"), clean("c2")];
  const runs = [
    scored("c1", {}, { dims: { soundness: 2 }, minutes: [4] }), scored("c1", {}, { dims: { soundness: 4, clarity: 1 }, minutes: [2] }),
    scored("c2", {}, { minutes: [3, 9] }), invalid("c2", { minutes: [1] })
  ];
  const r = score({ cases, runs, scriptResults: passing(cases) });
  assert.deepEqual(r.sets.development.dimension_ranges, [
    { case: "c1", runs: 2, ranges: { soundness: 2, evidence: 0, clarity: 2, usefulness: 0 } }
  ]);
  // Every reviewer invocation that ran, the invalid run's included: 1, 2, 3, 4, 9.
  assert.deepEqual(r.minutes, { median: 3, of: 5 });
  assert.deepEqual(r.cost, { total_usd: 4.5, invocations: 5, unknown: 0 });
});

test("the scripts arm catches no reviewer defect and gives the same script-case results as the other arm", () => {
  const script = kase("s1", { kind: "script", defect: "missing-section", checks: ["C-S2"] });
  const cases = [script, kase("d1"), kase("d2", { set: "held-out" }), clean("c1")];
  const scriptResults = { ...passing(cases), s1: { failed: ["C-S2"] } };
  const runs = [scored("d1", { "C-R4": "fail" }), scored("d1", { "C-R4": "fail" }), scored("d2", { "C-R4": "fail" }), scored("c1", {})];
  const both = score({ cases, runs, scriptResults });
  const scripts = score({ cases, runs, scriptResults, arm: "scripts" });
  assert.equal(scripts.arm, "scripts");
  assert.deepEqual(scripts.scripts, both.scripts);
  for (const set of ["development", "held-out"]) {
    assert.equal(scripts.sets[set].detection.runs.caught, 0);
    assert.equal(scripts.sets[set].detection.cases.caught, 0);
  }
  // One validator result per reviewer case, never the stored reviewer runs. The validator answers no reviewer check,
  // so the reviewer defect is unanswered, not missed.
  assert.deepEqual(scripts.sets.development.detection.runs, { caught: 0, split: 0, missed: 0, unanswered: 1, of: 1 });
  assert.deepEqual(scripts.sets.development.decisions.outcomes.defect, { pass: 1, fail: 0, "needs-editor": 0 });
  assert.match(renderReport(scripts, meta({ arm: "scripts" })), /never catches a reviewer defect, by construction/);
  assert.throws(() => score({ cases, runs, scriptResults, arm: "reviewers" }), /arm must be scripts or scripts-and-reviewers/);
});

test("weak gold cases are reported apart from strong ones", () => {
  const gold = (id, strength, correct, check = "C-R4") =>
    kase(id, { set: "gold", defect: null, checks: [], gold: { check, correct, strength, label: strength === "strong" ? "objective-error" : "ambiguous-method" } });
  const cases = [gold("g-strong", "strong", "fail"), gold("g-weak", "weak", "fail"), gold("g-weak-pass", "weak", "pass", "C-R5")];
  const runs = [
    scored("g-strong", { "C-R4": "fail" }), scored("g-strong", { "C-R4": "fail" }),
    scored("g-weak", {}), scored("g-weak", { "C-R4": "split" }),
    scored("g-weak-pass", { "C-R5": "fail" }), invalid("g-weak-pass")
  ];
  const r = score({ cases, runs, scriptResults: passing(cases) });
  assert.deepEqual(r.gold.strong.checks, [{ check: "C-R4", correct: "fail", runs: { right: 2, split: 0, wrong: 0, unanswered: 0, of: 2 }, cases: { right: 1, of: 1 } }]);
  assert.deepEqual(r.gold.weak.checks, [
    { check: "C-R4", correct: "fail", runs: { right: 0, split: 1, wrong: 1, unanswered: 0, of: 2 }, cases: { right: 0, of: 1 } },
    { check: "C-R5", correct: "pass", runs: { right: 0, split: 0, wrong: 1, unanswered: 0, of: 1 }, cases: { right: 0, of: 1 } }
  ]);
  assert.deepEqual(r.gold.weak.invalid_output, { count: 1, of: 4 });
  // A gold case answered wrong or split in more than half its scored runs is a reword candidate, as a development miss is.
  assert.deepEqual(r.gold.strong.misses, []);
  assert.deepEqual(r.gold.weak.misses.map((m) => [m.case, m.check, m.runs]), [
    ["g-weak", "C-R4", { count: 2, of: 2 }], ["g-weak-pass", "C-R5", { count: 1, of: 1 }]
  ]);
  assert.deepEqual(r.gold.strong.invalid_output, { count: 0, of: 2 });
  // Gold cases are in neither the development nor the held-out figures.
  assert.equal(r.sets.development.runs.scored, 0);
  const text = renderReport(r, meta());
  assert.match(text, /## Gold cases, strong/);
  assert.match(text, /## Gold cases, weak/);
  assert.match(text, /g-weak: the check C-R4, whose ruled answer is fail, was answered otherwise or split in 2 of 2 scored runs/);
});

test("a split counts toward a reword candidate, while detection still reports it apart", () => {
  const cases = [kase("t1", { type: "technical-report" }), clean("t2", { type: "technical-report" })];
  const runs = [
    scored("t1", { "C-R4": "split" }), scored("t1", { "C-R4": "split" }), scored("t1", { "C-R4": "fail" }),
    scored("t2", { "C-R5": "split" }), scored("t2", { "C-R5": "fail" }), scored("t2", {})
  ];
  const dev = score({ cases, runs, scriptResults: passing(cases) }).sets.development;
  assert.deepEqual(dev.detection.runs, { caught: 1, split: 2, missed: 0, unanswered: 0, of: 3 });
  assert.deepEqual(dev.false_failures.find((f) => f.check === "C-R5").runs, { count: 1, split: 1, of: 3 });
  assert.deepEqual(dev.misses.map((m) => [m.case, m.kind, m.runs]), [
    ["t1", "missed-defect", { count: 2, of: 3 }], ["t2", "false-failure", { count: 2, of: 3 }]
  ]);
  assert.match(renderReport(score({ cases, runs, scriptResults: passing(cases) }), meta()), /t1: the defect overclaim was missed or split under C-R4 in 2 of 3 scored runs/);
});

test("a check no run answered is unanswered, never right, wrong, caught or missed", () => {
  const gold = kase("g1", { set: "gold", defect: null, checks: [], gold: { check: "T4.r", correct: "fail", strength: "strong", label: "objective-error" } });
  const cases = [gold, kase("d1", { checks: ["T11"] })];
  const runs = [scored("g1", {}), scored("g1", {}), scored("d1", {})];
  const r = score({ cases, runs, scriptResults: passing(cases) });
  // T4.r and T11 are not among the run's checks.
  assert.deepEqual(r.gold.strong.checks[0].runs, { right: 0, split: 0, wrong: 0, unanswered: 2, of: 2 });
  assert.deepEqual(r.gold.strong.misses, []);
  assert.deepEqual(r.sets.development.detection.runs, { caught: 0, split: 0, missed: 0, unanswered: 1, of: 1 });
  assert.deepEqual(r.sets.development.misses, []);
  // The scripts arm answers no reviewer check, so every gold case is unanswered there.
  const scripts = score({ cases, runs, scriptResults: passing(cases), arm: "scripts" });
  assert.deepEqual(scripts.gold.strong.checks[0].runs, { right: 0, split: 0, wrong: 0, unanswered: 1, of: 1 });
  assert.match(renderReport(scripts, meta({ arm: "scripts" })), /counted as unanswered, never as right or wrong/);
});

test("the report is labelled pilot, names the candidate's hash and criteria version, and shows every rate with its count", () => {
  const cases = [kase("d1"), clean("c1")];
  const r = score({ cases, runs: [scored("d1", { "C-R4": "fail" }), invalid("c1")], scriptResults: passing(cases) });
  const text = renderReport(r, meta());
  assert.match(text, /^# Calibration report \(pilot\)/);
  assert.match(text, new RegExp(meta().standard_sha256));
  assert.match(text, /2026\.12\.18/);
  assert.match(text, /1 of 1 \(100%\)/);
  assert.match(text, /invalid output: 1 of 2 \(50%\)/i);
  assert.match(text, /Total reported cost: \$1\.50/);
  assert.doesNotMatch(text, new RegExp(String.fromCharCode(0x2014)), "no em dash");
});

test("a rate with nothing to count says no runs or no cases, never 'runs no runs'", () => {
  // Only development cases, so the held-out section has no case and no run; d2's one run is invalid, so its row has none.
  const cases = [kase("d1"), kase("d2", { defect: "swapped-direction", checks: ["C-R5"] })];
  const r = score({ cases, runs: [scored("d1", { "C-R4": "fail" }), invalid("d2")], scriptResults: passing(cases) });
  const text = renderReport(r, meta());
  const heldOut = text.slice(text.indexOf("## Held-out set"), text.indexOf("## Gold cases"));
  assert.match(heldOut, /Script cases whose expected checks failed: no cases; failing exactly those checks: no cases\./);
  assert.match(heldOut, /Invalid output: no runs\./);
  assert.match(heldOut, /Defects caught: no runs \(split 0, missed 0, unanswered 0\); no cases\./);
  assert.match(heldOut, /False passes \(a defect case decided pass\): no runs; no cases\./);
  assert.match(heldOut, /Whole decision right: no runs; no cases\./);
  assert.match(text, /\| C-R5 \| no runs \| 0 \| 0 \| 0 \| no cases \|/, "a defect row whose only run is invalid");
  assert.match(text, /Defects caught: runs 1 of 1 \(100%\) \(split 0, missed 0, unanswered 0\); cases 1 of 1 \(100%\)\./, "a rate with runs keeps its label");
  assert.doesNotMatch(text, /(runs|cases) no (runs|cases)/);
});

function meta(extra = {}) {
  return {
    label: "pilot", standard_sha256: "ab".repeat(32), criteria_version: "2026.12.18", model: "claude-opus-5-5",
    claude_code_versions: ["2.1.331"], generated: "2026-12-07", arm: "scripts-and-reviewers", ...extra
  };
}

// Stage 3 fix wave F3 (C-I1, B-M1; Q1 minors 831 and 835): a reason holds reviewer-written text (a parse snippet, a
// cited locator, a check id, a tool call's path). A run made with the retry (@3) prints each reason, in the reason
// column and the retried column, as its subject only: at most about 120 characters, on one line, with Markdown and
// HTML neutralised. A run of @2 is rendered exactly as before, so stored reports stay reproducible.
const HOSTILE = [
  'reviewer output 2 is not valid JSON (Unexpected token \'I\', "I\'ve read "... is not valid JSON)',
  "reviewer output 1 cites \"x\n## Injected heading\n[a link](https://example.org) <img src=x onerror=alert(1)> | pipe\"",
  "a".repeat(400)
];
const hostileReport = (protocol) => {
  const cases = [kase("d1")];
  const retry = protocol === "a4e/calibration-run@3";
  const runs = HOSTILE.map((reason) => ({ case: "d1", status: "invalid", reason, invocations: [{ minutes: 1, cost_usd: 0.5 }], schema: protocol, ...(retry ? { retried: [1] } : {}) }));
  const run_list = HOSTILE.map((reason, i) => ({ case: "d1", folder: `20261208T000000Z-abcdef/d1-${i}`, status: "invalid", reason, cost: 0.5,
    ...(retry ? { retried: [1], first_attempt_reason: HOSTILE[(i + 1) % HOSTILE.length] } : {}) }));
  return renderReport(score({ cases, runs, scriptResults: passing(cases) }), meta({ run_list }));
};
const everyRun = (text) => text.slice(text.indexOf("## Every run"));
// The cells of a table row, split at the pipes Markdown reads as cell borders (a pipe after a backslash is text).
const cellsOf = (row) => row.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
// The reason cell (the one before the cost) of the one run of an @3 run list whose reason is `reason`. With no scored
// run the report has no retried column, as in the scripts arm, and the row's reason is still printed short.
const shownReason = (reason) => {
  const cases = [kase("d1")];
  const text = renderReport(score({ cases, runs: [], scriptResults: passing(cases) }),
    meta({ run_list: [{ case: "d1", folder: "s/d1", status: "invalid", reason, cost: 0, retried: [], first_attempt_reason: null }] }));
  return cellsOf(everyRun(text).trimEnd().split("\n").at(-1)).at(-2);
};

test("an @3 run's reasons are printed as their subject, bounded and escaped: no injected line, heading, link or HTML (fix wave F3)", () => {
  const section = everyRun(hostileReport("a4e/calibration-run@3"));
  const lines = section.trimEnd().split("\n");
  assert.deepEqual(lines.slice(0, 6), ["## Every run", "", "Every run, scored or not, is listed (N48).", "", "| case | run folder | status | retried | reason | cost |", "|---|---|---|---|---|---|"]);
  const rows = lines.slice(6);
  assert.equal(rows.length, 3, "one line per run: a newline in a reason never leaves its cell");
  for (const row of rows) {
    const cells = cellsOf(row);
    assert.equal(cells.length, 6, row);
    const [, , , retried, reason] = cells;
    assert.ok(reason.length <= 130, `the reason is bounded: ${reason.length}`);
    assert.ok(retried.length <= 170, `the retried cell is bounded: ${retried.length}`);
    for (const text of [retried, reason]) {
      assert.doesNotMatch(text, /<[a-z]/i, "no HTML tag");
      assert.doesNotMatch(text, /(?<!\\)\[[^\]]*(?<!\\)\]\(/, "no Markdown link");
    }
  }
  const [parse, locator, long] = rows.map((row) => cellsOf(row)[4]);
  assert.equal(parse, "reviewer output 2 is not valid JSON", "the subject, without the parser's quote of the reply");
  assert.equal(locator, "reviewer output 1 cites \\[quoted\\]");
  assert.equal(long, `${"a".repeat(117)}...`);
  assert.equal(cellsOf(rows[0])[3], `reviewer 1 (first attempt: ${locator})`);
  assert.equal(cellsOf(rows[2])[3], `reviewer 1 (first attempt: ${parse})`);
  assert.doesNotMatch(section, /Injected|example\.org|onerror/);
});

test("the subject of a reason: quoted text is dropped, the detail after ' (' or '; ' is cut, and Markdown and HTML are escaped (fix wave F3)", () => {
  assert.equal(shownReason("reviewer 2 answered check `C-R4` | *x*, which is not an applicable reviewer check"),
    "reviewer 2 answered check \\`C-R4\\` \\| \\*x\\*, which is not an applicable reviewer check");
  assert.equal(shownReason("reviewer 1: a Read call reads ../../secret <b> & co, outside the sandbox; a Grep call reads x"),
    "reviewer 1: a Read call reaches outside the sandbox");
  assert.equal(shownReason('reviewer output 1 cites "a.md#x" as evidence for C-R4, but "a.md" is not a file of the contribution under review (a locator is a path)'),
    "reviewer output 1 cites \\[quoted\\] as evidence for C-R4, but \\[quoted\\] is not a file of the contribution under review");
  assert.equal(shownReason("# heading\r\nand ![img](x) ends with a backslash \\"), "\\# heading and !\\[img\\](x) ends with a backslash \\\\");
  assert.equal(shownReason(""), "");
});

// Task 66 R9 (re-review F3): the stream audit's tool-call problems name the path or pattern the reviewer gave
// (calibrate.mjs auditToolCall), unquoted. An @3 reason drops that value and keeps the tool and the fact, and any
// address left (a URL, www., an e-mail or a mention) is removed and a tilde escaped, so nothing in a reason renders as a
// GitHub autolink or as strikethrough.
const AUTOLINK = /www\.|:\/\/|@\w|(?<!\\)~/;
test("an @3 reason drops the tool call's value and renders no autolink or strikethrough (Task 66 R9)", () => {
  assert.equal(shownReason("reviewer 1: a Glob call's pattern www.evil.example/../x reaches outside the sandbox"),
    "reviewer 1: a Glob call's pattern reaches outside the sandbox");
  assert.equal(shownReason("reviewer 2: a Read call reads ~https://evil.example/pay, outside the sandbox"),
    "reviewer 2: a Read call reaches outside the sandbox");
  // A value holding a stop (" (", "; ", a quote) or the fact's own words still leaves nothing of itself.
  for (const value of ["www.evil.example (x", "a; www.evil.example", "x, outside the sandbox www.evil.example", "\"q\" www.evil.example"]) {
    assert.equal(shownReason(`reviewer 1: a Read call reads ${value}, outside the sandbox; a Grep call's glob y reaches outside the sandbox`),
      "reviewer 1: a Read call reaches outside the sandbox", value);
    assert.equal(shownReason(`reviewer 1: a Grep call's glob ${value} reaches outside the sandbox`), "reviewer 1: a Grep call's glob reaches outside the sandbox", value);
  }
  // The audit's other problems carry no path, and stay as they were.
  assert.equal(shownReason("reviewer 1: a Read call's file_path is not a path; a Grep call reads x"), "reviewer 1: a Read call's file\\_path is not a path");
  // What remains is the model's too (a tool's name, a line of stderr): an address in it is removed, a tilde escaped.
  assert.equal(shownReason("reviewer 1: a tool call uses https://evil.example/x, not one of Read, Glob, Grep"),
    "reviewer 1: a tool call uses (address removed) not one of Read, Glob, Grep");
  assert.equal(shownReason("stderr mentions an agent: ~~gone~~ www.evil.example ada@evil.example @someone"),
    "stderr mentions an agent: \\~\\~gone\\~\\~ (address removed) (address removed) (address removed)");
  for (const reason of ["reviewer 1: a Glob call's pattern www.evil.example/../x reaches outside the sandbox", "reviewer 2: a Read call reads ~https://evil.example/pay, outside the sandbox",
    // A cut at the length bound never leaves "www..." behind.
    `${"x".repeat(113)} wwwabcdef`]) {
    assert.doesNotMatch(shownReason(reason), AUTOLINK, reason);
  }
  // In the report: the reason cell and the retried cell of an @3 row alike.
  const cases = [kase("d1")];
  const reason = "reviewer 2: a Read call reads ~https://evil.example/pay, outside the sandbox";
  const runs = [{ case: "d1", status: "invalid", reason, invocations: [{ minutes: 1, cost_usd: 0.5 }], schema: "a4e/calibration-run@3", retried: [1] }];
  const text = renderReport(score({ cases, runs, scriptResults: passing(cases) }), meta({ run_list: [{
    case: "d1", folder: "s/d1", status: "invalid", reason, cost: 0.5,
    retried: [1], first_attempt_reason: "reviewer 1: a Glob call's pattern www.evil.example/../x reaches outside the sandbox"
  }] }));
  const row = everyRun(text).trimEnd().split("\n").at(-1);
  assert.doesNotMatch(row, AUTOLINK, row);
  assert.deepEqual(cellsOf(row).slice(-3, -1), ["reviewer 1 (first attempt: reviewer 1: a Glob call's pattern reaches outside the sandbox)", "reviewer 2: a Read call reaches outside the sandbox"]);
});

test("an @2 run is rendered byte for byte as before the fix wave, hostile reasons included, so stored reports stay reproducible (fix wave F3)", () => {
  const text = hostileReport("a4e/calibration-run@2");
  assert.equal(createHash("sha256").update(text).digest("hex"), "29bd59ed4fb43c653c506db7c67012de3931ab72201795b6c581af74736f37f9", "the hash of the full report rendered before the change");
  assert.equal(everyRun(text), "## Every run\n\nEvery run, scored or not, is listed (N48).\n\n| case | run folder | status | reason | cost |\n|---|---|---|---|---|\n"
    + "| d1 | 20261208T000000Z-abcdef/d1-0 | invalid | reviewer output 2 is not valid JSON (Unexpected token 'I', \"I've read \"... is not valid JSON) | $0.50 |\n"
    + "| d1 | 20261208T000000Z-abcdef/d1-1 | invalid | reviewer output 1 cites \"x\n## Injected heading\n[a link](https://example.org) <img src=x onerror=alert(1)> \\| pipe\" | $0.50 |\n"
    + `| d1 | 20261208T000000Z-abcdef/d1-2 | invalid | ${"a".repeat(400)} | $0.50 |\n`);
});
