// Turning reviewer answers into a result (spec 6.3, M11, M13, N11, N15). Pure functions: no
// files, no clock. A reviewer is the object in the scorecard schema's `reviewer` definition:
// { n, checks: [{ id, pass, what?, where?, fix?, ... }], dimensions: { <name>: { score,
// rationale, improvement } }, summary }.
//
// `combine` produces the scorecard's `combined`, `failed` and `decision`. `evaluate` is the
// Write skill's Evaluator aggregation: the same reading of one reviewer's answers, but it never
// reads `typeConfig.reviewers` and never returns a `decision`, so it cannot be mistaken for a
// scorecard.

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

// Combines the reviewers' answers into the scorecard's `combined` (checks, dimensions), `failed` and `decision`.
export function combine(typeConfig, applicable, reviewers) {
  validateAnswers(applicable, reviewers, typeConfig.reviewers);
  if (typeConfig.reviewers !== 1) throw new ReviewOutputError(`combining ${typeConfig.reviewers} reviewers is not available yet`);
  const { checks, dimensions, failed } = readOne(typeConfig, applicable, reviewers[0]);
  let decision = "pass";
  if (failed.length > 0) decision = "fail";
  else if (checks.some((c) => c.must_pass && c.result === "split")) decision = "needs-editor";
  return { checks, dimensions, failed, decision };
}

// The Evaluator's aggregation of one reviewer (N11, N15). `ready_by_checks` is true when no
// must-pass check failed; a dimension below its minimum is listed in `failed` but does not change it.
export function evaluate(typeConfig, applicable, reviewer) {
  validateAnswers(applicable, [reviewer], 1);
  const { checks, dimensions, failed } = readOne(typeConfig, applicable, reviewer);
  return { checks, dimensions, failed, ready_by_checks: !checks.some((c) => c.must_pass && c.result === "fail") };
}
