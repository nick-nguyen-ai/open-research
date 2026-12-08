import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { combine, dimensionsBlock, effective, evaluate, validateAnswers, ReviewOutputError } from "../src/combine.js";
import { getValidator } from "../src/schemas.js";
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

test("combining 3 reviewers is not available yet", () => {
  const a = applicableFor();
  const type = withMinimums(3, MINS);
  assert.throws(() => combine(type, a, [reviewer(a, { n: 1 }), reviewer(a, { n: 2 }), reviewer(a, { n: 3 })]), (e) =>
    e instanceof ReviewOutputError && e.message === "combining 3 reviewers is not available yet");
  assert.throws(() => combine(type, a, [reviewer(a)]), /expected 3 reviewers, got 1/);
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

// Two reviewers (Task 50, spec 6.3) and the effective decision (spec 5.5, 6.2, 6.5; B03, m03, N58).

const tr = standard.types["technical-report"];
const trApplicable = applicableChecks(standard, { type: "technical-report" });
// Scores whose rationale and improvement name the reviewer, so a test can tell whose text a failed dimension carries.
const scoresOf = (n, value = 3, overrides = {}) =>
  Object.fromEntries(DIMS.map((d) => [d, { score: overrides[d] ?? value, rationale: `${d} rationale of reviewer ${n}`, improvement: `${d} improvement of reviewer ${n}` }]));
// A reviewer whose failing answers name the reviewer in what, where and fix.
const trReviewer = (n, { failing = [], dims = {} } = {}) => ({
  n,
  checks: reviewerChecks(trApplicable).map((c) => {
    const a = answer(c.id, !failing.includes(c.id));
    return a.pass ? a : { ...a, what: `${c.id} what of reviewer ${n}`, where: `${c.id} where of reviewer ${n}`, fix: `${c.id} fix of reviewer ${n}` };
  }),
  dimensions: scoresOf(n, 3, dims),
  summary: "summary"
});
// The scorecard's own fields that effective reads: combine's result in the shape a scorecard stores it.
const scorecardOf = (r) => ({ combined: { checks: r.checks, dimensions: r.dimensions }, failed: r.failed, decision: r.decision });

const FP = `v1:${"b".repeat(64)}`;
const validRuling = getValidator("ruling");
// A loaded ruling, as loadContent gives it ({ file, seq, data }), whose data passes the ruling schema. The caller of
// effective passes only active bound rulings whose scorecard and fingerprint match the scorecard (Task 51).
const ruling = (seq, item, decision, extra = {}) => {
  const data = {
    contribution: "tr-a", scorecard: "reviews/round-01.json", fingerprint: FP, role: "author", round: 1,
    item, trigger: "appeal", decision, reason: "The editor read the evidence for this item and explains the ruling here.",
    editor: { handle: "editor-one", name: "Editor One", kind: "person" }, date: "2026-12-07", ...extra
  };
  assert.ok(validRuling(data), `the test ruling is schema-valid: ${JSON.stringify(validRuling.errors)}`);
  return { file: `/content/records/rulings/tr-a--${String(seq).padStart(3, "0")}.yaml`, seq, data };
};
const itemOf = (result, id) => result.items.find((i) => i.id === id);
const deepFreeze = (value) => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
};

test("2 reviewers disagreeing give needs-editor", () => {
  const result = combine(tr, trApplicable, [trReviewer(1, { failing: ["T5"] }), trReviewer(2)]);
  assert.equal(result.decision, "needs-editor");
  assert.equal(result.checks.find((c) => c.id === "T5").result, "split");
  assert.ok(result.checks.filter((c) => c.id !== "T5").every((c) => c.result === "pass"));
  assert.deepEqual(result.dimensions, { soundness: 3, evidence: 3, clarity: 3, usefulness: 3 });
  assert.deepEqual(result.checks.map((c) => c.id), reviewerChecks(trApplicable).map((c) => c.id));
});

test("2 reviewers disagreeing on a must-pass check: failed does not list it and the decision is needs-editor", () => {
  const result = combine(tr, trApplicable, [trReviewer(1), trReviewer(2, { failing: ["T2"] })]);
  assert.equal(tr.checks.find((c) => c.id === "T2").must_pass, true);
  assert.deepEqual(result.failed, []);
  assert.equal(result.decision, "needs-editor");
  assert.deepEqual(result.checks.find((c) => c.id === "T2"), { id: "T2", must_pass: true, result: "split" });
});

test("2 reviewers both passing give pass, both failing give fail with reviewer 1's what, where and fix", () => {
  assert.equal(combine(tr, trApplicable, [trReviewer(1), trReviewer(2)]).decision, "pass");
  const result = combine(tr, trApplicable, [trReviewer(1, { failing: ["T3"] }), trReviewer(2, { failing: ["T3"] })]);
  assert.equal(result.decision, "fail");
  assert.equal(result.checks.find((c) => c.id === "T3").result, "fail");
  assert.deepEqual(result.failed, [{ id: "T3", kind: "check", what: "T3 what of reviewer 1", where: "T3 where of reviewer 1", fix: "T3 fix of reviewer 1" }]);
});

test("a split check and a check both reviewers fail give fail, listing only the failed one", () => {
  const result = combine(tr, trApplicable, [trReviewer(1, { failing: ["T3", "T5"] }), trReviewer(2, { failing: ["T3"] })]);
  assert.equal(result.decision, "fail");
  assert.deepEqual(result.failed.map((f) => f.id), ["T3"]);
  assert.equal(result.checks.find((c) => c.id === "T5").result, "split");
});

test("an advisory check split between 2 reviewers leaves pass", () => {
  const a = [...trApplicable, { id: "X1", kind: "reviewer", text: "An advisory check", must_pass: false }];
  const r = (n, failing = []) => ({ n, checks: reviewerChecks(a).map((c) => answer(c.id, !failing.includes(c.id))), dimensions: scoresOf(n), summary: "summary" });
  const result = combine(tr, a, [r(1, ["X1"]), r(2)]);
  assert.equal(result.checks.find((c) => c.id === "X1").result, "split");
  assert.equal(result.decision, "pass");
});

test("a Technical report with Soundness 2 and 3 takes 2 and fails", () => {
  assert.equal(tr.dimension_minimums.soundness, 3);
  const result = combine(tr, trApplicable, [trReviewer(1), trReviewer(2, { dims: { soundness: 2 } })]);
  assert.equal(result.dimensions.soundness, 2);
  assert.equal(result.decision, "fail");
  assert.deepEqual(result.failed, [{
    id: "soundness", kind: "dimension",
    what: "soundness scored 2, below the minimum of 3: soundness rationale of reviewer 2",
    where: "the contribution as a whole (dimension soundness)",
    fix: "soundness improvement of reviewer 2"
  }]);
});

test("a failed dimension with equal scores takes the lower-numbered reviewer's text", () => {
  const result = combine(tr, trApplicable, [trReviewer(2, { dims: { evidence: 2 } }), trReviewer(1, { dims: { evidence: 2 } })]);
  assert.deepEqual(result.failed.map((f) => [f.id, f.fix]), [["evidence", "evidence improvement of reviewer 1"]]);
});

test("the order the reviewers are listed in does not change the result", () => {
  const one = trReviewer(1, { failing: ["T3", "T5"], dims: { clarity: 1 } });
  const two = trReviewer(2, { failing: ["T3", "T9"], dims: { clarity: 1, evidence: 2 } });
  assert.deepEqual(combine(tr, trApplicable, [two, one]), combine(tr, trApplicable, [one, two]));
  const result = combine(tr, trApplicable, [two, one]);
  assert.deepEqual(result.failed.map((f) => [f.id, f.kind]), [["T3", "check"], ["evidence", "dimension"], ["clarity", "dimension"]]);
  assert.equal(result.failed[0].what, "T3 what of reviewer 1");
});

test("combine does not change the reviewers it is given", () => {
  const reviewers = deepFreeze([trReviewer(2, { failing: ["T3"] }), trReviewer(1, { dims: { soundness: 1 } })]);
  const before = structuredClone(reviewers);
  combine(tr, trApplicable, reviewers);
  assert.deepEqual(reviewers, before);
});

test("the same with a pass ruling gives effective pass and the original stays needs-editor", () => {
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1, { failing: ["T5"] }), trReviewer(2)]));
  const result = effective(original, [ruling(1, "T5", "pass", { trigger: "reviewer-split" })], { blocksOnDimensions: true });
  assert.equal(original.decision, "needs-editor");
  assert.equal(result.decision, "pass");
  assert.deepEqual(itemOf(result, "T5"), { id: "T5", kind: "check", original: "split", effective: "pass", ruling: "tr-a--001" });
});

test("a pass ruling on soundness lifts that failure", () => {
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1), trReviewer(2, { dims: { soundness: 2 } })]));
  assert.equal(original.decision, "fail");
  assert.equal(effective(original, [], { blocksOnDimensions: true }).decision, "fail");
  const result = effective(original, [ruling(1, "soundness", "pass")], { blocksOnDimensions: true });
  assert.equal(result.decision, "pass");
  assert.deepEqual(itemOf(result, "soundness"), { id: "soundness", kind: "dimension", original: "fail", effective: "pass", ruling: "tr-a--001" });
});

test("a fail ruling on a passed dimension makes the effective decision fail (N58)", () => {
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1), trReviewer(2)]));
  assert.equal(original.decision, "pass");
  const result = effective(original, [ruling(1, "clarity", "fail")], { blocksOnDimensions: true });
  assert.equal(result.decision, "fail");
  assert.deepEqual(itemOf(result, "clarity"), { id: "clarity", kind: "dimension", original: "pass", effective: "fail", ruling: "tr-a--001" });
});

test("a later editor accepts every failed item: original unchanged, effective pass", () => {
  const original = scorecardOf(combine(tr, trApplicable, [
    trReviewer(1, { failing: ["T3", "T5"], dims: { evidence: 2 } }),
    trReviewer(2, { failing: ["T3", "T9"], dims: { usefulness: 1 } })
  ]));
  const before = structuredClone(original);
  assert.equal(original.decision, "fail");
  assert.deepEqual(original.failed.map((f) => f.id), ["T3", "evidence", "usefulness"]);
  const rulings = ["T3", "T5", "T9", "evidence", "usefulness"].map((item, i) => ruling(i + 1, item, "pass"));
  const result = effective(original, rulings, { blocksOnDimensions: true });
  assert.equal(result.decision, "pass");
  assert.deepEqual(original, before);
  assert.equal(original.decision, "fail");
  assert.deepEqual(result.items.filter((i) => i.original !== "pass").map((i) => [i.id, i.original, i.effective]),
    [["T3", "fail", "pass"], ["T5", "split", "pass"], ["T9", "split", "pass"], ["evidence", "fail", "pass"], ["usefulness", "fail", "pass"]]);
});

test("a fail ruling on a split gives fail", () => {
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1, { failing: ["T5"] }), trReviewer(2)]));
  const result = effective(original, [ruling(1, "T5", "fail", { trigger: "reviewer-split" })], { blocksOnDimensions: true });
  assert.equal(result.decision, "fail");
  assert.deepEqual(itemOf(result, "T5"), { id: "T5", kind: "check", original: "split", effective: "fail", ruling: "tr-a--001" });
});

test("a confirmed discrepancy fail ruling on a passed check gives effective fail", () => {
  // A unit test of effective only. Task 49's records rule refuses every discrepancy ruling until Stage 5, because no
  // discrepancy file can exist yet (owner decision 25), so content cannot reach this path in Stage 3.
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1), trReviewer(2)]));
  const discrepancy = ruling(1, "T8", "fail", {
    trigger: "discrepancy", reported_by: "re-runner", discrepancy: "content/records/discrepancies/tr-a--re-runner--1.yaml", confirms_discrepancy: true
  });
  const result = effective(original, [discrepancy], { blocksOnDimensions: true });
  assert.equal(result.decision, "fail");
  assert.deepEqual(itemOf(result, "T8"), { id: "T8", kind: "check", original: "pass", effective: "fail", ruling: "tr-a--001" });
});

test("effective does not mutate its input", () => {
  const original = deepFreeze(scorecardOf(combine(tr, trApplicable, [trReviewer(1, { failing: ["T5"] }), trReviewer(2, { dims: { soundness: 2 } })])));
  const rulings = deepFreeze([ruling(1, "T5", "pass", { trigger: "reviewer-split" }), ruling(2, "soundness", "pass")]);
  const before = structuredClone({ original, rulings });
  const result = effective(original, rulings, { blocksOnDimensions: true });
  assert.equal(result.decision, "pass");
  assert.deepEqual({ original, rulings }, before);
});

test("with no rulings the effective decision is the original decision", () => {
  const cases = [
    [tr, trApplicable, [trReviewer(1), trReviewer(2)], true],
    [tr, trApplicable, [trReviewer(1, { failing: ["T5"] }), trReviewer(2)], true],
    [tr, trApplicable, [trReviewer(1, { failing: ["T3"] }), trReviewer(2, { failing: ["T3"] })], true],
    [tr, trApplicable, [trReviewer(1), trReviewer(2, { dims: { clarity: 1 } })], true],
    [note, applicableFor(), [reviewer(applicableFor())], false],
    [note, applicableFor(), [reviewer(applicableFor(), { failing: ["N2"] })], false]
  ];
  for (const [type, a, reviewers, blocksOnDimensions] of cases) {
    const original = scorecardOf(combine(type, a, reviewers));
    assert.equal(effective(original, [], { blocksOnDimensions }).decision, original.decision);
  }
});

test("effective lists every check, and the dimensions only when they block", () => {
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1), trReviewer(2)]));
  const ids = reviewerChecks(trApplicable).map((c) => c.id);
  assert.deepEqual(effective(original, [], { blocksOnDimensions: true }).items.map((i) => [i.id, i.kind]),
    [...ids.map((id) => [id, "check"]), ...DIMS.map((d) => [d, "dimension"])]);
  const noteOriginal = scorecardOf(combine(note, applicableFor(), [reviewer(applicableFor())]));
  const result = effective(noteOriginal, [ruling(1, "clarity", "fail")], { blocksOnDimensions: false });
  assert.ok(result.items.every((i) => i.kind === "check"));
  assert.equal(result.decision, "pass");
  assert.ok(result.items.every((i) => !("ruling" in i)), "an item with no ruling has no ruling field");
});

test("effective needs blocksOnDimensions as true or false", () => {
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1), trReviewer(2)]));
  for (const bad of [undefined, {}, { blocksOnDimensions: "true" }, { blocksOnDimensions: 1 }]) {
    assert.throws(() => effective(original, [], bad), TypeError, JSON.stringify(bad));
  }
});

test("effective throws when blocksOnDimensions is false but the scorecard failed a dimension", () => {
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1), trReviewer(2, { dims: { soundness: 2 } })]));
  assert.deepEqual(original.failed.map((f) => f.kind), ["dimension"]);
  assert.throws(() => effective(original, [], { blocksOnDimensions: false }), (e) => e instanceof TypeError && /soundness/.test(e.message));
  assert.equal(effective(original, [], { blocksOnDimensions: true }).decision, "fail");
});

test("dimensionsBlock is true exactly for the types whose current type file sets dimension minimums", () => {
  for (const [type, config] of Object.entries(standard.types)) {
    assert.equal(dimensionsBlock(type), config.dimension_minimums != null, type);
  }
  assert.equal(dimensionsBlock("technical-report"), true);
  assert.equal(dimensionsBlock(undefined), false);
});

test("a malformed ruling passed to effective throws instead of being skipped", () => {
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1, { failing: ["T5"] }), trReviewer(2)]));
  const good = ruling(1, "T5", "pass", { trigger: "reviewer-split" });
  const bad = [
    null,
    { file: good.file, seq: 1 },
    { ...good, data: "not an object" },
    { ...good, data: { ...good.data, item: 5 } },
    { ...good, data: { ...good.data, item: undefined } },
    { ...good, data: { ...good.data, decision: "maybe" } },
    { ...good, data: { ...good.data, decision: undefined } }
  ];
  for (const r of bad) {
    assert.throws(() => effective(original, [r], { blocksOnDimensions: true }), TypeError, JSON.stringify(r));
  }
  assert.equal(effective(original, [good], { blocksOnDimensions: true }).decision, "pass");
});

test("update rulings and the contribution-level form never change an item", () => {
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1, { failing: ["T5"] }), trReviewer(2)]));
  const update = ruling(1, "type", "pass", { trigger: "update" });
  const misconduct = {
    file: "/content/records/rulings/tr-a--002.yaml", seq: 2,
    data: { contribution: "tr-a", item: "contribution", trigger: "misconduct", decision: "fail", reason: "The editor found the evidence was made up and says so here.", editor: { handle: "editor-one", name: "Editor One", kind: "person" }, date: "2026-12-07", sanction: "remove-stars" }
  };
  assert.ok(validRuling(misconduct.data));
  // An update ruling naming a check id still changes nothing: it is ignored by its trigger, not by its item.
  const updateOnCheck = { ...update, data: { ...update.data, item: "T5" } };
  const result = effective(original, [update, misconduct, updateOnCheck], { blocksOnDimensions: true });
  assert.equal(result.decision, "needs-editor");
  assert.ok(result.items.every((i) => i.original === i.effective && !("ruling" in i)));
});

test("a pass ruling on an item that passed changes nothing, and a ruling on an advisory check never decides", () => {
  const a = [...trApplicable, { id: "X1", kind: "reviewer", text: "An advisory check", must_pass: false }];
  const r = (n) => ({ n, checks: reviewerChecks(a).map((c) => answer(c.id)), dimensions: scoresOf(n), summary: "summary" });
  const original = scorecardOf(combine(tr, a, [r(1), r(2)]));
  const result = effective(original, [ruling(1, "T1", "pass"), ruling(2, "X1", "fail")], { blocksOnDimensions: true });
  assert.equal(result.decision, "pass");
  assert.deepEqual(itemOf(result, "T1"), { id: "T1", kind: "check", original: "pass", effective: "pass", ruling: "tr-a--001" });
  assert.deepEqual(itemOf(result, "X1"), { id: "X1", kind: "check", original: "pass", effective: "fail", ruling: "tr-a--002" });
});

test("two rulings on one item, which the records rule rejects, give fail whatever their order", () => {
  const original = scorecardOf(combine(tr, trApplicable, [trReviewer(1, { failing: ["T5"] }), trReviewer(2)]));
  const pass = ruling(1, "T5", "pass");
  const fail = ruling(2, "T5", "fail");
  for (const rulings of [[pass, fail], [fail, pass]]) {
    const result = effective(original, rulings, { blocksOnDimensions: true });
    assert.equal(result.decision, "fail");
    assert.deepEqual(itemOf(result, "T5"), { id: "T5", kind: "check", original: "split", effective: "fail", ruling: "tr-a--002" });
  }
});

test("a scorecard made under old minimums keeps its original dimension values whatever the current type file says", () => {
  // effective reads the scorecard's own failed list and never the current type file (ruling S3-8).
  assert.deepEqual(tr.dimension_minimums, { soundness: 3, evidence: 3, clarity: 2, usefulness: 2 });
  // Older, looser minimums: Soundness 2 passed then, and stays passed although the current minimum is 3.
  const looser = { reviewers: 2, dimension_minimums: { soundness: 2, evidence: 3, clarity: 2, usefulness: 2 } };
  const passedThen = scorecardOf(combine(looser, trApplicable, [trReviewer(1, { dims: { soundness: 2 } }), trReviewer(2)]));
  const lenient = effective(passedThen, [], { blocksOnDimensions: true });
  assert.equal(itemOf(lenient, "soundness").original, "pass");
  assert.equal(lenient.decision, "pass");
  // Older, stricter minimums: Clarity 3 failed then, and stays failed although the current minimum is 2.
  const stricter = { reviewers: 2, dimension_minimums: { soundness: 3, evidence: 3, clarity: 4, usefulness: 2 } };
  const failedThen = scorecardOf(combine(stricter, trApplicable, [trReviewer(1), trReviewer(2)]));
  const strict = effective(failedThen, [], { blocksOnDimensions: true });
  assert.equal(itemOf(strict, "clarity").original, "fail");
  assert.equal(strict.decision, "fail");
});

// The Stage 1 fixture (review 2, section 5.3): the first published Note, frozen with common.yaml and the Note type file
// of its release.
const PUBLISHED_NOTE = fileURLToPath(new URL("../published-fixtures/paper-orchestra-limitation-instruction/", import.meta.url));
function withPublishedNote(fn) {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-combine-"));
  try {
    const dir = join(tmp, "standard");
    cpSync(STANDARD_DIR, dir, { recursive: true });
    copyFileSync(join(PUBLISHED_NOTE, "standard-at-publication", "common.yaml"), join(dir, "common.yaml"));
    copyFileSync(join(PUBLISHED_NOTE, "standard-at-publication", "note.yaml"), join(dir, "types", "note.yaml"));
    const atPublication = loadStandard(dir);
    const reviews = join(PUBLISHED_NOTE, "contributions", "paper-orchestra-limitation-instruction", "reviews");
    const scorecards = readdirSync(reviews).filter((f) => /^round-\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(reviews, f), "utf8")));
    assert.ok(scorecards.length > 0);
    fn(atPublication.types.note, applicableChecks(atPublication, { type: "note" }), scorecards);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

test("one-reviewer Note combining gives the same result as before this task", () => {
  withPublishedNote((type, applicable, scorecards) => {
    for (const s of scorecards) {
      const result = combine(type, applicable, s.reviewers);
      // Byte for byte: the serialised result equals what the Stage 1 combine wrote into the scorecard.
      assert.equal(JSON.stringify({ checks: result.checks, dimensions: result.dimensions }), JSON.stringify(s.combined));
      assert.equal(JSON.stringify(result.failed), JSON.stringify(s.failed));
      assert.equal(result.decision, s.decision);
    }
    // The same reviewer with N2 failed, under a test type with minimums, against the output of the Stage 1 combine
    // recorded before this task (one check failure, then one dimension failure).
    const reviewers = structuredClone(scorecards[0].reviewers);
    Object.assign(reviewers[0].checks.find((c) => c.id === "N2"), { pass: false, what: "w", where: "index.md", fix: "f" });
    const result = combine({ reviewers: 1, dimension_minimums: { soundness: 4, evidence: 3, clarity: 2, usefulness: 2 } }, applicable, reviewers);
    assert.equal(JSON.stringify(result.failed), FROZEN_FAILED);
    assert.equal(result.decision, "fail");
    assert.equal(JSON.stringify(result.dimensions), '{"soundness":3,"evidence":4,"clarity":4,"usefulness":3}');
  });
});

const FROZEN_FAILED = '[{"id":"N2","kind":"check","what":"w","where":"index.md","fix":"f"},{"id":"soundness","kind":"dimension","what":"soundness scored 3, below the minimum of 4: Every statement matches the fetched file and run record, and nothing claims an effect that was not observed. Reading the file at a pinned commit fits the question. The Note does not consider other ways to establish the observation (for example confirming the commit through the repository\'s web history) and rule them out with reasons.","where":"the contribution as a whole (dimension soundness)","fix":"Say briefly why a fetch pinned to a commit plus a hash was chosen over other provenance methods, and what would show the sentence\'s scope (whole paper or reviewer answers only)."}]';
