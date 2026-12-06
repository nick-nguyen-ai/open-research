// Task 32: the Write skill's mechanics (lib/write.mjs) and the commands that expose them: the keep rule (M26), the
// ready rule (M27), the evaluation records `evaluate prepare|finish --save` write, `a4e revision`, `a4e work
// snapshot|restore`, and `a4e refs --key`. No test touches the network (refs gets a fake fetch) or the real home
// folder (every session test injects `home`), and every sandbox a test creates is removed.
import { test } from "node:test";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { HELP, run } from "../bin/a4e.mjs";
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
    contribution: ID, type: "note", fingerprint: `v1:${"0".repeat(64)}`, manifest: [], standard, findings: [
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

const STANDARD = { criteria_version: standard.version.criteria_version, sha256: standard.sha256 };

// A work folder made by `work init` holding the valid Note: a draft every script check passes.
async function noteWork() {
  const project = temp("a4e-write-project-");
  const init = await a4e(["work", "init", project, "--id", ID, "--type", "note"]);
  assert.equal(init.code, 0, init.stderr);
  const dir = init.stdout.trim();
  cpSync(VALID_NOTE, dir, { recursive: true });
  return { project, dir };
}

// An evaluation record of the work folder as it is now, written by hand: what a record from --save holds. This is
// also the stated limit of revision: a record that names the right draft and standard is accepted, whoever wrote it.
function record(dir, file, evaluation, extra = {}) {
  const frontmatter = checks.loadContribution(dir).contributions[0].frontmatter;
  const asked = checks.applicableChecks(standard, frontmatter).filter((c) => c.kind === "reviewer").map((c) => c.id);
  const isEvaluated = Array.isArray(evaluation.checks);
  writeFileSync(file, JSON.stringify({
    schema: EVALUATION_SCHEMA, contribution: ID, type: "note", fingerprint: checks.fingerprint(dir), ...contentOf(dir), standard: STANDARD, evaluated: isEvaluated,
    ...(isEvaluated ? { applicable: asked } : {}), ...evaluation, ...extra
  }));
  return file;
}

// What a record holds besides the fingerprint (fix round 2): the hash of each draft file, and one hash of everything
// else the fingerprint covers, both from the folder's manifest, so revision can tell a draft change from an
// evidence change.
const DRAFT = ["index.md", "evidence/claims.yaml", "evidence/references.yaml"];
function contentOf(dir) {
  const manifest = checks.manifest(dir);
  return {
    draft: Object.fromEntries(manifest.filter((e) => DRAFT.includes(e.path)).map((e) => [e.path, e.sha256])),
    rest: createHash("sha256").update(JSON.stringify(manifest.filter((e) => !DRAFT.includes(e.path)))).digest("hex")
  };
}

const edit = (dir, from, to) => writeFileSync(join(dir, "index.md"), readFileSync(join(dir, "index.md"), "utf8").replace(from, to));

test("a4e revision prints keep or discard, which draft stands and whether it is ready; a discard restores the snapshot", async () => {
  const { project, dir } = await noteWork();
  const rounds = join(project, "rounds");
  mkdirSync(rounds);
  // Round 1: the draft as it is, snapshotted, the Evaluator failing N4 and N8.
  assert.equal((await a4e(["work", "snapshot", dir, "--to", join(rounds, "s1")])).code, 0);
  const r1 = record(dir, join(rounds, "r1.json"), evaluated({ failing: ["N4", "N8"] }));
  const draft1 = readFileSync(join(dir, "index.md"));
  // Round 2: a revision that resolves N4 is kept, and the folder is left alone.
  edit(dir, "## Summary", "## Summary\n");
  const r2 = record(dir, join(rounds, "r2.json"), evaluated({ failing: ["N8"] }));
  const draft2 = readFileSync(join(dir, "index.md"));
  const kept = await a4e(["revision", "--work-dir", dir, "--before", r1, "--snapshot", join(rounds, "s1"), "--after", r2]);
  assert.equal(kept.code, 0, kept.stderr);
  assert.equal(kept.stdout, "keep: resolves N4, and nothing that passed before fails now\nthe draft that stands is the revision (--after); the work folder is left as it is\nnot ready: 1 item(s) missing\nmissing: N8 (check): N8 fix\n");
  assert.ok(readFileSync(join(dir, "index.md")).equals(draft2));
  // Round 3: a revision that breaks C-S3 is discarded, and revision itself restores the round-2 draft.
  assert.equal((await a4e(["work", "snapshot", dir, "--to", join(rounds, "s2")])).code, 0);
  edit(dir, "## Summary", "## Summary\n\n");
  const r3 = record(dir, join(rounds, "r3.json"), scriptsFailed("C-S3"));
  const discarded = await a4e(["revision", "--work-dir", dir, "--before", r2, "--snapshot", join(rounds, "s2"), "--after", r3]);
  assert.equal(discarded.code, 0, discarded.stderr);
  assert.equal(discarded.stdout, "discard: C-S3 passed before and fails now\nrestored 2 draft file(s) from the snapshot; runs, results and figures were not touched\nthe draft that stands is the one before the revision (--before), now back in the work folder\nnot ready: 1 item(s) missing\nmissing: N8 (check): N8 fix\n");
  assert.ok(readFileSync(join(dir, "index.md")).equals(draft2), "the kept draft is back, byte for byte");
  assert.ok(!readFileSync(join(dir, "index.md")).equals(draft1));
  // A first round has no keep decision.
  const fresh = await noteWork();
  const first = await a4e(["revision", "--work-dir", fresh.dir, "--after", record(fresh.dir, join(fresh.project, "r.json"), evaluated({ score: 1 }))]);
  assert.equal(first.stdout, "the draft that stands is the one in the work folder, as --after evaluated it\nready\n");
});

test("a4e revision is bound to the draft: other contribution, other type, stale fingerprint, other standard, missing fields and uncovered checks are refused with their cause", async () => {
  const { project, dir } = await noteWork();
  const f = (name) => join(project, name);
  const refused = async (args, pattern) => {
    const r = await a4e(["revision", "--work-dir", dir, ...args]);
    assert.equal(r.code, 2, `${args.join(" ")}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, pattern);
    assert.equal(r.stdout, "");
  };
  // The reviewer's probe: a record typed by hand with nothing in it is not ready, it is refused.
  writeFileSync(f("bare.json"), JSON.stringify({ schema: EVALUATION_SCHEMA, contribution: ID, type: "note", scriptFailures: [], failed: [], checks: [] }));
  await refused(["--after", f("bare.json")], /--after is not a usable evaluation record: no fingerprint of the draft; no hashes of the draft files; no hash of the evidence; no standard version and hash; no evaluated field/);
  writeFileSync(f("notjson.json"), "{");
  await refused(["--after", f("notjson.json")], /--after is not JSON/);
  writeFileSync(f("other-shape.json"), JSON.stringify({ mode: "evaluator", findings: {} }));
  await refused(["--after", f("other-shape.json")], /--after is not an evaluation record \(no "schema"/);
  await refused(["--after", record(dir, f("other.json"), evaluated(), { contribution: "another-note" })], /--after is an evaluation of another-note, not of the work folder prompt-cache-evals/);
  await refused(["--after", record(dir, f("report.json"), evaluated(), { type: "technical-report" })], /Technical reports are not available/);
  await refused(["--after", record(dir, f("old-standard.json"), evaluated(), { standard: { ...STANDARD, sha256: "0".repeat(64) } })], /--after was evaluated under version .* of the standard \(hash 000000000000\), and the plugin now has version/);
  await refused(["--after", record(dir, f("old-version.json"), evaluated(), { standard: { ...STANDARD, criteria_version: "2000.1.1" } })], /under version 2000\.1\.1/);
  const empty = evaluated();
  await refused(["--after", record(dir, f("empty-checks.json"), { ...empty, checks: [] })], /--after has no answer for /);
  await refused(["--after", record(dir, f("not-asked.json"), empty, { applicable: ["N4"] })], /does not cover the reviewer checks every note is asked/);
  await refused(["--after", record(dir, f("strange.json"), empty, { applicable: [...reviewerIds, "X9"] })], /lists X9 among the checks asked/);
  // A record of the draft before it was edited again (the reviewer's stale --after) is refused.
  const stale = record(dir, f("stale.json"), evaluated());
  edit(dir, "## Summary", "## Summary\n");
  await refused(["--after", stale], /--after is not an evaluation of the work folder as it is now: the folder changed after it was evaluated/);
  // --before of a different type, and a snapshot of another draft.
  const snap = f("snap");
  assert.equal((await a4e(["work", "snapshot", dir, "--to", snap])).code, 0);
  const now = record(dir, f("now.json"), evaluated());
  const typed = record(dir, f("typed.json"), evaluated(), { type: "paper" });
  await refused(["--before", typed, "--snapshot", snap, "--after", now], /--before is an evaluation of a paper, and the draft is now a note/);
  const older = record(dir, f("older.json"), evaluated(), { draft: { "index.md": "1".repeat(64) } });
  await refused(["--before", older, "--snapshot", snap, "--after", now], /--snapshot does not hold the draft --before evaluated/);
  const usage = await a4e(["revision", "--work-dir", dir, "--before", now, "--after", now]);
  assert.equal(usage.code, 2);
  assert.match(usage.stderr, /--before and --snapshot go together/);
  assert.equal((await a4e(["revision", "--after", now])).code, 2, "--work-dir is required");
  // The reviewer's other probe: --before with script failures, --after with another fingerprint and empty checks.
  const scripts = record(dir, f("scripts.json"), scriptsFailed("C-S3"));
  await refused(["--before", scripts, "--snapshot", snap, "--after", record(dir, f("hollow.json"), { ...empty, checks: [] }, { fingerprint: `v1:${"2".repeat(64)}` })], /--after is not an evaluation of the work folder as it is now/);
});

test("evaluate prepare --save on a draft with no type in its frontmatter writes a record revision can read, typed from a4e.yaml", async () => {
  const { project, dir } = await noteWork();
  edit(dir, "type: note\n", "");
  const file = join(project, "rounds", "round-1.json");
  const r = await a4e(["evaluate", "prepare", dir, "--handle", "nick-l", "--save", file], { home: join(project, "home"), exec: fakeExecForSave });
  assert.equal(r.code, 1, r.stderr);
  const saved = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(saved.type, "note");
  assert.ok(saved.scriptFailures.length > 0, "the missing type is itself a script failure the record carries");
  const decision = await a4e(["revision", "--work-dir", dir, "--after", file]);
  assert.equal(decision.code, 0, decision.stderr);
  assert.match(decision.stdout, /^the draft that stands is the one in the work folder, as --after evaluated it\nnot ready: /);
  // A folder with neither a type nor an a4e.yaml: --save is refused with the true cause, before prepare runs.
  const bare = join(temp(), ID);
  cpSync(VALID_NOTE, bare, { recursive: true });
  edit(bare, "type: note\n", "");
  const refused = await a4e(["evaluate", "prepare", bare, "--handle", "nick-l", "--save", join(project, "x.json")], { home: join(project, "home"), exec: fakeExecForSave });
  assert.equal(refused.code, 2);
  assert.match(refused.stderr, /the draft names no type in its frontmatter and the folder has no a4e\.yaml/);
});

const fakeExecForSave = async (cmd) => {
  throw Object.assign(new Error(`${cmd} is not available in tests`), { code: "ENOENT" });
};

test("evaluate prepare --save saves nothing when the folder changes while prepare runs, and HELP states it with the unreadable-file exit", async () => {
  const { project, dir } = await noteWork();
  edit(dir, "## Limitations", "## Limits"); // a failing script check, so prepare would save its findings
  const save = join(project, "r1.json");
  // The handle lookup runs after --save has taken the folder's fingerprint and before prepare reads the folder: the
  // change made here is what another program editing the folder at that moment would leave.
  const exec = async (cmd) => {
    if (cmd !== "git") throw Object.assign(new Error(`${cmd} is not available in tests`), { code: "ENOENT" });
    edit(dir, "## Summary", "## Summary\n");
    return { stdout: "nick-l\n" };
  };
  const r = await a4e(["evaluate", "prepare", dir, "--save", save], { home: join(project, "home"), exec });
  assert.equal(r.code, 2, r.stdout + r.stderr);
  assert.equal(r.stdout, "", "no status object: nothing was saved");
  assert.equal(r.stderr, "a4e: --save: the folder changed while prepare ran, so nothing was saved; make sure nothing else is editing it and prepare again\n");
  assert.ok(!existsSync(save));
  const help = HELP.replace(/\s+/g, " ");
  const block = help.slice(help.indexOf("a4e evaluate prepare"), help.indexOf("a4e review finish"));
  assert.match(block, /--save is refused \(exit 2, before prepare runs\) when the folder cannot be fingerprinted or the draft names no type/);
  assert.match(block, /exit 2, after prepare ran, nothing saved\) when the folder changed while prepare ran/);
  assert.match(block, /a file that cannot be read or written \(held open by another program\) exits 2 with its error code/);
});

test("work snapshot and work restore bring the draft files back byte for byte and leave evidence added since", async () => {
  const { project, dir } = await noteWork();
  const snap = join(project, ".a4e", "write", ID, "round-1", "snapshot");
  const made = await a4e(["work", "snapshot", dir, "--to", snap]);
  assert.equal(made.code, 0, made.stderr);
  assert.match(made.stdout, /^snapshot of \d draft file\(s\) in /);
  const manifest = JSON.parse(readFileSync(join(snap, ".a4e-snapshot.json"), "utf8"));
  assert.equal(manifest.contribution, ID);
  assert.ok(!("fingerprint" in manifest), "a snapshot is bound to the draft files it holds, not to the whole folder");
  assert.ok(manifest.files.every((x) => ["index.md", "evidence/claims.yaml", "evidence/references.yaml"].includes(x.path)), "draft files only");
  writeFileSync(join(dir, "index.md"), readFileSync(join(dir, "index.md"), "utf8").replace(/\n/g, "\r\n"));
  const crlf = readFileSync(join(dir, "index.md"));
  rmSync(join(snap), { recursive: true });
  assert.equal((await a4e(["work", "snapshot", dir, "--to", snap])).code, 0);
  // A revision edits the draft and adds a reference; meanwhile a run record and a figure are added.
  writeFileSync(join(dir, "index.md"), "revised\n");
  const refsFile = join(dir, "evidence", "references.yaml");
  const hadRefs = existsSync(refsFile);
  writeFileSync(refsFile, `${hadRefs ? readFileSync(refsFile, "utf8") : ""}- key: added-later\n  title: "A source"\n  identifier: { kind: url, value: "https://example.org/a" }\n  checked: { status: unchecked }\n`);
  mkdirSync(join(dir, "evidence", "runs"), { recursive: true });
  writeFileSync(join(dir, "evidence", "runs", "late-run.yaml"), "id: late-run\n");
  writeFileSync(join(dir, "figures", "late.png"), "png");
  const restored = await a4e(["work", "restore", dir, "--from", snap]);
  assert.equal(restored.code, 0, restored.stderr);
  assert.match(restored.stdout, /^restored \d draft file\(s\) from the snapshot.*; runs, results and figures were not touched\nreferences removed with the draft: added-later \(add them again if the restored draft needs them\)\n$/);
  assert.ok(readFileSync(join(dir, "index.md")).equals(crlf), "byte for byte, CRLF kept");
  assert.equal(readFileSync(join(dir, "evidence", "runs", "late-run.yaml"), "utf8"), "id: late-run\n", "a run record added after the snapshot stays");
  assert.ok(existsSync(join(dir, "figures", "late.png")), "a figure added after the snapshot stays");
  assert.ok(existsSync(join(dir, "a4e.yaml")));
  assert.deepEqual(readdirSync(join(dir, "..")).filter((n) => n.startsWith(".")), [], "no staging folder is left beside the work folder");
});

test("work snapshot and restore refuse a target or snapshot inside the work folder, another work folder's snapshot, and a snapshot that changed", async () => {
  const { project, dir } = await noteWork();
  const inside = await a4e(["work", "snapshot", dir, "--to", join(dir, "snap")]);
  assert.equal(inside.code, 2);
  assert.match(inside.stderr, /must be outside the work folder/);
  const snap = join(project, "snap");
  assert.equal((await a4e(["work", "snapshot", dir, "--to", snap])).code, 0);
  assert.match((await a4e(["work", "snapshot", dir, "--to", snap])).stderr, /already exists/);
  // The reviewer's probe: a snapshot moved inside the work folder is refused, and nothing is deleted.
  const draft = readFileSync(join(dir, "index.md"));
  cpSync(snap, join(dir, "figures", "snap"), { recursive: true });
  const fromInside = await a4e(["work", "restore", dir, "--from", join(dir, "figures", "snap")]);
  assert.equal(fromInside.code, 2);
  assert.match(fromInside.stderr, /the snapshot is inside the work folder/);
  assert.ok(existsSync(join(dir, "figures", "snap", "index.md")), "the snapshot inside is untouched");
  assert.ok(readFileSync(join(dir, "index.md")).equals(draft));
  // A snapshot of another work folder: a refusal, exit 1.
  const other = await a4e(["work", "init", project, "--id", "another-note", "--type", "note"]);
  const otherDir = other.stdout.trim();
  const wrong = await a4e(["work", "restore", otherDir, "--from", snap]);
  assert.equal(wrong.code, 1, wrong.stderr);
  assert.match(wrong.stderr, /the snapshot is of the work folder prompt-cache-evals, not of another-note; nothing was restored/);
  writeFileSync(join(snap, "index.md"), "tampered");
  const changed = await a4e(["work", "restore", dir, "--from", snap]);
  assert.equal(changed.code, 2);
  assert.match(changed.stderr, /changed after it was made/);
  assert.ok(readFileSync(join(dir, "index.md")).equals(draft), "nothing was touched");
  assert.throws(() => snapshotWork(project, join(project, "x"), { contribution: ID }), WriteError, "a folder without a4e.yaml is not a work folder");
  assert.throws(() => restoreWork(dir, project, { contribution: ID }), WriteError, "a folder that is not a snapshot");
});

test("a path or key the safety scan flags is refused by kind before it is used, and never printed", async () => {
  const { project, dir } = await noteWork();
  const secret = "AKIAZ3MHALQ4QRT7XWBN";
  const cases = [
    ["work", "snapshot", dir, "--to", join(project, secret)],
    ["work", "restore", dir, "--from", join(project, secret)],
    ["revision", "--work-dir", dir, "--after", join(project, `${secret}.json`)],
    ["revision", "--work-dir", dir, "--after", join(project, "a.json"), "--before", join(project, `${secret}.json`), "--snapshot", join(project, "s")],
    ["revision", "--work-dir", dir, "--after", join(project, "a.json"), "--before", join(project, "b.json"), "--snapshot", join(project, secret)],
    ["evaluate", "prepare", dir, "--handle", "nick-l", "--save", join(project, `${secret}.json`)],
    ["evaluate", "finish", "--session", "x", "--output", join(project, "o.json"), "--save", join(project, `${secret}.json`)],
    ["refs", dir, "--key", secret]
  ];
  writeFileSync(join(project, "o.json"), "{}");
  for (const args of cases) {
    const r = await a4e(args, { home: join(project, "home"), exec: fakeExecForSave, fetch: async () => { throw new Error("no request"); } });
    assert.equal(r.code, 1, `${args.slice(0, 2).join(" ")}: ${r.stderr}`);
    assert.match(r.stderr, /the safety scan found:\n  --?[a-z -]+: secret/);
    assert.ok(!(r.stdout + r.stderr).includes(secret), "the value is never printed");
  }
  assert.ok(!existsSync(join(project, secret)) && !existsSync(join(project, `${secret}.json`)), "nothing was written");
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
  assert.match(inside.stderr, /is inside the work folder or the sandbox/);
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
  assert.deepEqual(saved.standard, { criteria_version: standard.version.criteria_version, sha256: standard.sha256 });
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
  assert.match(refused.stderr, /is inside the work folder or the sandbox/);
  assert.ok(existsSync(join(home, ".a4e", "sessions", `${sessionId}.json`)), "the session is still open");
  // A record that cannot be written (its folder is a file) keeps the session too, so the round is not lost.
  writeFileSync(join(work, "plain-file"), "x");
  const blocked = join(work, "plain-file", "round-1.json");
  const unwritable = await a4e(["evaluate", "finish", "--session", sessionId, "--output", reply, "--save", blocked], { home, exec: fakeExec });
  assert.equal(unwritable.code, 2);
  assert.match(unwritable.stderr, /the evaluation record could not be written to the --save path \([A-Z]+\); the session is kept: finish again with another --save\n$/);
  assert.equal(unwritable.stdout, "");
  assert.ok(existsSync(join(home, ".a4e", "sessions", `${sessionId}.json`)), "the session is still open after a failed write");
  const file = join(work, "rounds", "round-1.json");
  const done = await a4e(["evaluate", "finish", "--session", sessionId, "--output", reply, "--save", file], { home, exec: fakeExec });
  assert.equal(done.code, 1, done.stderr);
  const printed = JSON.parse(done.stdout);
  assert.equal(printed.saved, file);
  const saved = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(saved.evaluated, true);
  assert.equal(saved.fingerprint, session.fingerprint);
  assert.deepEqual(saved.failed.map((f) => f.id), ["N8"]);
  assert.deepEqual(saved, evaluationFromEvaluator({ session, findings: printed.findings }));
  assert.deepEqual(saved.standard, { criteria_version: session.criteria_version, sha256: session.standard_sha256 });
  assert.deepEqual(saved.applicable, session.applicable.filter((c) => c.kind === "reviewer").map((c) => c.id));
  assert.ok(!existsSync(blocked));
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
  assert.match(r.stdout, /^second: resolved \(crossref\), metadata equivalent\nresults recorded in evidence\/references\.yaml\n1 reference \(only --key second was checked\): 1 resolved/);
  const written = checks.parseYaml(readFileSync(file, "utf8"));
  assert.deepEqual(written[0].checked, { status: "resolved", method: "crossref", date: "2026-11-01", metadata: "equivalent" }, "the other entry is untouched");
  assert.equal(written[1].checked.status, "resolved");
  const missing = await a4e(["refs", dir, "--key", "third"], { fetch, sleep: fakeSleep });
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /no reference in evidence\/references\.yaml has the key "third"; add its entry first, with checked: \{ status: unchecked \}/);
  assert.equal(calls.length, 1, "nothing was sent for an unknown key");
});

test("refs --key writes the file exactly as a whole-file run would when the other entries are unchanged", async () => {
  const fetch = async () => crossref();
  const opts = { fetch, sleep: fakeSleep, now: () => new Date("2026-12-03T10:00:00Z") };
  const make = () => {
    const dir = temp();
    mkdirSync(join(dir, "evidence"));
    const done = entry("first", "10.1000/first").replace("    status: unchecked\n", "    status: resolved\n    method: crossref\n    date: 2026-12-03\n    metadata: equivalent\n");
    writeFileSync(join(dir, "evidence", "references.yaml"), `# sources\n${done}${entry("second", "10.1000/second")}`);
    return dir;
  };
  const one = make();
  const all = make();
  assert.equal((await a4e(["refs", one, "--key", "second"], opts)).code, 0);
  assert.equal((await a4e(["refs", all], opts)).code, 0);
  assert.equal(readFileSync(join(one, "evidence", "references.yaml"), "utf8"), readFileSync(join(all, "evidence", "references.yaml"), "utf8"));
});

test("restore leaves the work folder byte for byte as it was when the swap fails, prints no raw file system text and leaves nothing beside it", async () => {
  const { project, dir } = await noteWork();
  const snap = join(project, "snap");
  assert.equal((await a4e(["work", "snapshot", dir, "--to", snap])).code, 0);
  edit(dir, "## Summary", "## Summary\n");
  const before = readFileSync(join(dir, "index.md"));
  const beside = () => readdirSync(join(dir, "..")).filter((n) => n.startsWith("."));
  const failing = (which) => {
    let n = 0;
    return (from, to) => {
      n += 1;
      if (n === which) throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}' -> '${to}'`), { code: "EPERM" });
      return renameSync(from, to);
    };
  };
  for (const which of [1, 2]) {
    const err = (() => {
      try {
        restoreWork(dir, snap, { contribution: ID, rename: failing(which) });
      } catch (e) {
        return e;
      }
      return null;
    })();
    assert.ok(err instanceof WriteError, `rename ${which}: a WriteError`);
    assert.match(err.message, /nothing was restored \(EPERM\); if another program has it open, close it and run the command again$/);
    assert.doesNotMatch(err.message, /operation not permitted|->/, "no raw file system text");
    assert.ok(readFileSync(join(dir, "index.md")).equals(before), `rename ${which}: the folder is as it was`);
    assert.deepEqual(beside(), [], `rename ${which}: nothing is left beside the folder`);
  }
  // The old copy that cannot be removed after a successful swap is reported, not thrown.
  const done = restoreWork(dir, snap, { contribution: ID, remove: () => { throw Object.assign(new Error("EBUSY: resource busy"), { code: "EBUSY" }); } });
  assert.match(done.leftover, /\.prompt-cache-evals\.before-restore-[0-9a-f]+$/);
  rmSync(done.leftover, { recursive: true, force: true });
});

test("a discard whose restore cannot run says the decision, that the revision is still in the folder, and how to go on", async () => {
  const { project, dir } = await noteWork();
  // A snapshot inside the work folder passes the snapshot checks and is refused by the restore. It is copied in
  // before the kept round is evaluated, so the evidence is the same in both rounds.
  assert.equal((await a4e(["work", "snapshot", dir, "--to", join(project, "s1")])).code, 0);
  cpSync(join(project, "s1"), join(dir, "figures", "s1"), { recursive: true });
  const kept = record(dir, join(project, "r1.json"), evaluated({ failing: ["N8"] }));
  const revised = record(dir, join(project, "r2.json"), scriptsFailed("C-S3"));
  const before = readFileSync(join(dir, "index.md"));
  const r = await a4e(["revision", "--work-dir", dir, "--before", kept, "--snapshot", join(dir, "figures", "s1"), "--after", revised]);
  assert.equal(r.code, 2);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /^a4e: discard: C-S3 passed before and fails now; the restore did not run, so the discarded revision is still in the work folder: the snapshot is inside the work folder \(or holds it\); move the snapshot out of the work folder, put the kept draft back with work restore --from its new place, then evaluate the work folder again with --save and start from that record as the kept round \(the same revision command would now be refused, because moving the snapshot changes the folder\)\n$/);
  assert.doesNotMatch(r.stderr, /run the same revision command again/);
  assert.ok(readFileSync(join(dir, "index.md")).equals(before));
  // The next step works: moving the snapshot out changes the folder, so revision now refuses --after, and the
  // restore from the new place puts the kept draft back.
  renameSync(join(dir, "figures", "s1"), join(project, "s1-moved"));
  const again = await a4e(["revision", "--work-dir", dir, "--before", kept, "--snapshot", join(project, "s1-moved"), "--after", revised]);
  assert.equal(again.code, 2);
  assert.match(again.stderr, /--after is not an evaluation of the work folder as it is now/);
  const restored = await a4e(["work", "restore", dir, "--from", join(project, "s1-moved")]);
  assert.equal(restored.code, 0, restored.stderr);
  assert.ok(readFileSync(join(dir, "index.md")).equals(readFileSync(join(project, "s1", "index.md"))), "the kept draft is back");
});

// ---- fix round 2: a snapshot is bound to the draft it holds, a record says what was evidence -----------------------

test("a snapshot whose draft files are not the draft --before evaluated is refused with the next step, a tampered one too", async () => {
  const { project, dir } = await noteWork();
  const snap = join(project, "s-a");
  assert.equal((await a4e(["work", "snapshot", dir, "--to", snap])).code, 0);
  edit(dir, "## Summary", "## Summary\n");
  const before = record(dir, join(project, "b.json"), evaluated({ failing: ["N8"] }));
  edit(dir, "## Summary", "## Summary\n");
  const after = record(dir, join(project, "a.json"), scriptsFailed("C-S3"));
  const draft = readFileSync(join(dir, "index.md"));
  const refused = async (snapshot) => {
    const r = await a4e(["revision", "--work-dir", dir, "--before", before, "--snapshot", snapshot, "--after", after]);
    assert.equal(r.code, 2, r.stdout + r.stderr);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, /^a4e: --snapshot does not hold the draft --before evaluated[^\n]*; name the snapshot taken in the round --before was saved in[^\n]*\n$/);
    assert.ok(readFileSync(join(dir, "index.md")).equals(draft), "nothing was restored");
  };
  // The snapshot of an earlier draft (taken before the edit --before evaluated).
  await refused(snap);
  // A snapshot whose manifest was rewritten to claim another round's fingerprint, its files left as they were.
  const forged = join(project, "s-forged");
  cpSync(snap, forged, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(forged, ".a4e-snapshot.json"), "utf8"));
  writeFileSync(join(forged, ".a4e-snapshot.json"), JSON.stringify({ ...manifest, fingerprint: JSON.parse(readFileSync(before, "utf8")).fingerprint }));
  await refused(forged);
  // A snapshot of another work folder is still a refusal, exit 1.
  const other = (await a4e(["work", "init", project, "--id", "another-note", "--type", "note"])).stdout.trim();
  const otherSnap = join(project, "s-other");
  assert.equal((await a4e(["work", "snapshot", other, "--to", otherSnap])).code, 0);
  const wrong = await a4e(["revision", "--work-dir", dir, "--before", before, "--snapshot", otherSnap, "--after", after]);
  assert.equal(wrong.code, 1, wrong.stderr);
  assert.match(wrong.stderr, /--snapshot is of the work folder another-note, not of prompt-cache-evals; nothing was restored; name the snapshot of this work folder/);
});

test("a record saved before draft and evidence hashes were recorded is refused plainly, with the next step", async () => {
  const { project, dir } = await noteWork();
  const file = record(dir, join(project, "old.json"), evaluated());
  const saved = JSON.parse(readFileSync(file, "utf8"));
  delete saved.draft;
  delete saved.rest;
  writeFileSync(file, JSON.stringify(saved));
  const r = await a4e(["revision", "--work-dir", dir, "--after", file]);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /^a4e: --after was saved by an earlier version of a4e \(it has no hashes of the draft files and the evidence\); evaluate the work folder again with --save and start from that record as the kept round\n$/);
});

test("a record with draft hashes but no evidence hash, or malformed draft hashes, is refused with the next step", async () => {
  const { project, dir } = await noteWork();
  for (const [name, change] of [
    ["no rest", (saved) => { delete saved.rest; }],
    ["a malformed draft", (saved) => { saved.draft = { "index.md": "not a hash" }; }],
    ["a draft that is not a mapping", (saved) => { saved.draft = "index.md"; }]
  ]) {
    const file = record(dir, join(project, `odd-${name.replace(/ /g, "-")}.json`), evaluated());
    const saved = JSON.parse(readFileSync(file, "utf8"));
    change(saved);
    writeFileSync(file, JSON.stringify(saved));
    const r = await a4e(["revision", "--work-dir", dir, "--after", file]);
    assert.equal(r.code, 2, name);
    assert.match(r.stderr, /^a4e: --after is not a usable evaluation record: [^\n]*; evaluate the work folder again with --save and start from that record as the kept round\n$/, `${name}: ${r.stderr}`);
  }
});

test("evaluate prepare --save and finish --save record the draft files' hashes and one hash of the evidence", async () => {
  const work = temp();
  const dir = join(work, ID);
  cpSync(VALID_NOTE, dir, { recursive: true });
  const home = join(work, "home");
  edit(dir, "## Limitations", "## Limits");
  const scripts = join(work, "r1.json");
  assert.equal((await a4e(["evaluate", "prepare", dir, "--handle", "nick-l", "--save", scripts], { home, exec: fakeExec })).code, 1);
  const first = JSON.parse(readFileSync(scripts, "utf8"));
  assert.deepEqual({ draft: first.draft, rest: first.rest }, contentOf(dir));
  edit(dir, "## Limits", "## Limitations");
  const prep = await a4e(["evaluate", "prepare", dir, "--handle", "nick-l"], { home, exec: fakeExec });
  const { sessionId, sandboxDir } = JSON.parse(prep.stdout);
  temps.push(sandboxDir);
  const session = JSON.parse(readFileSync(join(home, ".a4e", "sessions", `${sessionId}.json`), "utf8"));
  const answer = reviewer();
  delete answer.n;
  answer.checks = session.applicable.filter((c) => c.kind === "reviewer").map((c) => answer.checks.find((a) => a.id === c.id));
  writeFileSync(join(work, "reply.json"), JSON.stringify(answer));
  const file = join(work, "r2.json");
  assert.equal((await a4e(["evaluate", "finish", "--session", sessionId, "--output", join(work, "reply.json"), "--save", file], { home, exec: fakeExec })).code, 0);
  const second = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual({ draft: second.draft, rest: second.rest }, contentOf(dir));
  assert.equal(second.rest, first.rest, "only the draft changed");
});

// Holds `file` open with no sharing (Windows FileShare.None) in a child process until `release()`.
async function holdOpen(file) {
  const script = `$f = [System.IO.File]::Open('${file.replace(/'/g, "''")}', 'Open', 'Read', 'None'); [Console]::Out.WriteLine('held'); [Console]::Out.Flush(); [Console]::In.ReadLine() | Out-Null; $f.Close()`;
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { stdio: ["pipe", "pipe", "inherit"] });
  await new Promise((done, fail) => {
    child.stdout.on("data", (d) => String(d).includes("held") && done());
    child.on("exit", () => fail(new Error("the lock holder exited")));
  });
  return () => new Promise((done) => {
    child.on("exit", done);
    child.stdin.end("\n");
  });
}

test("a work-folder file held open by another program gives a plain line with the next step, never raw file system text", { skip: process.platform !== "win32" && "Windows only: a file lock with no sharing" }, async () => {
  const { project, dir } = await noteWork();
  const snap = join(project, "snap");
  assert.equal((await a4e(["work", "snapshot", dir, "--to", snap])).code, 0);
  const r1 = record(dir, join(project, "r1.json"), evaluated({ failing: ["N8"] }));
  edit(dir, "## Summary", "## Summary\n");
  const r2 = record(dir, join(project, "r2.json"), scriptsFailed("C-S3"));
  const release = await holdOpen(join(dir, "index.md"));
  try {
    for (const args of [
      ["work", "restore", dir, "--from", snap],
      ["work", "snapshot", dir, "--to", join(project, "snap-2")],
      ["revision", "--work-dir", dir, "--after", r2],
      ["revision", "--work-dir", dir, "--before", r1, "--snapshot", snap, "--after", r2]
    ]) {
      const r = await a4e(args);
      const name = args.slice(0, 2).join(" ");
      assert.equal(r.code, 2, `${name}: ${r.stdout}${r.stderr}`);
      assert.doesNotMatch(r.stderr, /failed unexpectedly|open '|[A-Z]:\\/, `${name}: no raw file system text: ${r.stderr}`);
      assert.match(r.stderr, /\(EBUSY\)[^\n]*close it and run the (same )?command again/, `${name}: ${r.stderr}`);
    }
  } finally {
    await release();
  }
  assert.ok(!existsSync(join(project, "snap-2")));
});

test("check and fingerprint with index.md held open by another program give a plain line with the next step, never raw file system text", { skip: process.platform !== "win32" && "Windows only: a file lock with no sharing" }, async () => {
  const { dir } = await noteWork();
  const release = await holdOpen(join(dir, "index.md"));
  try {
    for (const args of [["check", dir], ["check", dir, "--json"], ["fingerprint", dir]]) {
      const r = await a4e(args);
      const name = args.join(" ").replace(dir, "<dir>");
      assert.equal(r.code, 2, `${name}: ${r.stdout}${r.stderr}`);
      assert.equal(r.stdout, "", `${name}: nothing on stdout`);
      assert.match(r.stderr, /^a4e: (check|fingerprint): a file in the folder could not be read \(EBUSY\); if another program has it open, close it and run the command again\n$/, `${name}: ${r.stderr}`);
    }
  } finally {
    await release();
  }
});

test("the failed-unexpectedly fallback withholds a line that only the standard's safety lists flag", async () => {
  // A copy of the plugin whose standard restricts one marker (what a deployment adds as a release): the fallback
  // reads the safety lists of the plugin it runs from, so the copy's bin is the one run.
  const copy = join(temp("a4e-plugin-copy-"), "a4e");
  const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
  for (const part of ["bin", "lib", "checks", "standard", "agents", "deployment.json", "package.json", ".claude-plugin"]) cpSync(join(PLUGIN, part), join(copy, part), { recursive: true });
  const safetyFile = join(copy, "standard", "safety.yaml");
  writeFileSync(safetyFile, readFileSync(safetyFile, "utf8").replace("restricted_markers: []", "restricted_markers: [PROJECT-NIGHTJAR]"));
  const copied = await import(pathToFileURL(join(copy, "bin", "a4e.mjs")).href);
  // An A4E home that is a file makes prepare fail with a raw file system message quoting the home's path; the
  // path holds the marker, which no built-in pattern flags.
  const work = temp();
  const dir = join(work, ID);
  cpSync(VALID_NOTE, dir, { recursive: true });
  const home = join(work, "PROJECT-NIGHTJAR-home");
  writeFileSync(home, "x");
  assert.deepEqual(checks.scanText(home), [], "no built-in pattern flags the path");
  const out = { text: "", write(s) { this.text += s; return true; } };
  const err = { text: "", write(s) { this.text += s; return true; } };
  const code = await copied.run(["review", "prepare", dir, "--handle", "nick-l"], { stdout: out, stderr: err, home, exec: fakeExec });
  assert.equal(code, 2);
  assert.equal(out.text, "");
  assert.equal(err.text, "a4e: review failed unexpectedly: <line withheld: safety scan found restricted-marker>\n");
});

test("a discard after which the folder is not the one --before evaluated says so and names the next step, with no ready line", async () => {
  const { project, dir } = await noteWork();
  const snap = join(project, "s1");
  assert.equal((await a4e(["work", "snapshot", dir, "--to", snap])).code, 0);
  // --before holds the right draft and evidence hashes, but its fingerprint is not the folder's after the restore:
  // what a change made while the command ran leaves behind.
  const before = record(dir, join(project, "r1.json"), evaluated({ failing: ["N8"] }), { fingerprint: `v1:${"3".repeat(64)}` });
  const kept = readFileSync(join(dir, "index.md"));
  edit(dir, "## Summary", "## Summary\n");
  const after = record(dir, join(project, "r2.json"), scriptsFailed("C-S3"));
  const r = await a4e(["revision", "--work-dir", dir, "--before", before, "--snapshot", snap, "--after", after]);
  assert.equal(r.code, 0, r.stderr);
  // The draft before the revision was put back, but the folder is not the one --before evaluated; when it changed is
  // not known, so the stands line claims no more than that (carried fix 1 of Task 33, minor 8 of Task 34's review).
  assert.match(r.stdout, /^discard: C-S3 passed before and fails now\nrestored \d draft file\(s\)[^\n]*\nthe draft that stands is the one in the work folder now, which differs from what --before evaluated although the draft before the revision \(--before\) was put back; no evaluation covers it\nthe folder changed while revision ran, so whether the restored draft is ready is not known\nnext: evaluate the work folder as it is now with --save, snapshot it to a new folder with work snapshot --to, then run revision with --work-dir and --after <that record> only\n$/);
  assert.doesNotMatch(r.stdout, /^(ready|not ready)/m);
  assert.doesNotMatch(r.stdout, /now back in the work folder/);
  assert.equal(r.stdout.match(/^the draft that stands is /gm).length, 1);
  assert.ok(readFileSync(join(dir, "index.md")).equals(kept), "the kept draft is back");
});

test("every answer of a4e revision that exits 0 has one line naming the draft that stands (fix round 2 of Task 33)", async () => {
  const { project, dir } = await noteWork();
  const rounds = join(project, "rounds");
  mkdirSync(rounds);
  // --after only: the draft in the work folder, as that record evaluated it.
  assert.equal((await a4e(["work", "snapshot", dir, "--to", join(rounds, "s1")])).code, 0);
  const r1 = record(dir, join(rounds, "r1.json"), evaluated({ failing: ["N8"] }));
  const only = await a4e(["revision", "--work-dir", dir, "--after", r1]);
  assert.equal(only.code, 0, only.stderr);
  assert.equal(only.stdout, "the draft that stands is the one in the work folder, as --after evaluated it\nnot ready: 1 item(s) missing\nmissing: N8 (check): N8 fix\n");
  // Evidence changed: nothing restored; the draft in the work folder stands, not compared with the kept round.
  mkdirSync(join(dir, "evidence"), { recursive: true });
  writeFileSync(join(dir, "evidence", "extra-log.txt"), "a log added later\n");
  const r2 = record(dir, join(rounds, "r2.json"), evaluated({ failing: ["N8"] }));
  const changed = await a4e(["revision", "--work-dir", dir, "--before", r1, "--snapshot", join(rounds, "s1"), "--after", r2]);
  assert.equal(changed.code, 0, changed.stderr);
  const lines = changed.stdout.trimEnd().split("\n");
  assert.equal(lines.length, 3, changed.stdout);
  assert.match(lines[0], /^evidence changed since the kept round: /);
  assert.equal(lines[1], "the draft that stands is the one in the work folder, not compared with the kept round");
  assert.match(lines[2], /^next: /);
  // Keep, discard and the folder-changed discard already name it (pinned above); each answer names it once.
  for (const out of [only.stdout, changed.stdout]) assert.equal(out.match(/^the draft that stands is /gm).length, 1);
});
