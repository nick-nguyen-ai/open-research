// Task 32: the Write skill's mechanics (lib/write.mjs) and the commands that expose them: the keep rule (M26), the
// ready rule (M27), the evaluation records `evaluate prepare|finish --save` write, `a4e revision`, `a4e work
// snapshot|restore`, and `a4e refs --key`. No test touches the network (refs gets a fake fetch) or the real home
// folder (every session test injects `home`), and every sandbox a test creates is removed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { run } from "../bin/a4e.mjs";
import { sandboxPath } from "../lib/session.mjs";
import { TIMEOUT_MS } from "../lib/refs.mjs";
import {
  EVALUATION_SCHEMA, WriteError, evaluationFromEvaluator, evaluationFromFindings, keepRevision, mustPassIds, ready, restoreWork, snapshotWork
} from "../lib/write.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);
const standard = checks.loadStandard(join(PLUGIN, "standard"));
const NOTE = checks.typeConfig(standard, "note");
const DIMS = ["soundness", "evidence", "clarity", "usefulness"];
const VALID_NOTE = fileURLToPath(new URL("../../../../content/validator/test/fixtures/valid-root/contributions/prompt-cache-evals", import.meta.url));
const ID = "prompt-cache-evals";

const temps = [];
test.after(() => {
  for (const path of temps) rmSync(path, { recursive: true, force: true });
});
const temp = (prefix = "a4e-write-") => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};

const capture = () => {
  const out = { text: "", write: (s) => { out.text += s; return true; } };
  return out;
};
async function a4e(args, opts = {}) {
  const stdout = capture();
  const stderr = capture();
  const code = await run(args, { stdout, stderr, ...opts });
  return { code, stdout: stdout.text, stderr: stderr.text };
}

// The applicable checks of a Note without compares_items, as a session freezes them.
const applicable = checks.applicableChecks(standard, { type: "note" }).map((c) => ({ id: c.id, kind: c.kind, must_pass: c.must_pass }));
const reviewerIds = applicable.filter((c) => c.kind === "reviewer").map((c) => c.id);

// One Evaluator answer: every reviewer check answered, the four dimensions scored.
function reviewer({ failing = [], score = 3 } = {}) {
  return {
    n: 1,
    checks: reviewerIds.map((id) => ({
      id, interpretation: "How this check reads here", expects: "what it expects", shows: "what it shows", pass: !failing.includes(id), evidence: ["index.md#Summary"],
      ...(failing.includes(id) ? { what: `${id} what`, where: `${id} where`, fix: `${id} fix` } : {})
    })),
    dimensions: Object.fromEntries(DIMS.map((d) => [d, { score, rationale: `${d} rationale text`, improvement: `${d} improvement text` }])),
    summary: "A short summary."
  };
}

// An Evaluation (ruling C4: the script failures, then evaluate's result) for the Evaluator's answers.
const evaluated = (opts, typeCfg = NOTE) => ({ scriptFailures: [], ...checks.evaluate(typeCfg, applicable, reviewer(opts)) });
// An Evaluation of a round whose script checks failed: the Evaluator did not run.
const scriptsFailed = (...ids) => ({ scriptFailures: ids, failed: [] });
const MUST = mustPassIds(standard, NOTE);

// ---- keepRevision (M26) -------------------------------------------------------------------------------------------

test("keepRevision rejects a revision that fixes C-R6 but breaks C-S3", () => {
  const before = evaluated({ failing: ["C-R6"] });
  const after = scriptsFailed("C-S3");
  const decision = keepRevision(before, after, MUST);
  assert.equal(decision.keep, false);
  assert.match(decision.reason, /C-S3/);
  assert.match(decision.reason, /passed before and fails now/);
  // The same with the Evaluator answering in both rounds: C-R6 resolved, C-R1 broken.
  const both = keepRevision(evaluated({ failing: ["C-R6"] }), evaluated({ failing: ["C-R1"] }), MUST);
  assert.deepEqual(both, { keep: false, reason: "C-R1 passed before and fails now, although it resolves C-R6" });
});

test("keepRevision rejects a revision with the same failures", () => {
  const decision = keepRevision(evaluated({ failing: ["N4", "N8"] }), evaluated({ failing: ["N4", "N8"] }), MUST);
  assert.equal(decision.keep, false);
  assert.equal(decision.reason, "no failed item is resolved; still failing: N4, N8");
  assert.equal(keepRevision(scriptsFailed("C-S4"), scriptsFailed("C-S4"), MUST).reason, "no failed item is resolved; still failing: C-S4");
});

test("keepRevision keeps a revision that fixes one item and breaks none", () => {
  const decision = keepRevision(evaluated({ failing: ["N4", "N8"] }), evaluated({ failing: ["N8"] }), MUST);
  assert.deepEqual(decision, { keep: true, reason: "resolves N4, and nothing that passed before fails now" });
});

test("keepRevision keeps a revision that clears a script failure although the Evaluator, running for the first time, fails a reviewer check", () => {
  const decision = keepRevision(scriptsFailed("C-S3"), evaluated({ failing: ["N4"] }), MUST);
  assert.deepEqual(decision, { keep: true, reason: "resolves C-S3, and nothing that passed before fails now" });
});

test("keepRevision: a revision that breaks a script check cannot claim reviewer checks it never had answered", () => {
  const decision = keepRevision(evaluated({ failing: ["N4"] }), scriptsFailed("C-S6"), MUST);
  assert.equal(decision.keep, false);
  assert.match(decision.reason, /^C-S6 passed before and fails now$/);
  const unanswered = keepRevision(evaluated({ failing: ["N4"] }), scriptsFailed(), MUST);
  assert.equal(unanswered.keep, false, "N4 is not resolved when the Evaluator did not answer it");
  assert.match(unanswered.reason, /not answered this round: N4/);
});

test("keepRevision: a script finding the revision introduces is a regression even when it names a rule, not a check", () => {
  const decision = keepRevision(scriptsFailed("C-S3"), scriptsFailed("structure"), MUST);
  assert.equal(decision.keep, false);
  assert.match(decision.reason, /^structure passed before and fails now/);
});

test("mustPassIds are the type's must-pass checks, and the dimensions only when the type has minimums", () => {
  for (const id of ["C-S1", "C-S8", "C-R6", "N1.s", "N8", "N5"]) assert.ok(MUST.has(id), id);
  for (const d of DIMS) assert.ok(!MUST.has(d), `${d}: a Note has no minimums`);
  const withMinimums = mustPassIds(standard, { ...NOTE, dimension_minimums: { soundness: 3, evidence: 3, clarity: 2, usefulness: 2 } });
  for (const d of DIMS) assert.ok(withMinimums.has(d), d);
});

// ---- ready (M27) --------------------------------------------------------------------------------------------------

test("ready is false when a test type with minimums has a dimension below its minimum although every check passes", () => {
  const testType = { ...NOTE, reviewers: 1, dimension_minimums: { soundness: 3, evidence: 3, clarity: 2, usefulness: 2 } };
  const evaluation = evaluated({ score: 2 }, testType);
  assert.equal(evaluation.ready_by_checks, true, "every check passes");
  const verdict = ready(evaluation, testType);
  assert.equal(verdict.ready, false);
  assert.deepEqual(verdict.missing.map((m) => [m.id, m.kind]), [["soundness", "dimension"], ["evidence", "dimension"]]);
  assert.equal(verdict.missing[0].fix, "soundness improvement text", "the Evaluator's improvement is the fix");
  // The configuration is read, not assumed: the same scores under the Note's null minimums are ready.
  assert.equal(ready({ ...evaluation, failed: [] }, NOTE).ready, true);
});

test("ready is true for a Note with low dimensions and passing checks", () => {
  const evaluation = evaluated({ score: 1 });
  assert.deepEqual(ready(evaluation, NOTE), { ready: true, missing: [] });
});

test("ready lists each script failure with its fix, the Evaluator when it did not run, and each failed check", () => {
  const record = evaluationFromFindings({
    contribution: ID, type: "note", findings: [
      { file: "/x/index.md", rule: "claims", check: "C-S3", line: 4, message: "marker unknown", fix: "register the claim" },
      { file: "/x", rule: "structure", message: "no index.md", fix: "add an index.md" }
    ]
  });
  assert.deepEqual(record.scriptFailures, ["C-S3", "structure"]);
  assert.deepEqual(ready(record, NOTE).missing, [
    { id: "C-S3", kind: "script", fix: "register the claim" },
    { id: "structure", kind: "script", fix: "add an index.md" },
    { id: "evaluator", kind: "evaluator", fix: "the Evaluator has not answered the reviewer checks: it runs once every script check passes" }
  ]);
  assert.deepEqual(ready(evaluated({ failing: ["N8"] }), NOTE).missing, [{ id: "N8", kind: "check", fix: "N8 fix" }]);
});

// ---- the commands -------------------------------------------------------------------------------------------------

function record(dir, name, evaluation, extra = {}) {
  const file = join(dir, name);
  writeFileSync(file, JSON.stringify({ schema: EVALUATION_SCHEMA, contribution: ID, type: "note", fingerprint: null, evaluated: Array.isArray(evaluation.checks), ...evaluation, ...extra }));
  return file;
}

test("a4e revision prints keep or discard, which draft stands and whether it is ready", async () => {
  const dir = temp();
  const r1 = record(dir, "r1.json", evaluated({ failing: ["N4", "N8"] }));
  const r2 = record(dir, "r2.json", evaluated({ failing: ["N8"] }));
  const r3 = record(dir, "r3.json", scriptsFailed("C-S3"));
  const r4 = record(dir, "r4.json", evaluated({ score: 1 }));
  const kept = await a4e(["revision", "--before", r1, "--after", r2]);
  assert.equal(kept.code, 0, kept.stderr);
  assert.equal(kept.stdout, "keep: resolves N4, and nothing that passed before fails now\nthe draft that stands is the revision (--after)\nnot ready: 1 item(s) missing\nmissing: N8 (check): N8 fix\n");
  const discarded = await a4e(["revision", "--before", r2, "--after", r3]);
  assert.equal(discarded.code, 0);
  assert.match(discarded.stdout, /^discard: C-S3 passed before and fails now\nthe draft that stands is the one before the revision \(--before\): restore it from its snapshot\nnot ready: 1 item\(s\) missing\nmissing: N8 \(check\): N8 fix\n$/);
  const first = await a4e(["revision", "--after", r4]);
  assert.equal(first.stdout, "ready\n", "a first round has no keep decision");
});

test("a4e revision refuses what is not an evaluation record, two drafts, and a missing --after", async () => {
  const dir = temp();
  const good = record(dir, "good.json", evaluated());
  const other = record(dir, "other.json", evaluated(), { contribution: "another-note" });
  const notRecord = join(dir, "x.json");
  writeFileSync(notRecord, JSON.stringify({ mode: "evaluator", findings: {} }));
  const bad = await a4e(["revision", "--after", notRecord]);
  assert.equal(bad.code, 2);
  assert.match(bad.stderr, /is not an evaluation record: save one with --save/);
  const mixed = await a4e(["revision", "--before", good, "--after", other]);
  assert.equal(mixed.code, 2);
  assert.match(mixed.stderr, /compare two rounds of the same draft/);
  assert.equal((await a4e(["revision", "--before", good])).code, 2);
  const unknownType = record(dir, "tutorial.json", evaluated(), { type: "tutorial" });
  const refused = await a4e(["revision", "--after", unknownType]);
  assert.equal(refused.code, 2);
  assert.match(refused.stderr, /Tutorials are not available/);
});

// A work folder made by `work init`, with an index.md and an evidence file.
async function workFolder() {
  const project = temp("a4e-write-project-");
  const init = await a4e(["work", "init", project, "--id", "my-note", "--type", "note"]);
  assert.equal(init.code, 0, init.stderr);
  const dir = init.stdout.trim();
  writeFileSync(join(dir, "index.md"), "---\nid: my-note\n---\n\nFirst draft.\r\n");
  writeFileSync(join(dir, "evidence", "claims.yaml"), "[]\n");
  return { project, dir };
}

test("work snapshot and work restore bring a work folder back byte for byte", async () => {
  const { project, dir } = await workFolder();
  const snap = join(project, ".a4e", "write", "my-note", "round-1", "snapshot");
  const made = await a4e(["work", "snapshot", dir, "--to", snap]);
  assert.equal(made.code, 0, made.stderr);
  assert.match(made.stdout, /^snapshot of 3 file\(s\) in /);
  const before = readFileSync(join(dir, "index.md"));
  // A revision: one file changed, one added in a new folder, one removed.
  writeFileSync(join(dir, "index.md"), "---\nid: my-note\n---\n\nRevised.\n");
  mkdirSync(join(dir, "figures", "extra"));
  writeFileSync(join(dir, "figures", "extra", "plot.txt"), "new");
  rmSync(join(dir, "evidence", "claims.yaml"));
  const restored = await a4e(["work", "restore", dir, "--from", snap]);
  assert.equal(restored.code, 0, restored.stderr);
  assert.match(restored.stdout, /3 file\(s\), 1 removed that the snapshot did not hold/);
  assert.ok(readFileSync(join(dir, "index.md")).equals(before), "byte for byte, CRLF kept");
  assert.equal(readFileSync(join(dir, "evidence", "claims.yaml"), "utf8"), "[]\n");
  assert.ok(!existsSync(join(dir, "figures", "extra")), "a folder the revision added is gone");
  assert.ok(existsSync(join(dir, "figures")), "the work folder's own figures/ stays");
});

test("work snapshot refuses a target inside the work folder or one that exists; restore refuses a snapshot that changed", async () => {
  const { project, dir } = await workFolder();
  const inside = await a4e(["work", "snapshot", dir, "--to", join(dir, "snap")]);
  assert.equal(inside.code, 2);
  assert.match(inside.stderr, /must be outside the work folder/);
  const snap = join(project, "snap");
  assert.equal((await a4e(["work", "snapshot", dir, "--to", snap])).code, 0);
  assert.match((await a4e(["work", "snapshot", dir, "--to", snap])).stderr, /already exists/);
  writeFileSync(join(snap, "index.md"), "tampered");
  const refused = await a4e(["work", "restore", dir, "--from", snap]);
  assert.equal(refused.code, 2);
  assert.match(refused.stderr, /changed after it was made/);
  assert.equal(readFileSync(join(dir, "index.md"), "utf8"), "---\nid: my-note\n---\n\nFirst draft.\r\n", "nothing was touched");
  assert.throws(() => snapshotWork(project, join(project, "x")), WriteError, "a folder without a4e.yaml is not a work folder");
  assert.throws(() => restoreWork(dir, project), WriteError, "a folder that is not a snapshot");
});

const fakeExec = async (cmd) => {
  if (cmd === "claude") return { stdout: "2.1.331 (Claude Code)\n" };
  throw Object.assign(new Error(`${cmd} is not available in tests`), { code: "ENOENT" });
};

test("evaluate prepare --save records the script findings of a round; a path inside the folder is refused first", async () => {
  const work = temp();
  const dir = join(work, ID);
  cpSync(VALID_NOTE, dir, { recursive: true });
  writeFileSync(join(dir, "index.md"), readFileSync(join(dir, "index.md"), "utf8").replace("## Limitations", "## Limits"));
  const home = join(work, "home");
  const inside = await a4e(["evaluate", "prepare", dir, "--handle", "nick-l", "--save", join(dir, "round-1.json")], { home, exec: fakeExec });
  assert.equal(inside.code, 2);
  assert.match(inside.stderr, /is inside/);
  const file = join(work, "rounds", "round-1.json");
  const r = await a4e(["evaluate", "prepare", dir, "--handle", "nick-l", "--save", file], { home, exec: fakeExec });
  assert.equal(r.code, 1, r.stderr);
  const printed = JSON.parse(r.stdout);
  assert.equal(printed.status, "script-findings");
  assert.equal(printed.saved, file);
  const saved = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(saved.schema, EVALUATION_SCHEMA);
  assert.equal(saved.contribution, ID);
  assert.equal(saved.type, "note");
  assert.equal(saved.evaluated, false);
  assert.ok(saved.scriptFailures.includes("C-S2"), JSON.stringify(saved.scriptFailures));
  assert.match(saved.fingerprint, /^v1:[0-9a-f]{64}$/);
  const again = await a4e(["evaluate", "prepare", dir, "--handle", "nick-l", "--save", file], { home, exec: fakeExec });
  assert.match(again.stderr, /already exists/, "each round saves to a new file");
});

test("evaluate finish --save writes the round's evaluation record; a path in the sandbox is refused and the session stays open", async () => {
  const work = temp();
  const dir = join(work, ID);
  cpSync(VALID_NOTE, dir, { recursive: true });
  const home = join(work, "home");
  const prep = await a4e(["evaluate", "prepare", dir, "--handle", "nick-l", "--save", join(work, "unused.json")], { home, exec: fakeExec });
  assert.equal(prep.code, 0, prep.stderr);
  const { sessionId, sandboxDir } = JSON.parse(prep.stdout);
  temps.push(sandboxDir);
  assert.ok(!existsSync(join(work, "unused.json")), "a ready prepare saves nothing");
  const reply = join(work, "evaluator.json");
  const session = JSON.parse(readFileSync(join(home, ".a4e", "sessions", `${sessionId}.json`), "utf8"));
  const answer = reviewer({ failing: ["N8"] });
  delete answer.n;
  answer.checks = session.applicable.filter((c) => c.kind === "reviewer").map((c) => answer.checks.find((a) => a.id === c.id) ?? {
    id: c.id, interpretation: "How this check reads here", expects: "e", shows: "s", pass: true, evidence: ["index.md#Summary"]
  });
  writeFileSync(reply, JSON.stringify(answer));
  const refused = await a4e(["evaluate", "finish", "--session", sessionId, "--output", reply, "--save", join(sandboxPath(sessionId), "x.json")], { home, exec: fakeExec });
  assert.equal(refused.code, 2);
  assert.match(refused.stderr, /is inside/);
  assert.ok(existsSync(join(home, ".a4e", "sessions", `${sessionId}.json`)), "the session is still open");
  const file = join(work, "rounds", "round-1.json");
  const done = await a4e(["evaluate", "finish", "--session", sessionId, "--output", reply, "--save", file], { home, exec: fakeExec });
  assert.equal(done.code, 1, done.stderr);
  const printed = JSON.parse(done.stdout);
  assert.equal(printed.saved, file);
  const saved = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(saved.evaluated, true);
  assert.equal(saved.fingerprint, session.fingerprint);
  assert.deepEqual(saved.failed.map((f) => f.id), ["N8"]);
  assert.deepEqual(saved, evaluationFromEvaluator({ contribution: ID, type: "note", fingerprint: session.fingerprint, findings: printed.findings }));
  // ready() agrees with finish's own findings.ready.
  assert.equal(ready(saved, NOTE).ready, printed.findings.ready);
  assert.ok(!existsSync(sandboxDir), "finish removed the sandbox");
});

// ---- refs --key ---------------------------------------------------------------------------------------------------

const entry = (key, value) => `- key: ${key}\n  title: "Scaling Laws for Neural Language Models"\n  year: 2020\n  identifier:\n    kind: doi\n    value: "${value}"\n  checked:\n    status: unchecked\n`;
const crossref = () => new Response(JSON.stringify({ message: { title: ["Scaling Laws for Neural Language Models"], issued: { "date-parts": [[2020]] } } }), { status: 200 });
const fakeSleep = (ms) => (ms === TIMEOUT_MS ? new Promise(() => {}) : Promise.resolve());

test("a4e refs --key resolves only that reference and leaves every other entry as it was; an unknown key is exit 2", async () => {
  const dir = temp();
  mkdirSync(join(dir, "evidence"));
  const file = join(dir, "evidence", "references.yaml");
  const earlier = entry("first", "10.1000/first").replace("    status: unchecked\n", "    status: resolved\n    method: crossref\n    date: 2026-11-01\n    metadata: equivalent\n");
  writeFileSync(file, earlier + entry("second", "10.1000/second"));
  const calls = [];
  const fetch = async (url) => {
    calls.push(String(url));
    return crossref();
  };
  const r = await a4e(["refs", dir, "--key", "second"], { fetch, sleep: fakeSleep, now: () => new Date("2026-12-03T10:00:00Z") });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(calls, ["https://api.crossref.org/works/10.1000/second"]);
  assert.match(r.stdout, /^second: resolved \(crossref\), metadata equivalent\nresults recorded in evidence\/references\.yaml\n1 reference: 1 resolved/);
  const written = checks.parseYaml(readFileSync(file, "utf8"));
  assert.deepEqual(written[0].checked, { status: "resolved", method: "crossref", date: "2026-11-01", metadata: "equivalent" }, "the other entry is untouched");
  assert.equal(written[1].checked.status, "resolved");
  const missing = await a4e(["refs", dir, "--key", "third"], { fetch, sleep: fakeSleep });
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /no reference in evidence\/references\.yaml has the key "third"; add its entry first, with checked: \{ status: unchecked \}/);
  assert.equal(calls.length, 1, "nothing was sent for an unknown key");
});
