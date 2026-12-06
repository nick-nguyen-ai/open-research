import { test } from "node:test";
import assert from "node:assert/strict";
import { runField } from "../src/runs.js";

const live = {
  id: "treat-01",
  recorded: "live",
  role: "treatment",
  observed: {
    command: "python eval.py",
    code: { repository: "https://example.org/r.git", commit: "abc123", dirty: false },
    runtime: "python 3.12.4",
    started: "2026-11-20T09:14:00Z",
    ended: "2026-11-20T09:52:10Z",
    exit_code: 0,
    outputs: [{ path: "results/treat-01/scores.json", sha256: "a".repeat(64) }]
  },
  supplied: { seeds: [0, 1] }
};

const after = {
  id: "base-01",
  recorded: "after-the-fact",
  role: "baseline",
  observed: { outputs: [], recorded_at: "2026-12-02T10:00:00Z" },
  supplied: { command: "python old.py", exit_code: "unknown", runtime: "unknown" }
};

test("runField returns the observed value of a live record", () => {
  assert.equal(runField(live, "command"), "python eval.py");
  assert.equal(runField(live, "exit_code"), 0);
  assert.deepEqual(runField(live, "outputs"), live.observed.outputs);
  assert.equal(runField(live, "code").dirty, false);
});

test("runField falls back to the supplied value of an after-the-fact record", () => {
  assert.equal(runField(after, "command"), "python old.py");
  assert.equal(runField(after, "exit_code"), "unknown");
  assert.equal(runField(after, "runtime"), "unknown");
  assert.deepEqual(runField(after, "outputs"), []);
});

test("runField is undefined for a field neither part holds, and an observed value wins", () => {
  assert.equal(runField(after, "started"), undefined);
  const both = { ...after, observed: { ...after.observed, command: "observed" } };
  assert.equal(runField(both, "command"), "observed");
  assert.equal(runField({}, "command"), undefined);
  assert.equal(runField(null, "command"), undefined);
});

test("runField refuses a name that is not a run field", () => {
  assert.throws(() => runField(live, "role"), /not a run field/);
});
