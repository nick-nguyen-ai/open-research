import { test } from "node:test";
import assert from "node:assert/strict";
import { combine, evaluate, validateAnswers, ReviewOutputError } from "../src/combine.js";
import { applicableChecks, loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);
const note = standard.types.note;
const DIMS = ["soundness", "evidence", "clarity", "usefulness"];

const applicableFor = (frontmatter = { type: "note" }) => applicableChecks(standard, frontmatter);
const reviewerChecks = (applicable) => applicable.filter((c) => c.kind !== "script");
const answer = (id, pass = true) => ({
  id, interpretation: "How this check reads here", expects: "what it expects", shows: "what it shows", pass, evidence: ["index.md:1"],
  ...(pass ? {} : { what: `${id} what`, where: `${id} where`, fix: `${id} fix` })
});
const scores = (value = 3, overrides = {}) =>
  Object.fromEntries(DIMS.map((d) => [d, { score: overrides[d] ?? value, rationale: `${d} rationale text`, improvement: `${d} improvement text` }]));
// failing: ids that fail. Returns a reviewer numbered n answering every reviewer check.
const reviewer = (applicable, { n = 1, failing = [], dims = scores() } = {}) => ({
  n, checks: reviewerChecks(applicable).map((c) => answer(c.id, !failing.includes(c.id))), dimensions: dims, summary: "summary"
});
const withMinimums = (reviewers, minimums) => ({ ...note, reviewers, dimension_minimums: minimums });
const MINS = { soundness: 3, evidence: 3, clarity: 2, usefulness: 2 };

test("one reviewer passing every check gives pass", () => {
  const a = applicableFor();
  const result = combine(note, a, [reviewer(a)]);
  assert.equal(result.decision, "pass");
  assert.deepEqual(result.failed, []);
  assert.deepEqual(result.dimensions, { soundness: 3, evidence: 3, clarity: 3, usefulness: 3 });
  assert.deepEqual(result.checks.map((c) => c.id), reviewerChecks(a).map((c) => c.id));
  assert.ok(result.checks.every((c) => c.result === "pass"));
});

test("one failing must-pass check gives fail with that check's what, where and fix", () => {
  const a = applicableFor();
  const result = combine(note, a, [reviewer(a, { failing: ["N2"] })]);
  assert.equal(result.decision, "fail");
  assert.deepEqual(result.failed, [{ id: "N2", kind: "check", what: "N2 what", where: "N2 where", fix: "N2 fix" }]);
  assert.equal(result.checks.find((c) => c.id === "N2").result, "fail");
});

test("script checks are never answered by a reviewer and not listed in the result", () => {
  const a = applicableFor();
  const result = combine(note, a, [reviewer(a)]);
  assert.ok(!result.checks.some((c) => c.id === "N1.s"));
  assert.throws(() => validateAnswers(a, [{ ...reviewer(a), checks: [...reviewer(a).checks, answer("N1.s")] }], 1), ReviewOutputError);
});

test("duplicate reviewer indices are rejected", () => {
  const a = applicableFor();
  assert.throws(() => validateAnswers(a, [reviewer(a), reviewer(a)], 2), (e) => e instanceof ReviewOutputError && /duplicated/.test(e.message));
});

test("reviewer numbered 2 alone is rejected", () => {
  const a = applicableFor();
  assert.throws(() => validateAnswers(a, [reviewer(a, { n: 2 })], 1), (e) => e instanceof ReviewOutputError && /1 to n/.test(e.message));
});

test("a reviewer count that differs from the expected count is rejected", () => {
  const a = applicableFor();
  assert.throws(() => validateAnswers(a, [reviewer(a)], 2), /expected 2 reviewers, got 1/);
});

test("a duplicate check answer is rejected", () => {
  const a = applicableFor();
  const r = reviewer(a);
  r.checks.push(answer("N2"));
  assert.throws(() => combine(note, a, [r]), /answered check N2 twice/);
});

test("an extra check answer is rejected", () => {
  const a = applicableFor();
  const r = reviewer(a);
  r.checks.push(answer("N9"));
  assert.throws(() => combine(note, a, [r]), /N9, which is not an applicable reviewer check/);
});

test("a missing check answer is rejected", () => {
  const a = applicableFor();
  const r = reviewer(a);
  r.checks = r.checks.filter((c) => c.id !== "N4");
  assert.throws(() => combine(note, a, [r]), /did not answer check N4/);
});

test("a missing dimension is rejected", () => {
  const a = applicableFor();
  const r = reviewer(a);
  delete r.dimensions.clarity;
  assert.throws(() => combine(note, a, [r]), /did not score dimension clarity/);
});

test("a failing advisory check leaves pass", () => {
  // The shipped Note has no advisory reviewer check, so the test adds one to the applicable list.
  const a = [...applicableFor(), { id: "X1", kind: "reviewer", text: "An advisory check", must_pass: false }];
  const result = combine(note, a, [reviewer(a, { failing: ["X1"] })]);
  assert.equal(result.decision, "pass");
  assert.deepEqual(result.failed, []);
  assert.equal(result.checks.find((c) => c.id === "X1").result, "fail");
});

test("a Note without compares_items needs no N5 answer and one for N5 is rejected", () => {
  const a = applicableFor({ type: "note" });
  assert.ok(!a.some((c) => c.id === "N5"));
  assert.doesNotThrow(() => combine(note, a, [reviewer(a)]));
  const r = reviewer(a);
  r.checks.push(answer("N5"));
  assert.throws(() => combine(note, a, [r]), /N5, which is not an applicable reviewer check/);
  const withN5 = applicableFor({ type: "note", compares_items: true });
  assert.ok(withN5.some((c) => c.id === "N5"));
  assert.throws(() => combine(note, withN5, [reviewer(a)]), /did not answer check N5/);
});

test("a dimension failure without a check failure is listed as kind dimension", () => {
  const a = applicableFor();
  const type = withMinimums(1, MINS);
  const result = combine(type, a, [reviewer(a, { dims: scores(3, { usefulness: 1 }) })]);
  assert.equal(result.decision, "fail");
  assert.equal(result.failed.length, 1);
  const [f] = result.failed;
  assert.deepEqual([f.id, f.kind, f.fix], ["usefulness", "dimension", "usefulness improvement text"]);
  assert.match(f.what, /usefulness rationale text/);
  assert.ok(f.where.length > 0);
});

test("a null minimum for one dimension means no minimum for it", () => {
  const a = applicableFor();
  const type = withMinimums(1, { ...MINS, usefulness: null });
  assert.equal(combine(type, a, [reviewer(a, { dims: scores(3, { usefulness: 1 }) })]).decision, "pass");
});

test("a Note has no minimums, so a score of 1 does not fail it", () => {
  const a = applicableFor();
  assert.equal(note.dimension_minimums, null);
  assert.equal(combine(note, a, [reviewer(a, { dims: scores(1) })]).decision, "pass");
});

test("combining more than one reviewer is not available yet", () => {
  const a = applicableFor();
  const type = withMinimums(2, MINS);
  assert.throws(() => combine(type, a, [reviewer(a, { n: 1 }), reviewer(a, { n: 2 })]), (e) =>
    e instanceof ReviewOutputError && e.message === "combining 2 reviewers is not available yet");
  assert.throws(() => combine(withMinimums(3, MINS), a, [reviewer(a)]), /expected 3 reviewers, got 1/);
});

test("evaluate accepts one reviewer for a test type configured with 2 reviewers and minimums, and lists a usefulness of 1 as a failed dimension", () => {
  const a = applicableFor();
  const type = withMinimums(2, MINS);
  const result = evaluate(type, a, reviewer(a, { dims: scores(3, { usefulness: 1 }) }));
  assert.deepEqual(result.failed.map((f) => [f.id, f.kind]), [["usefulness", "dimension"]]);
  assert.equal(result.dimensions.usefulness, 1);
  assert.equal(result.ready_by_checks, true);
});

test("evaluate accepts one reviewer for a test type configured with 3 reviewers", () => {
  const a = applicableFor();
  assert.doesNotThrow(() => evaluate(withMinimums(3, MINS), a, reviewer(a)));
});

test("evaluate rejects two reviewers", () => {
  const a = applicableFor();
  assert.throws(() => evaluate(note, a, [reviewer(a, { n: 1 }), reviewer(a, { n: 2 })]), ReviewOutputError);
});

test("evaluate reports a failing must-pass check and ready_by_checks false", () => {
  const a = applicableFor();
  const result = evaluate(note, a, reviewer(a, { failing: ["N4"] }));
  assert.equal(result.ready_by_checks, false);
  assert.deepEqual(result.failed.map((f) => f.id), ["N4"]);
});

test("evaluate's result has no decision field", () => {
  const a = applicableFor();
  const result = evaluate(note, a, reviewer(a));
  assert.ok(!("decision" in result));
  assert.deepEqual(Object.keys(result).sort(), ["checks", "dimensions", "failed", "ready_by_checks"]);
});

test("a reviewer number that is not an integer is rejected", () => {
  const a = applicableFor();
  assert.throws(() => validateAnswers(a, [reviewer(a, { n: "1" })], 1), (e) => e instanceof ReviewOutputError && /not integers/.test(e.message));
  assert.throws(() => validateAnswers(a, [reviewer(a, { n: 1.5 })], 1), ReviewOutputError);
});

test("a pass value that is not a boolean is rejected, naming the reviewer and the check", () => {
  const a = applicableFor();
  for (const bad of ["false", "true", 0, 1, null]) {
    const r = reviewer(a);
    r.checks[0] = { ...r.checks[0], pass: bad };
    assert.throws(
      () => combine(note, a, [r]),
      (e) => e instanceof ReviewOutputError && e.message.includes("reviewer 1") && e.message.includes(r.checks[0].id) && /true or false/.test(e.message),
      `pass ${JSON.stringify(bad)}`
    );
  }
});

test("a failing answer without a non-empty what, where or fix is rejected, naming the reviewer and the check", () => {
  const a = applicableFor();
  for (const field of ["what", "where", "fix"]) {
    for (const bad of [undefined, "", "  ", 3]) {
      const r = reviewer(a, { failing: ["N2"] });
      const i = r.checks.findIndex((c) => c.id === "N2");
      r.checks[i] = { ...r.checks[i], [field]: bad };
      assert.throws(
        () => validateAnswers(a, [r], 1),
        (e) => e instanceof ReviewOutputError && e.message.includes("reviewer 1") && e.message.includes("N2") && e.message.includes(field),
        `${field} ${JSON.stringify(bad)}`
      );
    }
  }
});
