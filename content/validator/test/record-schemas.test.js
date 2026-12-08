import { test } from "node:test";
import assert from "node:assert/strict";
import { getValidator } from "../src/schemas.js";

test("accepts valid benchmark and rejects one without metrics", () => {
  const v = getValidator("benchmark");
  const bench = {
    id: "internal-eval-suite",
    owner: { name: "Nick", team: "Model Validation" },
    description: "Shared regression eval suite for validation prompts.",
    data_pointer: "ghe://model-validation/eval-suite",
    metrics: [{ name: "accuracy", definition: "exact-match over gold labels", higher_is_better: true }]
  };
  assert.equal(v(bench), true);
  assert.equal(v({ ...bench, metrics: [] }), false);
});

const result = {
  id: "acc-gain",
  kind: "result",
  text: "Accuracy rose",
  values: [{ value: 78.9, unit: "%", run: "treat-01", file: "results/treat-01/scores.json", pointer: "/accuracy", scale: 100 }],
  rounding: 1
};
const citation = { id: "prior-rag", kind: "citation", text: "Retrieval helps", refs: ["lewis2020"], locator: "Table 2", values: [{ value: 5, unit: "%" }] };
const observation = {
  id: "wide-drop",
  kind: "observation",
  text: "Wide tables are dropped",
  artifact: "wide.md",
  values: [{ value: 12, unit: "columns", locator: "L4" }]
};
const reference = {
  key: "lewis2020",
  title: "Retrieval-augmented generation",
  authors: ["Patrick Lewis"],
  year: 2020,
  identifier: { kind: "doi", value: "10.5555/xyz" },
  checked: { status: "resolved", method: "crossref", date: "2026-12-02", metadata: "equivalent", detail: "ok" }
};

function claimsOk(entry) {
  return getValidator("claims")([entry]);
}

test("valid claims of all three kinds pass", () => {
  assert.equal(claimsOk(result), true);
  assert.equal(claimsOk(citation), true);
  assert.equal(claimsOk(observation), true);
  assert.equal(claimsOk({ id: "cost", kind: "result", text: "t", table: { run: "c-01", file: "r/c.csv", key: "config", columns: ["cost"] } }), true);
});

test("a result claim with values: [] fails", () => {
  assert.equal(claimsOk({ ...result, values: [] }), false);
});

test("a result claim with neither values nor table fails", () => {
  const { values, ...rest } = result;
  assert.equal(claimsOk(rest), false);
});

test("a value written as a string fails", () => {
  assert.equal(claimsOk({ ...result, values: [{ ...result.values[0], value: "78" }] }), false);
});

test("a claim with both values and table fails", () => {
  assert.equal(claimsOk({ ...result, table: { file: "r/c.csv" } }), false);
});

test("a result value needs file and pointer", () => {
  assert.equal(claimsOk({ ...result, values: [{ value: 1, pointer: "/a" }] }), false);
  assert.equal(claimsOk({ ...result, values: [{ value: 1, file: "a.json" }] }), false);
});

test("an excerpt of 301 characters fails and 300 passes", () => {
  assert.equal(claimsOk({ ...citation, excerpt: "x".repeat(301) }), false);
  assert.equal(claimsOk({ ...citation, excerpt: "x".repeat(300) }), true);
});

test("an observation value locator of 'line 4' fails", () => {
  assert.equal(claimsOk({ ...observation, values: [{ value: 12, locator: "line 4" }] }), false);
});

test("an observation needs an artifact and takes no run", () => {
  const { artifact, ...rest } = observation;
  assert.equal(claimsOk(rest), false);
  assert.equal(claimsOk({ ...observation, values: [{ value: 12, run: "r-01" }] }), false);
});

test("a citation needs refs, and its values carry only value and unit", () => {
  assert.equal(claimsOk({ ...citation, refs: [] }), false);
  const { refs, ...rest } = citation;
  assert.equal(claimsOk(rest), false);
  assert.equal(claimsOk({ ...citation, values: [{ value: 5, file: "a.json" }] }), false);
});

test("an unknown kind, a negative rounding and an unknown field fail", () => {
  assert.equal(claimsOk({ ...result, kind: "guess" }), false);
  assert.equal(claimsOk({ ...result, rounding: -1 }), false);
  assert.equal(claimsOk({ ...result, rounding: 1.5 }), false);
  assert.equal(claimsOk({ ...result, color: "red" }), false);
});

test("the registry must be a list", () => {
  assert.equal(getValidator("claims")(result), false);
  assert.equal(getValidator("claims")([]), true);
});

test("valid references pass", () => {
  const v = getValidator("references");
  assert.equal(v([reference]), true);
  assert.equal(v([{ ...reference, authors: undefined, year: undefined, checked: { status: "unchecked" } }]), true);
});

test("a reference with checked.status 'ok' fails", () => {
  assert.equal(getValidator("references")([{ ...reference, checked: { status: "ok" } }]), false);
});

test("a reference with checked.metadata 'match' fails", () => {
  assert.equal(getValidator("references")([{ ...reference, checked: { status: "resolved", metadata: "match" } }]), false);
});

test("a reference needs a known identifier kind, a title and a checked block", () => {
  const v = getValidator("references");
  assert.equal(v([{ ...reference, identifier: { kind: "isbn", value: "1" } }]), false);
  assert.equal(v([{ ...reference, title: "" }]), false);
  const { checked, ...rest } = reference;
  assert.equal(v([rest]), false);
  assert.equal(v([{ ...reference, year: "2020" }]), false);
});

test("a pointer may be a JSON pointer, the empty pointer or a CSV cell", () => {
  const withPointer = (pointer) => ({ ...result, values: [{ ...result.values[0], pointer }] });
  assert.equal(claimsOk(withPointer("/a/b~1c")), true);
  assert.equal(claimsOk(withPointer("")), true);
  assert.equal(claimsOk(withPointer("row:3,col:cost_usd")), true);
  assert.equal(claimsOk(withPointer("accuracy")), false);
  assert.equal(claimsOk(withPointer("row:x,col:a")), false);
});

// ---- run record (spec 5.4) ---------------------------------------------------------------------

const H = "a".repeat(64);
const liveRecord = {
  id: "treat-01",
  recorded: "live",
  role: "treatment",
  experiment_plan: { path: "plan.md", sha256: H },
  observed: {
    command: "python eval.py --config configs/treatment.yaml",
    code: { repository: "https://example.org/r.git", commit: "abc123", dirty: false },
    runtime: "python 3.12.4",
    environment: { setup_command: "uv sync --frozen", path: ".venv", lockfile: { path: "uv.lock", sha256: H } },
    config: [{ path: "code/configs/treatment.yaml", sha256: H }],
    started: "2026-11-20T09:14:00Z",
    ended: "2026-11-20T09:52:10Z",
    exit_code: 0,
    outputs: [{ path: "results/treat-01/scores.json", sha256: H }]
  },
  supplied: {
    models: ["claude-opus-5-5"],
    settings: { temperature: 0 },
    seeds: [0, 1, 2],
    data: [{ name: "d", version: "1", access: "ask the data team", classification: "internal" }],
    hardware: "1 GPU",
    environment_clean: false,
    synthetic: { generator: "scripts/make_sample.py", seed: 7 }
  }
};
const afterRecord = {
  id: "base-01",
  recorded: "after-the-fact",
  role: "baseline",
  observed: { outputs: [{ path: "results/base-01/s.json", sha256: H }], recorded_at: "2026-12-02T10:00:00Z" },
  supplied: { command: "python old.py", exit_code: 0 }
};

function runOk(record) {
  return getValidator("run-record")(record);
}
function liveWith(patch) {
  return { ...liveRecord, observed: { ...liveRecord.observed, ...patch } };
}
function liveWithout(key) {
  const { [key]: _gone, ...observed } = liveRecord.observed;
  return { ...liveRecord, observed };
}

test("a complete live record validates", () => {
  assert.equal(runOk(liveRecord), true);
});

test("a live record with exit_code 2 and no outputs validates", () => {
  assert.equal(runOk(liveWith({ exit_code: 2, outputs: [] })), true);
});

test("a live record without exit_code, command or outputs fails", () => {
  assert.equal(runOk(liveWithout("exit_code")), false);
  assert.equal(runOk(liveWithout("command")), false);
  assert.equal(runOk(liveWithout("outputs")), false);
  assert.equal(runOk(liveWithout("code")), false);
});

test("a live record cannot carry the after-the-fact fields, and exit_code must be an integer", () => {
  assert.equal(runOk(liveWith({ exit_code: "unknown" })), false);
  assert.equal(runOk(liveWith({ exit_code: 0.5 })), false);
  assert.equal(runOk(liveWith({ started: "unknown" })), false);
  assert.equal(runOk({ ...liveRecord, supplied: { command: "x" } }), false);
});

test("an after-the-fact record with command only in supplied validates", () => {
  assert.equal(runOk(afterRecord), true);
});

test("an after-the-fact record with exit_code unknown validates, and its unknowns are allowed", () => {
  const supplied = { command: "unknown", exit_code: "unknown", code: "unknown", runtime: "unknown", started: "unknown", ended: "unknown" };
  assert.equal(runOk({ ...afterRecord, supplied }), true);
  assert.equal(runOk({ ...afterRecord, supplied: { command: "x", exit_code: "later" } }), false);
});

test("an after-the-fact record needs command and exit_code in supplied, and recorded_at in observed", () => {
  assert.equal(runOk({ ...afterRecord, supplied: { exit_code: 0 } }), false);
  assert.equal(runOk({ ...afterRecord, supplied: { command: "x" } }), false);
  assert.equal(runOk({ ...afterRecord, observed: { outputs: [] } }), false);
  assert.equal(runOk({ ...afterRecord, observed: { ...afterRecord.observed, command: "x" } }), false);
  assert.equal(runOk({ ...afterRecord, observed: { recorded_at: "2026-12-02T10:00:00Z" } }), false);
});

test("a run record needs both parts, a known role and a recorded value from the list", () => {
  assert.equal(runOk({ ...liveRecord, recorded: "later" }), false);
  assert.equal(runOk({ ...liveRecord, role: "control" }), false);
  const { supplied, ...noSupplied } = liveRecord;
  assert.equal(runOk(noSupplied), false);
  const { role, ...noRole } = liveRecord;
  assert.equal(runOk(noRole), false);
  assert.equal(runOk({ ...liveRecord, extra: 1 }), false);
});

test("a data entry needs name, version, access and classification", () => {
  for (const key of ["name", "version", "access", "classification"]) {
    const entry = { name: "d", version: "1", access: "ask", classification: "internal" };
    delete entry[key];
    assert.equal(runOk({ ...liveRecord, supplied: { data: [entry] } }), false, key);
  }
});

test("dirty code needs a patch, untracked files or unrebuildable; unrebuildable keeps no patch and no untracked entry at all", () => {
  const code = { repository: "r", commit: "c", dirty: true };
  assert.equal(runOk(liveWith({ code })), false);
  assert.equal(runOk(liveWith({ code: { ...code, patch: "runs/treat-01.patch", patch_sha256: H } })), true);
  assert.equal(runOk(liveWith({ code: { ...code, unrebuildable: "patch over 5 MB" } })), true);
  assert.equal(runOk(liveWith({ code: { ...code, patch: "runs/treat-01.patch", patch_sha256: H, unrebuildable: "x" } })), false);
  assert.equal(runOk(liveWith({ code: { ...code, patch: "runs/treat-01.patch" } })), false);
  const untracked = [{ path: "helper.py", sha256: H }];
  assert.equal(runOk(liveWith({ code: { ...code, patch: "runs/treat-01.patch", patch_sha256: H, untracked } })), true);
  // A tree dirty only through untracked files has no diff to save (Task 60).
  assert.equal(runOk(liveWith({ code: { ...code, untracked } })), true);
  assert.equal(runOk(liveWith({ code: { ...code, untracked: [] } })), false);
  // Code that cannot be rebuilt keeps nothing saved of it (Task 60 fix round 1, D2): no patch, no hash of one, and,
  // since Task 61 fix round 1, no untracked entry at all.
  assert.equal(runOk(liveWith({ code: { ...code, unrebuildable: "the patch holds a secret", untracked } })), false);
  assert.equal(runOk(liveWith({ code: { ...code, unrebuildable: "x", patch_sha256: H } })), false);
  assert.equal(runOk(liveWith({ code: { ...code, unrebuildable: "x", untracked: [] } })), false);
});

test("an untracked entry is a path and a sha256 only: same_as is gone (Task 61 fix round 1, every run copies its own files)", () => {
  const code = { repository: "r", commit: "c", dirty: true };
  assert.equal(runOk(liveWith({ code: { ...code, untracked: [{ path: "fresh/a.py", sha256: H }] } })), true);
  assert.equal(runOk(liveWith({ code: { ...code, untracked: [{ path: "fresh/a.py", sha256: H, same_as: "code/a.py" }] } })), false);
});

test("untracked_elsewhere counts the untracked files a run left out of its code (a clean run's outside its fresh folder, other clean runs' folders): a non-negative integer, with dirty: true (Task 61 fix round 3, fix wave F1)", () => {
  const code = { repository: "r", commit: "c", dirty: true };
  const untracked = [{ path: "a4e-clean-runs/w/other-01/tutorial.sh", sha256: H }];
  assert.equal(runOk(liveWith({ code: { ...code, untracked, untracked_elsewhere: 2 } })), true);
  assert.equal(runOk(liveWith({ code: { ...code, untracked, untracked_elsewhere: 0 } })), true);
  assert.equal(runOk(liveWith({ code: { ...code, unrebuildable: "the patch holds a secret", untracked_elsewhere: 1 } })), true, "a count, not a saved file");
  // The files elsewhere alone make the tree dirty.
  assert.equal(runOk(liveWith({ code: { ...code, untracked_elsewhere: 1 } })), true);
  assert.equal(runOk(liveWith({ code: { ...code, untracked_elsewhere: 0 } })), false, "a count of none is no reason to be dirty");
  for (const bad of [-1, 1.5, "2", null]) {
    assert.equal(runOk(liveWith({ code: { ...code, untracked, untracked_elsewhere: bad } })), false, String(bad));
  }
  assert.equal(runOk(liveWith({ code: { repository: "r", commit: "c", dirty: false, untracked_elsewhere: 1 } })), false, "files elsewhere make the tree dirty");
  assert.equal(runOk(liveWith({ code: { repository: "r", commit: "c", dirty: false, untracked_elsewhere: 0 } })), true);
});

test("a live record may name its platform, an environment made without a lock file, and the tools the author gave (Task 60)", () => {
  assert.equal(runOk(liveWith({ platform: "Linux 6.8.0-49-generic" })), true);
  assert.equal(runOk(liveWith({ platform: "" })), false);
  const environment = { setup_command: "claude plugin install a4e@a4e", path: "home", lockfile: "none" };
  assert.equal(runOk(liveWith({ environment })), true);
  assert.equal(runOk(liveWith({ environment: { ...environment, lockfile: "missing" } })), false);
  const { lockfile, ...noLock } = environment;
  assert.equal(runOk(liveWith({ environment: noLock })), false);
  const tools = [{ name: "claude-code", version: "2.1.331" }, { name: "gh", version: "2.96.0" }];
  assert.equal(runOk({ ...liveRecord, supplied: { ...liveRecord.supplied, tools } }), true);
  assert.equal(runOk({ ...afterRecord, supplied: { ...afterRecord.supplied, tools } }), true);
  assert.equal(runOk({ ...liveRecord, supplied: { tools: [{ name: "gh" }] } }), false);
  assert.equal(runOk({ ...liveRecord, supplied: { tools: [{ name: "gh", version: "1", url: "x" }] } }), false);
  assert.equal(runOk({ ...afterRecord, observed: { ...afterRecord.observed, platform: "Linux 6.8" } }), false, "after the fact, nothing but the outputs is observed");
});

test("a synthetic declaration needs a generator; a conversion needs all four parts", () => {
  assert.equal(runOk({ ...liveRecord, supplied: { synthetic: { seed: 7 } } }), false);
  assert.equal(runOk({ ...liveRecord, supplied: { synthetic: { generator: "g.py" } } }), true);
  assert.equal(runOk({ ...liveRecord, supplied: { synthetic: { generator: "g.py", seed: 1.5 } } }), false);
  const conversion = { original: "old.xlsx", original_sha256: H, method: "saved as csv", lost: ["formatting"] };
  assert.equal(runOk({ ...liveRecord, supplied: { conversion } }), true);
  assert.equal(runOk({ ...liveRecord, supplied: { conversion: { ...conversion, lost: undefined } } }), false);
});

test("an output with derived_from needs path, sha256, size and method", () => {
  const derived_from = { path: "big.csv", sha256: H, size: 9000000, method: "python summarise.py" };
  const out = (d) => liveWith({ outputs: [{ path: "results/treat-01/summary.json", sha256: H, derived_from: d }] });
  assert.equal(runOk(out(derived_from)), true);
  const { method, ...noMethod } = derived_from;
  assert.equal(runOk(out(noMethod)), false);
  const { size, ...noSize } = derived_from;
  assert.equal(runOk(out(noSize)), false);
});

test("a hash must be 64 lowercase hex characters", () => {
  assert.equal(runOk(liveWith({ outputs: [{ path: "results/treat-01/a.json", sha256: "1" }] })), false);
  assert.equal(runOk({ ...liveRecord, experiment_plan: { path: "plan.md", sha256: "A".repeat(64) } }), false);
});

// ---- run input a4e-run.yaml (spec 5.4, N13) ----------------------------------------------------

const runInput = {
  schema: "a4e/run-input@1",
  models: ["claude-opus-5-5"],
  settings: { temperature: 0 },
  seeds: [0, 1, 2],
  data: [{ name: "d", version: "1", access: "ask the data team", classification: "internal" }],
  hardware: "1 GPU",
  environment_clean: true,
  synthetic: { generator: "scripts/make_sample.py", seed: 7 },
  experiment_plan: "plan.md"
};

test("a complete run input validates, and so does one with the schema key alone", () => {
  const v = getValidator("run-input");
  assert.equal(v(runInput), true);
  assert.equal(v({ schema: "a4e/run-input@1" }), true);
});

test("a run input needs its schema key and takes no other key", () => {
  const v = getValidator("run-input");
  const { schema, ...noSchema } = runInput;
  assert.equal(v(noSchema), false);
  assert.equal(v({ ...runInput, schema: "a4e/run-input@2" }), false);
  for (const key of ["role", "command", "exit_code", "conversion", "outputs", "color"]) assert.equal(v({ ...runInput, [key]: "x" }), false, key);
  assert.equal(v({ ...runInput, experiment_plan: "" }), false);
  assert.equal(v({ ...runInput, experiment_plan: { path: "plan.md" } }), false);
  assert.equal(v({ ...runInput, seeds: ["one"] }), false);
  assert.equal(v([runInput]), false);
});

test("every run input key but schema and experiment_plan is a live record's supplied field, with the same definition", () => {
  const input = getValidator("run-input").schema;
  const record = getValidator("run-record").schema;
  const copied = Object.keys(input.properties).filter((k) => k !== "schema" && k !== "experiment_plan");
  assert.deepEqual(copied, ["models", "settings", "seeds", "data", "hardware", "environment_clean", "synthetic"]);
  for (const key of copied) {
    assert.ok(Object.hasOwn(record.definitions.liveSupplied.properties, key), key);
    const name = record.definitions.liveSupplied.properties[key].$ref.replace("#/definitions/", "");
    assert.deepEqual(input.definitions[name], record.definitions[name], key);
    assert.deepEqual(input.properties[key], record.definitions.liveSupplied.properties[key], key);
  }
  // What the wrapper copies validates as a live record's supplied part.
  const { schema, experiment_plan, ...supplied } = runInput;
  assert.equal(runOk({ ...liveRecord, supplied }), true);
});

// ---- scorecard, reviewer output (spec 5.5) -----------------------------------------------------

const answerPass = {
  id: "T1",
  interpretation: "The check asks for a baseline run.",
  expects: "a baseline run record",
  shows: "evidence/runs/base-01.yaml",
  pass: true,
  evidence: ["index.md#results"]
};
const answerFail = {
  ...answerPass,
  id: "T4",
  pass: false,
  what: "The table has no baseline.",
  where: "index.md#results",
  fix: "Add the baseline row."
};
const dim = { score: 3, rationale: "Sound enough overall.", improvement: "Add one more ablation." };
const reviewerOutput = {
  n: 1,
  checks: [answerPass, answerFail],
  dimensions: { soundness: dim, evidence: dim, clarity: { ...dim, score: 4 }, usefulness: dim },
  summary: "Close, one gap."
};
const scorecard = {
  schema: "a4e/scorecard@1",
  contribution: "eval-cost-note",
  type: "technical-report",
  round: 1,
  fingerprint: "v1:" + "b".repeat(64),
  manifest: [{ path: "index.md", sha256: H }],
  standard_sha256: "c".repeat(64),
  criteria_version: "2026.12.0",
  reviewer_version: { requested_model_id: "claude-opus-5-5", prompt_sha256: H, claude_code_version: "2.1.0" },
  run_by: { handle: "nick-l", role: "author" },
  session: "s-1",
  isolation: "fresh subagent per reviewer; read-only tools; saw only a sandbox copy of the contribution",
  created: "2026-12-02T10:00:00Z",
  reviewers: [reviewerOutput],
  combined: {
    checks: [
      { id: "T1", must_pass: true, result: "pass" },
      { id: "T4", must_pass: true, result: "fail" }
    ],
    dimensions: { soundness: 3, evidence: 3, clarity: 4, usefulness: 3 }
  },
  failed: [{ id: "T4", kind: "check", what: "w", where: "index.md#results", fix: "f" }],
  decision: "fail"
};

function cardOk(card) {
  return getValidator("scorecard")(card);
}
function cardWithout(key) {
  const { [key]: _gone, ...rest } = scorecard;
  return rest;
}

test("a complete scorecard validates, and so does round 2 with previous_round", () => {
  assert.equal(cardOk(scorecard), true);
  const two = { ...scorecard, round: 2, previous_round: { round: 1, failed: ["T4"], diff: "available" } };
  assert.equal(cardOk(two), true);
  assert.equal(cardOk({ ...two, previous_round: { round: 1, failed: [], diff: "unknown" } }), true);
  assert.equal(cardOk({ ...scorecard, calibration: false }), true);
});

test("round 2 without previous_round fails, and a previous_round diff must be known", () => {
  assert.equal(cardOk({ ...scorecard, round: 2 }), false);
  assert.equal(cardOk({ ...scorecard, round: 2, previous_round: { round: 1, failed: [], diff: "maybe" } }), false);
  assert.equal(cardOk({ ...scorecard, round: 0 }), false);
});

test("a dimension score of 5 or 0 fails; a dimension without rationale fails", () => {
  const withDim = (d) => ({ ...scorecard, reviewers: [{ ...reviewerOutput, dimensions: { ...reviewerOutput.dimensions, soundness: d } }] });
  assert.equal(cardOk(withDim({ ...dim, score: 5 })), false);
  assert.equal(cardOk(withDim({ ...dim, score: 0 })), false);
  assert.equal(cardOk(withDim({ ...dim, score: 2.5 })), false);
  assert.equal(cardOk(withDim({ score: 3, improvement: dim.improvement })), false);
  assert.equal(cardOk(withDim({ ...dim, rationale: "short" })), false);
});

test("an answer with empty evidence fails, and a failing answer needs what, where and fix", () => {
  const withAnswers = (checks) => ({ ...scorecard, reviewers: [{ ...reviewerOutput, checks }] });
  assert.equal(cardOk(withAnswers([{ ...answerPass, evidence: [] }])), false);
  for (const key of ["what", "where", "fix"]) {
    const bad = { ...answerFail };
    delete bad[key];
    assert.equal(cardOk(withAnswers([bad])), false, key);
  }
  assert.equal(cardOk(withAnswers([{ ...answerPass, interpretation: "short" }])), false);
});

test("an unknown role, calibration true, a sha256 fingerprint and a missing standard hash fail", () => {
  assert.equal(cardOk({ ...scorecard, run_by: { handle: "nick-l", role: "editor" } }), false);
  assert.equal(cardOk({ ...scorecard, calibration: true }), false);
  assert.equal(cardOk({ ...scorecard, fingerprint: "sha256:" + "b".repeat(64) }), false);
  assert.equal(cardOk({ ...cardWithout("standard_sha256"), trusted_commit: "abc" }), false);
  assert.equal(cardOk(cardWithout("standard_sha256")), false);
  assert.equal(cardOk({ ...scorecard, trusted_commit: "abc" }), false);
});

test("a scorecard needs its required fields and known enums", () => {
  for (const key of ["schema", "contribution", "type", "manifest", "reviewers", "combined", "failed", "decision", "isolation", "session"]) {
    assert.equal(cardOk(cardWithout(key)), false, key);
  }
  assert.equal(cardOk({ ...scorecard, decision: "maybe" }), false);
  assert.equal(cardOk({ ...scorecard, decision: "needs-editor" }), true);
  assert.equal(cardOk({ ...scorecard, schema: "a4e/scorecard@2" }), false);
  assert.equal(cardOk({ ...scorecard, type: "finding" }), false);
  assert.equal(cardOk({ ...scorecard, failed: [{ id: "T4", kind: "rule", what: "w", where: "x", fix: "f" }] }), false);
  assert.equal(cardOk({ ...scorecard, combined: { ...scorecard.combined, checks: [{ id: "T4", must_pass: true, result: "maybe" }] } }), false);
  assert.equal(cardOk({ ...scorecard, reviewers: [{ ...reviewerOutput, n: 0 }] }), false);
});

test("getValidator('reviewer-output') accepts one reviewer object and rejects a bad one", () => {
  const v = getValidator("reviewer-output");
  assert.equal(v(reviewerOutput), true);
  assert.equal(v({ ...reviewerOutput, checks: [{ ...answerFail, fix: undefined }] }), false);
  assert.equal(v({ ...reviewerOutput, dimensions: { ...reviewerOutput.dimensions, clarity: { ...dim, score: 9 } } }), false);
  assert.equal(v(scorecard), false);
  const { summary, ...noSummary } = reviewerOutput;
  assert.equal(v(noSummary), false);
});

// Task 25 fix: reviewer text has upper bounds, so neither finish nor a hand-edited scorecard can carry a huge field.
test("reviewer text fields have maximum lengths in the reviewer output and in the scorecard", () => {
  const v = getValidator("reviewer-output");
  const card = getValidator("scorecard");
  const answer = reviewerOutput.checks[0];
  const withAnswer = (edit) => ({ ...reviewerOutput, checks: [{ ...answer, ...edit }] });
  const withDim = (edit) => ({ ...reviewerOutput, dimensions: { ...reviewerOutput.dimensions, clarity: { ...dim, ...edit } } });
  const limits = [
    [(len) => withAnswer({ interpretation: "i".repeat(len) }), 2000],
    [(len) => withAnswer({ expects: "e".repeat(len) }), 2000],
    [(len) => withAnswer({ shows: "s".repeat(len) }), 4000],
    [(len) => withAnswer({ evidence: ["e".repeat(len)] }), 300],
    [(len) => withDim({ rationale: "r".repeat(len) }), 2000],
    [(len) => withDim({ improvement: "m".repeat(len) }), 2000],
    [(len) => ({ ...reviewerOutput, summary: "x".repeat(len) }), 4000]
  ];
  for (const [make, max] of limits) {
    assert.equal(v(make(max)), true, `${max} characters fit`);
    assert.equal(v(make(max + 1)), false, `${max + 1} characters do not`);
    assert.equal(card({ ...scorecard, reviewers: [make(max + 1)] }), false);
  }
  assert.equal(v(withAnswer({ evidence: Array(21).fill("index.md") })), false, "at most 20 locators");
  assert.equal(v({ ...reviewerOutput, summary: "x".repeat(1_000_000) }), false);
});

// ---- session manifest (spec 6.4) and work manifest ---------------------------------------------

const session = {
  session_id: "s-20261202-1",
  mode: "review",
  role: "author",
  handle: "nick-l",
  contribution_id: "eval-cost-note",
  contribution_dir: "/work/contributions/eval-cost-note",
  manifest: [{ path: "index.md", sha256: H }],
  fingerprint: "v1:" + "b".repeat(64),
  criteria_version: "2026.12.0",
  standard_sha256: "c".repeat(64),
  prompt_sha256: H,
  requested_model_id: "claude-opus-5-5",
  plugin_dir: "/plugin",
  standard_dir: "/plugin/standard",
  applicable: [{ id: "T1", kind: "check", must_pass: true }],
  reviewers: 2,
  round: 2,
  previous: { round: 1, failed: [{ id: "T4", kind: "check", what: "w", where: "x", fix: "f" }], diff: "unknown" },
  type: "technical-report",
  dimension_minimums: { soundness: 3, evidence: 3, clarity: 2, usefulness: 2 },
  sandbox_dir: "/tmp/sandbox",
  created: "2026-12-02T10:00:00Z"
};

function sessionOk(s) {
  return getValidator("session")(s);
}
function sessionWithout(key) {
  const { [key]: _gone, ...rest } = session;
  return rest;
}

test("a session manifest validates, with null role, round and previous, and with a run_dir", () => {
  assert.equal(sessionOk(session), true);
  assert.equal(sessionOk({ ...session, mode: "calibration", role: null, round: null, previous: null, run_dir: "/runs/1" }), true);
  assert.equal(sessionOk({ ...session, mode: "review", role: "rerun" }), true);
});

test("a session with mode judge, or without manifest, standard_sha256, type or dimension_minimums, fails", () => {
  assert.equal(sessionOk({ ...session, mode: "judge" }), false);
  assert.equal(sessionOk({ ...session, mode: "calibration", role: "author", round: 1, previous: null }), false, "a calibration session without run_dir");
  for (const key of ["manifest", "standard_sha256", "type", "dimension_minimums", "fingerprint", "sandbox_dir", "applicable", "previous", "round"]) {
    assert.equal(sessionOk(sessionWithout(key)), false, key);
  }
});

test("a Note session validates: a Note has no dimension minimums, so it carries null", () => {
  assert.equal(sessionOk({ ...session, type: "note", dimension_minimums: null }), true);
  assert.equal(sessionOk({ ...session, dimension_minimums: "none" }), false);
  assert.equal(sessionOk({ ...session, dimension_minimums: { soundness: 3 } }), false);
});

test("a session previous needs diff, and role and reviewers are checked", () => {
  const { diff, ...noDiff } = session.previous;
  assert.equal(sessionOk({ ...session, previous: noDiff }), false);
  assert.equal(sessionOk({ ...session, previous: { ...session.previous, diff: "later" } }), false);
  assert.equal(sessionOk({ ...session, role: "editor" }), false);
  assert.equal(sessionOk({ ...session, reviewers: 0 }), false);
  assert.equal(sessionOk({ ...session, round: 0 }), false);
  assert.equal(sessionOk({ ...session, dimension_minimums: { soundness: 3 } }), false);
});

test("a work manifest validates and needs a contribution", () => {
  const v = getValidator("work-manifest");
  const manifest = { contribution: "eval-cost-note", type: "paper", paper_kind: "empirical", briefs: ["briefs/a.md"], runs: ["treat-01"] };
  assert.equal(v(manifest), true);
  const pr = { number: 12, url: "https://example.org/pull/12", branch: "a4e/x", head_commit: "abc123" };
  assert.equal(v({ ...manifest, pull_request: pr }), true);
  assert.equal(v({ ...manifest, pull_request: { ...pr, head_repo: "me/fork" } }), true);
  const { contribution, ...rest } = manifest;
  assert.equal(v(rest), false);
  assert.equal(v({ ...manifest, type: "finding" }), false);
  assert.equal(v({ ...manifest, pull_request: { number: 0, url: "u", branch: "b", head_commit: "c" } }), false);
  assert.equal(v({ ...manifest, runs: "treat-01" }), false);
});

// ---- fix round 1 ---------------------------------------------------------------------------------

test("exit_code 0 with no outputs fails, for live and after-the-fact records", () => {
  assert.equal(runOk(liveWith({ exit_code: 0, outputs: [] })), false);
  assert.equal(runOk({ ...afterRecord, observed: { ...afterRecord.observed, outputs: [] } }), false);
  assert.equal(runOk({ ...afterRecord, observed: { ...afterRecord.observed, outputs: [] }, supplied: { command: "x", exit_code: 1 } }), true);
  assert.equal(runOk({ ...afterRecord, observed: { ...afterRecord.observed, outputs: [] }, supplied: { command: "x", exit_code: "unknown" } }), true);
});

test("a combined dimension score must be an integer from 1 to 4", () => {
  const dims = (soundness) => ({ ...scorecard, combined: { ...scorecard.combined, dimensions: { ...scorecard.combined.dimensions, soundness } } });
  assert.equal(cardOk(dims(3.5)), false);
  assert.equal(cardOk(dims(5)), false);
  assert.equal(cardOk(dims(2)), true);
});

test("a session from round 2 needs previous as an object; a bad handle fails", () => {
  assert.equal(sessionOk({ ...session, round: 2, previous: null }), false);
  assert.equal(sessionOk({ ...session, round: 1, previous: null }), true);
  assert.equal(sessionOk({ ...session, handle: "bad handle" }), false);
  assert.equal(sessionOk({ ...session, handle: "x".repeat(40) }), false);
});

// Stage 2 review M7: a4e run validates a4e-run.yaml (run-input) before the run and writes the record (run-record)
// after it. The two schemas repeat the definitions of what the run input supplies; if they drift, a run input that
// passed could make a record that is refused once the run is over.
test("the run input's definitions and supplied fields are the run record's, so an accepted run input always makes a valid record", async () => {
  const { readFileSync } = await import("node:fs");
  const schema = (name) => JSON.parse(readFileSync(new URL(`../../schemas/${name}.schema.json`, import.meta.url), "utf8"));
  const input = schema("run-input");
  const record = schema("run-record");
  for (const [name, definition] of Object.entries(input.definitions)) assert.deepEqual(definition, record.definitions[name], `definitions.${name}`);
  for (const [field, definition] of Object.entries(input.properties)) {
    if (field === "schema" || field === "experiment_plan") continue; // the run input's own header, and the plan the record hashes
    assert.deepEqual(definition, record.definitions.liveSupplied.properties[field], `supplied.${field}`);
  }
});
