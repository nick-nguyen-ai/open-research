import { isContributionLevel, rulingName } from "./rulings.js";

// Turning reviewer answers into a result (spec 6.3, M11, M13, N11, N15). Pure functions: no
// files, no clock. A reviewer is the object in the scorecard schema's `reviewer` definition:
// { n, checks: [{ id, pass, what?, where?, fix?, ... }], dimensions: { <name>: { score,
// rationale, improvement } }, summary }.
//
// `combine` produces the scorecard's `combined`, `failed` and `decision`. `evaluate` is the
// Write skill's Evaluator aggregation: the same reading of one reviewer's answers, but it never
// reads `typeConfig.reviewers` and never returns a `decision`, so it cannot be mistaken for a
// scorecard. `effective` applies editors' rulings to a scorecard's original result.

const DIMENSIONS = ["soundness", "evidence", "clarity", "usefulness"];

// Reviewer output that cannot be combined: the message names the problem and is shown to the person.
export class ReviewOutputError extends Error {
  constructor(message) {
    super(message);
    this.name = "ReviewOutputError";
  }
}

const reviewerChecks = (applicable) => applicable.filter((c) => c.kind !== "script");
const label = (r) => `reviewer ${r?.n}`;

// Throws ReviewOutputError unless `reviewers` holds exactly `expectedCount` reviewers numbered
// 1..n, and each answers every applicable reviewer check once, nothing else, and all four dimensions.
export function validateAnswers(applicable, reviewers, expectedCount) {
  if (!Array.isArray(reviewers)) throw new ReviewOutputError("the reviewer output is not a list of reviewers");
  const numbers = reviewers.map((r) => r?.n);
  if (!numbers.every(Number.isInteger)) {
    throw new ReviewOutputError(`reviewer numbers are not integers: got ${JSON.stringify(numbers)}`);
  }
  const wanted = reviewers.map((_, i) => i + 1);
  if ([...numbers].sort((a, b) => a - b).join() !== wanted.join()) {
    const problem = new Set(numbers).size < numbers.length ? "reviewer numbers are duplicated" : "reviewer numbers are not exactly 1 to n";
    throw new ReviewOutputError(`${problem}: got ${JSON.stringify(numbers)}, expected ${JSON.stringify(wanted)}`);
  }
  if (reviewers.length !== expectedCount) {
    throw new ReviewOutputError(`expected ${expectedCount} reviewer${expectedCount === 1 ? "" : "s"}, got ${reviewers.length}`);
  }
  const expected = new Set(reviewerChecks(applicable).map((c) => c.id));
  for (const r of reviewers) {
    const seen = new Set();
    for (const answer of r.checks ?? []) {
      if (seen.has(answer?.id)) throw new ReviewOutputError(`${label(r)} answered check ${answer.id} twice`);
      if (!expected.has(answer?.id)) throw new ReviewOutputError(`${label(r)} answered check ${answer?.id}, which is not an applicable reviewer check`);
      seen.add(answer.id);
      if (typeof answer.pass !== "boolean") throw new ReviewOutputError(`${label(r)} answered check ${answer.id} with a pass value that is not true or false`);
      if (answer.pass === false) {
        for (const field of ["what", "where", "fix"]) {
          if (typeof answer[field] !== "string" || answer[field].trim() === "") {
            throw new ReviewOutputError(`${label(r)} failed check ${answer.id} without a non-empty ${field}`);
          }
        }
      }
    }
    for (const id of expected) if (!seen.has(id)) throw new ReviewOutputError(`${label(r)} did not answer check ${id}`);
    for (const name of DIMENSIONS) {
      const d = r.dimensions?.[name];
      if (!d) throw new ReviewOutputError(`${label(r)} did not score dimension ${name}`);
      if (!Number.isInteger(d.score) || d.score < 1 || d.score > 4) throw new ReviewOutputError(`${label(r)} gave dimension ${name} a score that is not 1, 2, 3 or 4`);
    }
  }
}

// One reviewer's answers read against the checks and the dimension minimums.
function readOne(typeConfig, applicable, reviewer) {
  const answers = new Map(reviewer.checks.map((a) => [a.id, a]));
  const checks = [];
  const failed = [];
  for (const check of reviewerChecks(applicable)) {
    const answer = answers.get(check.id);
    const result = answer.pass ? "pass" : "fail";
    checks.push({ id: check.id, must_pass: check.must_pass, result });
    if (check.must_pass && result === "fail") failed.push({ id: check.id, kind: "check", what: answer.what, where: answer.where, fix: answer.fix });
  }
  const dimensions = {};
  const minimums = typeConfig.dimension_minimums ?? {};
  for (const name of DIMENSIONS) {
    const { score, rationale, improvement } = reviewer.dimensions[name];
    dimensions[name] = score;
    const minimum = minimums[name];
    if (minimum != null && score < minimum) {
      failed.push({
        id: name, kind: "dimension",
        what: `${name} scored ${score}, below the minimum of ${minimum}: ${rationale}`,
        where: `the contribution as a whole (dimension ${name})`,
        fix: improvement
      });
    }
  }
  return { checks, dimensions, failed };
}

// Combines the reviewers' answers into the scorecard's `combined` (checks, dimensions), `failed` and `decision`
// (spec 6.3, combining rules). Reads only `typeConfig.reviewers` and `typeConfig.dimension_minimums`.
// - One reviewer (Tutorial, Note): each check's result is the answer and each dimension is the score.
// - Two reviewers (Technical report): a check is `pass` when both pass, `fail` when both fail, else `split`; each
//   dimension is the lower score.
// The reviewers are taken in the order of their numbers, whatever order the output lists them in. A failed check's
// what, where and fix come from the lowest-numbered reviewer who failed it; a failed dimension's from the reviewer
// whose score was used, the lower-numbered on a tie. With one reviewer every rule gives that reviewer's own reading.
export function combine(typeConfig, applicable, reviewers) {
  validateAnswers(applicable, reviewers, typeConfig.reviewers);
  if (typeConfig.reviewers !== 1 && typeConfig.reviewers !== 2) {
    throw new ReviewOutputError(`combining ${typeConfig.reviewers} reviewers is not available yet`);
  }
  const readings = [...reviewers].sort((a, b) => a.n - b.n).map((r) => readOne(typeConfig, applicable, r));
  const failedItem = (reading, id, kind) => reading.failed.find((f) => f.id === id && f.kind === kind);

  const checks = [];
  const failed = [];
  readings[0].checks.forEach((check, i) => {
    const results = readings.map((r) => r.checks[i].result);
    const result = results.every((x) => x === results[0]) ? results[0] : "split";
    checks.push({ id: check.id, must_pass: check.must_pass, result });
    // Only a check every reviewer failed is listed in `failed`. A split check is not: it shows as `split` in
    // `combined.checks`, and when it is must-pass the decision is `needs-editor` until an editor rules on it.
    if (check.must_pass && result === "fail") failed.push(failedItem(readings.find((r) => failedItem(r, check.id, "check")), check.id, "check"));
  });

  const dimensions = {};
  for (const name of DIMENSIONS) {
    // The lower score; on a tie the earlier, so lower-numbered, reviewer.
    const used = readings.reduce((low, r) => (r.dimensions[name] < low.dimensions[name] ? r : low));
    dimensions[name] = used.dimensions[name];
    const item = failedItem(used, name, "dimension");
    if (item) failed.push(item);
  }

  let decision = "pass";
  if (failed.length > 0) decision = "fail";
  else if (checks.some((c) => c.must_pass && c.result === "split")) decision = "needs-editor";
  return { checks, dimensions, failed, decision };
}

// The effective decision (spec 5.5, 6.2 items 2, 3 and 6, 6.5; B03, m03, N58): a scorecard's original result with
// the editors' rulings applied. It reads only the scorecard and the rulings, never the current standard, so an old
// scorecard is never measured against a newer rubric (ruling S3-8).
// - `original` is the scorecard's own `{ combined, failed, decision }`, which is never changed.
// - `rulings` are loaded rulings (`{ file, seq, data }`). The caller passes only the active bound rulings whose
//   `scorecard` and `fingerprint` match this scorecard. `update` rulings and the contribution-level form
//   (misconduct) are ignored: they never change a scorecard's effective decision.
// - `blocksOnDimensions` is a fact about the scorecard's type, true for the Technical report and the Paper
//   (spec 6.2 item 3). Only then are the dimensions items.
// Returns `{ decision, items: [{ id, kind, original, effective, ruling? }] }`: every check in `combined.checks`,
// then, when the dimensions block, every dimension. A dimension's original value is `fail` when the scorecard's own
// `failed` lists it with kind `dimension`, else `pass`; no minimum is read again. A `pass` ruling makes its item
// `pass` and a `fail` ruling makes it `fail`; `ruling` names the ruling that applied, as `<contribution>--<seq>`.
// The decision is `fail` if any must-pass check or any dimension is effectively `fail`; otherwise `needs-editor` if
// any must-pass check is effectively `split`; otherwise `pass`.
// - Wrong input throws a TypeError rather than giving a quiet pass: `blocksOnDimensions` false while `failed` lists a
//   dimension (a dimension failure would be dropped), or a ruling without object `data`, a string `item` and a
//   `decision` of pass or fail. The caller passes only rulings the ruling schema accepts.
export function effective(original, rulings, { blocksOnDimensions } = {}) {
  if (typeof blocksOnDimensions !== "boolean") {
    throw new TypeError("effective needs { blocksOnDimensions: true | false }, from the scorecard's type");
  }
  const failedDimensions = (Array.isArray(original?.failed) ? original.failed : []).filter((f) => f?.kind === "dimension").map((f) => f.id);
  if (!blocksOnDimensions && failedDimensions.length > 0) {
    throw new TypeError(`the scorecard lists the dimension ${failedDimensions.join(", ")} as failed, but blocksOnDimensions is false for its type; a type whose dimensions do not block has no dimension minimums`);
  }
  // There is one active ruling per item of a scorecard (N56), and the records rule rejects two. Were two passed
  // anyway, `fail` is kept, and between equal decisions the lower name, so the order of `rulings` never matters.
  const rank = (x) => (x.data.decision === "fail" ? 0 : 1);
  const byItem = new Map();
  for (const r of rulings ?? []) {
    const d = r?.data;
    if (!d || typeof d !== "object" || typeof d.item !== "string" || (d.decision !== "pass" && d.decision !== "fail")) {
      throw new TypeError(`effective was given a ruling it cannot read (${rulingName(r) || "no file"}): a ruling needs data with a string item and a decision of pass or fail`);
    }
    if (isContributionLevel(r) || d.trigger === "update") continue;
    const held = byItem.get(d.item);
    if (!held || rank(r) < rank(held) || (rank(r) === rank(held) && rulingName(r) < rulingName(held))) byItem.set(d.item, r);
  }
  const item = (id, kind, value) => {
    const r = byItem.get(id);
    return r ? { id, kind, original: value, effective: r.data.decision, ruling: rulingName(r) } : { id, kind, original: value, effective: value };
  };

  const items = [];
  let failed = false;
  let split = false;
  for (const check of original?.combined?.checks ?? []) {
    const it = item(check.id, "check", check.result);
    items.push(it);
    if (check.must_pass && it.effective === "fail") failed = true;
    if (check.must_pass && it.effective === "split") split = true;
  }
  if (blocksOnDimensions) {
    const below = new Set(failedDimensions);
    for (const name of DIMENSIONS) {
      const it = item(name, "dimension", below.has(name) ? "fail" : "pass");
      items.push(it);
      if (it.effective === "fail") failed = true;
    }
  }
  return { decision: failed ? "fail" : split ? "needs-editor" : "pass", items };
}

// The types whose dimension minimums block publication (spec 6.2 item 3), as a fact about each type rather than a
// reading of the current type file, so the effective decision of an old scorecard never depends on today's minimums
// (ruling S3-8). The Paper adds itself in Stage 4.
const DIMENSIONS_BLOCK = new Set(["technical-report"]);
export const dimensionsBlock = (type) => DIMENSIONS_BLOCK.has(type);

// The Evaluator's aggregation of one reviewer (N11, N15). `ready_by_checks` is true when no
// must-pass check failed; a dimension below its minimum is listed in `failed` but does not change it.
export function evaluate(typeConfig, applicable, reviewer) {
  validateAnswers(applicable, [reviewer], 1);
  const { checks, dimensions, failed } = readOne(typeConfig, applicable, reviewer);
  return { checks, dimensions, failed, ready_by_checks: !checks.some((c) => c.must_pass && c.result === "fail") };
}
