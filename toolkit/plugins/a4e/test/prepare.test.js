// Review prepare: the frozen session, the sandbox and the cache. Every test injects `home` (a temp folder)
// and removes every sandbox it creates under os.tmpdir(); nothing here touches the real home folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync
} from "node:fs";
import { randomInt } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cleanSessions, prepare, sandboxPath, SessionError, unifiedDiff } from "../lib/session.mjs";

// A child environment without the caller's EVAL_A4E_* and A4E_HOME, so a developer's shell cannot redirect the A4E home.
const cleanEnv = (extra = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$)/i.test(k))), ...extra });

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const FIXTURES = fileURLToPath(new URL("../../../../content/validator/test/fixtures/", import.meta.url));
const VALID_NOTE = join(FIXTURES, "valid-root", "contributions", "prompt-cache-evals");
const ID = "prompt-cache-evals";
const HANDLE = "nick-l";
const DIMS = ["soundness", "evidence", "clarity", "usefulness"];

const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);
const standard = checks.loadStandard(join(PLUGIN, "standard"));

const temps = [];
const sandboxes = new Set();
test.after(() => {
  for (const path of [...temps, ...sandboxes]) rmSync(path, { recursive: true, force: true });
});

const temp = (prefix = "a4e-prepare-") => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};

// A copy of the valid Note and a fresh home for it.
function setup() {
  const work = temp();
  const dir = join(work, ID);
  cpSync(VALID_NOTE, dir, { recursive: true });
  const home = join(work, "home");
  mkdirSync(home);
  return { dir, home };
}

// prepare, recording every sandbox it reports so that the test run removes it.
async function prep(opts) {
  const result = await prepare({ pluginDir: PLUGIN, handle: HANDLE, ...opts });
  if (result.sandboxDir) sandboxes.add(result.sandboxDir);
  return result;
}

const sessionsDir = (home) => join(home, ".a4e", "sessions");
const sessionFiles = (home) => (existsSync(sessionsDir(home)) ? readdirSync(sessionsDir(home)) : []);
const readSession = (home, id) => JSON.parse(readFileSync(join(sessionsDir(home), `${id}.json`), "utf8"));
// A time no other test uses, so "no sandbox was created" holds even while other test files make sandboxes.
const uniqueNow = () => new Date(Date.UTC(2001, 0, 1) + randomInt(2 ** 30) * 1000);
const stampOf = (now) => now.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/[-:]/g, "");
const sandboxesFor = (now) => readdirSync(tmpdir()).filter((n) => n.startsWith(`a4e-sandbox-${stampOf(now)}-`));

// Replaces text in a file and fails when the text was not there, so an edit never silently does nothing.
function editFile(file, from, to) {
  const before = readFileSync(file, "utf8");
  const after = before.replace(from, to);
  assert.notEqual(after, before, `${file} has no ${from}`);
  writeFileSync(file, after);
}

// A consistent author scorecard for the folder as it is now, built from the bundle and the shipped standard.
function scorecard(dir, { round = 1, failing = [], handle = HANDLE, previous, edit } = {}) {
  const fm = checks.loadContribution(dir).contributions[0].frontmatter;
  const applicable = checks.applicableChecks(standard, fm);
  const reviewer = {
    n: 1,
    checks: applicable.filter((c) => c.kind !== "script").map((c) => ({
      id: c.id, interpretation: "How this check reads here", expects: "what it expects", shows: "what it shows",
      pass: !failing.includes(c.id), evidence: ["index.md:1"],
      ...(failing.includes(c.id) ? { what: `${c.id} what`, where: `${c.id} where`, fix: `${c.id} fix` } : {})
    })),
    dimensions: Object.fromEntries(DIMS.map((d) => [d, { score: 3, rationale: `${d} rationale text`, improvement: `${d} improvement text` }])),
    summary: "summary"
  };
  const result = checks.combine(standard.types[fm.type], applicable, [reviewer]);
  const card = {
    schema: "a4e/scorecard@1", contribution: ID, type: fm.type, round,
    fingerprint: checks.fingerprint(dir), manifest: checks.manifest(dir), standard_sha256: standard.sha256,
    criteria_version: standard.version.criteria_version,
    reviewer_version: { requested_model_id: standard.version.model_id, prompt_sha256: standard.promptSha256, claude_code_version: "2.1.0" },
    run_by: { handle, role: "author" }, session: "session-1", isolation: "read-only subagent in a temporary copy", created: "2026-12-03T10:00:00Z",
    ...(round >= 2 ? { previous_round: previous ?? { round: round - 1, failed: [], diff: "unknown" } } : {}),
    calibration: false, reviewers: [reviewer], combined: { checks: result.checks, dimensions: result.dimensions }, failed: result.failed, decision: result.decision
  };
  edit?.(card);
  return card;
}

function writeScorecard(dir, card) {
  const file = join(dir, "reviews", `round-${String(card.round).padStart(2, "0")}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(card, null, 2)}\n`);
  return file;
}

function setType(dir, type, from = "note") {
  editFile(join(dir, "index.md"), new RegExp(`^type: ${from}\\r?$`, "m"), `type: ${type}`);
}

test("a type: technical-report contribution returns unavailable-type and creates no session", async () => {
  const { dir, home } = setup();
  setType(dir, "technical-report");
  const now = uniqueNow();
  const r = await prep({ dir, mode: "review", home, now });
  assert.equal(r.status, "unavailable-type");
  assert.equal(r.message, checks.unavailableTypeMessage(standard, "technical-report"));
  assert.deepEqual(sessionFiles(home), []);
  assert.deepEqual(sandboxesFor(now), []);
});

test("a contribution failing C-S6 returns script-findings and creates no session", async () => {
  const { dir, home } = setup();
  const long = "This sentence keeps on going with many plain words so that it runs well past the limit that the style check allows for any single sentence in a Note.";
  editFile(join(dir, "index.md"), /^## Context\r?\n/m, `## Context\n\n${long}\n`);
  const now = uniqueNow();
  const r = await prep({ dir, mode: "review", home, now });
  assert.equal(r.status, "script-findings");
  assert.ok(r.findings.some((f) => f.check === "C-S6"), JSON.stringify(r.findings));
  for (const f of r.findings) assert.ok(f.fix, "every finding has a fix");
  assert.deepEqual(sessionFiles(home), []);
  assert.deepEqual(sandboxesFor(now), []);
});

test("a cached round is returned when the key matches", async () => {
  const { dir, home } = setup();
  const file = writeScorecard(dir, scorecard(dir));
  const now = uniqueNow();
  const r = await prep({ dir, mode: "review", home, now });
  assert.equal(r.status, "cached");
  assert.equal(r.file, file);
  assert.deepEqual(r.scorecard, JSON.parse(readFileSync(file, "utf8")));
  assert.deepEqual(sessionFiles(home), []);
  assert.deepEqual(sandboxesFor(now), []);
});

test("a cached round using obsolete criteria is not returned", async () => {
  const { dir, home } = setup();
  writeScorecard(dir, scorecard(dir, { edit: (c) => { c.criteria_version = "2026.12.1"; } }));
  const r = await prep({ dir, mode: "review", home });
  assert.equal(r.status, "ready");
  assert.equal(readSession(home, r.sessionId).round, 2);
});

// Each field of the cache key, changed alone in the recorded scorecard, bypasses the cache.
const KEY_CHANGES = {
  "a changed prompt hash": (c) => { c.reviewer_version.prompt_sha256 = "0".repeat(64); },
  "a changed model id": (c) => { c.reviewer_version.requested_model_id = "claude-other-model"; },
  "a changed standard hash": (c) => { c.standard_sha256 = "0".repeat(64); },
  "another handle": (c) => { c.run_by.handle = "sam-w"; },
  "another contribution id": (c) => { c.contribution = "other-note"; },
  "another fingerprint": (c) => { c.fingerprint = `v1:${"0".repeat(64)}`; }
};
for (const [name, edit] of Object.entries(KEY_CHANGES)) {
  test(`${name} also bypasses the cache`, async () => {
    const { dir, home } = setup();
    writeScorecard(dir, scorecard(dir, { edit }));
    const r = await prep({ dir, mode: "review", home });
    assert.equal(r.status, "ready");
    assert.equal(readSession(home, r.sessionId).round, 2);
  });
}

test("a latest scorecard that is not valid is not a cache hit and is reported", async () => {
  const { dir, home } = setup();
  writeScorecard(dir, scorecard(dir, { edit: (c) => { delete c.decision; } }));
  const r = await prep({ dir, mode: "review", home });
  assert.equal(r.status, "script-findings");
  assert.match(r.findings[0].message, /round 1.*not valid/);
  assert.ok(r.findings[0].fix);
  assert.deepEqual(sessionFiles(home), []);
});

test("the sandbox contains no reviews/ and no a4e.yaml", async () => {
  const { dir, home } = setup();
  writeScorecard(dir, scorecard(dir, { handle: "sam-w" }));
  writeFileSync(join(dir, "a4e.yaml"), `contribution: ${ID}\ntype: note\nbriefs: []\nruns: []\n`);
  const r = await prep({ dir, mode: "review", home });
  assert.equal(r.status, "ready");
  assert.equal(dirname(r.sandboxDir), tmpdir());
  assert.equal(r.sandboxDir, join(tmpdir(), `a4e-sandbox-${r.sessionId}`));
  const box = join(r.sandboxDir, "contribution");
  assert.ok(!existsSync(join(box, "reviews")));
  assert.ok(!existsSync(join(box, "a4e.yaml")));
  assert.deepEqual(checks.manifest(box), checks.manifest(dir));
  assert.deepEqual(readdirSync(r.sandboxDir).sort(), ["checks.json", "contribution", "dimensions.json", "previous.json", "reviewer-prompt.md"]);
  assert.equal(r.promptPath, join(r.sandboxDir, "reviewer-prompt.md"));
  assert.equal(readFileSync(r.promptPath, "utf8"), readFileSync(join(PLUGIN, "standard", "reviewer-prompt.md"), "utf8"));
  const fm = checks.loadContribution(dir).contributions[0].frontmatter;
  const reviewerChecks = checks.applicableChecks(standard, fm).filter((c) => c.kind === "reviewer");
  assert.deepEqual(JSON.parse(readFileSync(join(r.sandboxDir, "checks.json"), "utf8")), reviewerChecks.map((c) => ({ id: c.id, text: c.text })));
  assert.deepEqual(JSON.parse(readFileSync(join(r.sandboxDir, "dimensions.json"), "utf8")), standard.dimensions);
  assert.equal(r.reviewers, 1);
});

test("the session file validates against the session schema and holds the manifest, standard_sha256, prompt_sha256, model id and applicable checks", async () => {
  const { dir, home } = setup();
  const now = new Date("2026-12-03T10:15:30Z");
  const r = await prep({ dir, mode: "review", home, now });
  assert.equal(r.status, "ready");
  assert.match(r.sessionId, /^20261203T101530Z-[0-9a-f]{6}$/);
  assert.deepEqual(sessionFiles(home), [`${r.sessionId}.json`]);
  const session = readSession(home, r.sessionId);
  const validate = checks.getValidator("session");
  assert.ok(validate(session), JSON.stringify(validate.errors));
  const fm = checks.loadContribution(dir).contributions[0].frontmatter;
  assert.deepEqual(session, {
    session_id: r.sessionId, mode: "review", role: "author", handle: HANDLE, contribution_id: ID, contribution_dir: dir,
    manifest: checks.manifest(dir), fingerprint: checks.fingerprint(dir),
    criteria_version: standard.version.criteria_version, standard_sha256: standard.sha256, prompt_sha256: standard.promptSha256,
    requested_model_id: standard.version.model_id, plugin_dir: resolve(PLUGIN), standard_dir: join(PLUGIN, "standard"),
    applicable: checks.applicableChecks(standard, fm).map((c) => ({ id: c.id, kind: c.kind, must_pass: c.must_pass })),
    reviewers: 1, round: 1, previous: null, type: "note", dimension_minimums: null,
    sandbox_dir: r.sandboxDir, created: now.toISOString()
  });
});

test("round 2 writes previous.json with changed_files", async () => {
  const { dir, home } = setup();
  writeScorecard(dir, scorecard(dir, { failing: ["C-R1"] }));
  appendFileSync(join(dir, "index.md"), "\nOne more line about the result.\n");
  writeFileSync(join(dir, "evidence", "extra.txt"), "an extra file\n");
  const r = await prep({ dir, mode: "review", home });
  assert.equal(r.status, "ready");
  const previous = JSON.parse(readFileSync(join(r.sandboxDir, "previous.json"), "utf8"));
  assert.deepEqual(previous.failed, [{ id: "C-R1", kind: "check", what: "C-R1 what", where: "C-R1 where", fix: "C-R1 fix" }]);
  assert.deepEqual(previous.changed_files, ["evidence/extra.txt", "index.md"]);
  const session = readSession(home, r.sessionId);
  assert.equal(session.round, 2);
  assert.deepEqual(session.previous, { round: 1, failed: previous.failed, diff: "unknown" });
});

test("with no snapshot on this machine index_diff is \"unknown\"", async () => {
  const { dir, home } = setup();
  writeScorecard(dir, scorecard(dir, { handle: "sam-w" }));
  const r = await prep({ dir, mode: "review", home });
  assert.equal(JSON.parse(readFileSync(join(r.sandboxDir, "previous.json"), "utf8")).index_diff, "unknown");
});

test("with the previous round's snapshot on this machine index_diff is a unified diff of index.md", async () => {
  const { dir, home } = setup();
  writeScorecard(dir, scorecard(dir));
  const snapshot = join(home, ".a4e", "rounds", ID, "author", "round-01", "index.md");
  mkdirSync(dirname(snapshot), { recursive: true });
  cpSync(join(dir, "index.md"), snapshot);
  const index = join(dir, "index.md");
  editFile(index, /^## Context\r?\n/m, "## Context\n\nA new opening line.\n");
  const r = await prep({ dir, mode: "review", home });
  const previous = JSON.parse(readFileSync(join(r.sandboxDir, "previous.json"), "utf8"));
  assert.match(previous.index_diff, /^--- round-01\/index\.md\n\+\+\+ index\.md\n@@ -\d+,\d+ \+\d+,\d+ @@\n/);
  assert.match(previous.index_diff, /\n\+A new opening line\.\n/);
  assert.ok(!/\n-/.test(previous.index_diff.split("\n").slice(2).join("\n")), "nothing was removed");
  assert.equal(readSession(home, r.sessionId).previous.diff, "available");
});

test("a snapshot that does not match the previous round's manifest gives index_diff \"unknown\"", async () => {
  const { dir, home } = setup();
  writeScorecard(dir, scorecard(dir, { handle: "sam-w" }));
  const snapshot = join(home, ".a4e", "rounds", ID, "author", "round-01", "index.md");
  mkdirSync(dirname(snapshot), { recursive: true });
  writeFileSync(snapshot, "something else\n");
  const r = await prep({ dir, mode: "review", home });
  assert.equal(JSON.parse(readFileSync(join(r.sandboxDir, "previous.json"), "utf8")).index_diff, "unknown");
  assert.equal(readSession(home, r.sessionId).previous.diff, "unknown");
});

test("two prepares on the same contribution and role both return round 2", async () => {
  const { dir, home } = setup();
  writeScorecard(dir, scorecard(dir, { handle: "sam-w" }));
  const [a, b] = await Promise.all([prep({ dir, mode: "review", home }), prep({ dir, mode: "review", home })]);
  assert.equal(a.status, "ready");
  assert.equal(b.status, "ready");
  assert.notEqual(a.sessionId, b.sessionId);
  assert.notEqual(a.sandboxDir, b.sandboxDir);
  assert.equal(readSession(home, a.sessionId).round, 2);
  assert.equal(readSession(home, b.sessionId).round, 2);
});

test("cleanSessions removes a 25-hour-old session and its sandbox and keeps a 1-hour-old one", async () => {
  const { dir, home } = setup();
  const now = new Date();
  const old = await prep({ dir, mode: "review", home, now: new Date(now.getTime() - 25 * 3600 * 1000) });
  const recent = await prep({ dir, mode: "review", home, now: new Date(now.getTime() - 3600 * 1000) });
  writeFileSync(join(sessionsDir(home), "not-a-session.json"), "{}");
  assert.equal(cleanSessions({ home, now }), 1);
  assert.ok(!existsSync(old.sandboxDir));
  assert.ok(!existsSync(join(sessionsDir(home), `${old.sessionId}.json`)));
  assert.ok(existsSync(recent.sandboxDir));
  assert.deepEqual(sessionFiles(home).sort(), [`${recent.sessionId}.json`, "not-a-session.json"].sort());
  assert.equal(cleanSessions({ home, now }), 0);
});

test("cleanSessions never removes a path named inside a session file", async () => {
  const { dir, home } = setup();
  const now = new Date();
  const old = await prep({ dir, mode: "review", home, now: new Date(now.getTime() - 25 * 3600 * 1000) });
  const keep = temp("a4e-keep-");
  const file = join(sessionsDir(home), `${old.sessionId}.json`);
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), sandbox_dir: keep, contribution_dir: keep }));
  assert.equal(cleanSessions({ home, now }), 1);
  assert.ok(existsSync(keep));
  assert.ok(!existsSync(old.sandboxDir));
});

test("evaluator mode writes a session with role: null", async () => {
  const { dir, home } = setup();
  writeScorecard(dir, scorecard(dir));
  const r = await prep({ dir, mode: "evaluator", home });
  assert.equal(r.status, "ready", "evaluator mode never returns a cached scorecard");
  assert.equal(r.reviewers, 1);
  const session = readSession(home, r.sessionId);
  assert.ok(checks.getValidator("session")(session));
  assert.equal(session.mode, "evaluator");
  assert.equal(session.role, null);
  assert.equal(session.round, null);
  assert.equal(session.previous, null);
  assert.equal(session.reviewers, 1);
  assert.ok(!existsSync(join(r.sandboxDir, "previous.json")));
});

test("prepare refuses a handle that is not a GitHub login, a role other than author, an unknown mode and a missing folder", async () => {
  const { dir, home } = setup();
  await assert.rejects(prep({ dir, mode: "review", home, handle: "not a handle" }), SessionError);
  await assert.rejects(prep({ dir, mode: "review", home, role: "independent" }), SessionError);
  await assert.rejects(prep({ dir, mode: "calibration", home }), SessionError);
  await assert.rejects(prep({ dir: join(dir, "missing"), mode: "review", home }), SessionError);
  assert.deepEqual(sessionFiles(home), []);
});

test("a symbolic link in the contribution is never copied into the sandbox", async (t) => {
  const { dir, home } = setup();
  const outside = temp("a4e-outside-");
  writeFileSync(join(outside, "secret.md"), "outside the contribution\n");
  try {
    symlinkSync(join(outside, "secret.md"), join(dir, "evidence", "link.md"));
  } catch (err) {
    if (err.code === "EPERM") {
      t.skip("creating a symbolic link needs extra rights on this machine (EPERM); CI on Linux runs this test");
      return;
    }
    throw err;
  }
  const now = uniqueNow();
  const r = await prep({ dir, mode: "review", home, now });
  assert.equal(r.status, "script-findings");
  assert.deepEqual(sessionFiles(home), []);
  assert.deepEqual(sandboxesFor(now), []);
});

// A directory junction needs no extra rights on Windows (elsewhere the type is ignored and it is a plain link).
test("a linked folder pointing out of the contribution is never followed into the sandbox", async () => {
  const { dir, home } = setup();
  const outside = temp("a4e-outside-");
  writeFileSync(join(outside, "secret.md"), "outside the contribution\n");
  symlinkSync(outside, join(dir, "evidence", "linked"), "junction");
  const now = uniqueNow();
  const r = await prep({ dir, mode: "review", home, now });
  assert.equal(r.status, "script-findings");
  assert.ok(r.findings.some((f) => f.check === "C-S8"), JSON.stringify(r.findings));
  assert.deepEqual(sessionFiles(home), []);
  assert.deepEqual(sandboxesFor(now), []);
});

// ---- the command ------------------------------------------------------------------------------------

function a4e(args, home) {
  const r = spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), ...args], { encoding: "utf8", env: cleanEnv({ A4E_HOME: home }) });
  let json = null;
  try {
    json = JSON.parse(r.stdout);
    if (json?.sandboxDir) sandboxes.add(json.sandboxDir);
  } catch {
    // not JSON
  }
  return { code: r.status, out: r.stdout, err: r.stderr, json };
}

test("a4e review prepare and evaluate prepare print the status object and exit 0 when ready or cached", () => {
  const { dir, home } = setup();
  const review = a4e(["review", "prepare", dir, "--handle", HANDLE], home);
  assert.equal(review.code, 0, review.err);
  assert.equal(review.json.status, "ready");
  assert.equal(review.json.handle, HANDLE, "the handle the round runs as is printed");
  assert.equal(review.json.handle_from, "--handle", "and where it came from");
  assert.equal(readSession(home, review.json.sessionId).mode, "review");
  assert.ok(!Object.hasOwn(readSession(home, review.json.sessionId), "handle_from"), "the session file is unchanged");
  const evaluator = a4e(["evaluate", "prepare", dir, `--handle=${HANDLE}`], home);
  assert.equal(evaluator.code, 0, evaluator.err);
  assert.equal(readSession(home, evaluator.json.sessionId).role, null);
  writeScorecard(dir, scorecard(dir));
  const cached = a4e(["review", "prepare", dir, "--handle", HANDLE], home);
  assert.equal(cached.code, 0, cached.err);
  assert.equal(cached.json.status, "cached");
  assert.equal(cached.json.handle_from, "--handle");

  // --short: the same status object with the scorecard cut to the fields the skills read, under the same names.
  const short = a4e(["review", "prepare", dir, "--handle", HANDLE, "--short"], home);
  assert.equal(short.code, 0, short.err);
  const full = cached.json.scorecard;
  assert.deepEqual(Object.keys(short.json).sort(), Object.keys(cached.json).sort());
  assert.deepEqual(short.json.scorecard, {
    round: full.round, decision: full.decision, failed: full.failed,
    combined: { dimensions: full.combined.dimensions },
    reviewer_version: { claude_code_version: full.reviewer_version.claude_code_version },
    fingerprint: full.fingerprint,
    reviewers: full.reviewers.map((r) => ({ n: r.n, summary: r.summary, dimensions: r.dimensions }))
  });
  assert.ok(!Object.hasOwn(short.json.scorecard, "manifest"), "no manifest");
  assert.ok(!Object.hasOwn(short.json.scorecard.reviewers[0], "checks"), "no answer to every check");
  assert.equal(a4e(["evaluate", "prepare", dir, "--handle", HANDLE, "--short"], home).code, 2, "--short is the review's only");
});

test("a4e review prepare exits 1 for script findings and an unavailable type, 2 for usage errors", () => {
  const { dir, home } = setup();
  setType(dir, "technical-report");
  const unavailable = a4e(["review", "prepare", dir, "--handle", HANDLE], home);
  assert.equal(unavailable.code, 1);
  assert.equal(unavailable.json.status, "unavailable-type");
  setType(dir, "note", "technical-report");
  editFile(join(dir, "index.md"), /^## Summary\r?\n/m, "");
  const findings = a4e(["review", "prepare", dir, "--handle", HANDLE], home);
  assert.equal(findings.code, 1);
  assert.equal(findings.json.status, "script-findings");
  assert.equal(a4e(["review", "prepare", "--handle", HANDLE], home).code, 2);
  assert.equal(a4e(["review", "prepare", dir, "--handle"], home).code, 2);
  assert.equal(a4e(["review", "prepare", dir, "--handle", "not a handle"], home).code, 2);
  assert.equal(a4e(["review", "prepare", join(dir, "missing"), "--handle", HANDLE], home).code, 2);
  assert.equal(a4e(["review", "frobnicate"], home).code, 2);
  assert.equal(a4e(["evaluate", "finish"], home).code, 2);
  assert.deepEqual(sessionFiles(home), []);
});

test("a4e review sessions --clean prints the number of sessions removed", async () => {
  const { dir, home } = setup();
  await prep({ dir, mode: "review", home, now: new Date(Date.now() - 25 * 3600 * 1000) });
  const r = a4e(["review", "sessions", "--clean"], home);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, "1\n");
  assert.equal(a4e(["review", "sessions"], home).code, 2);
});

test("a bad review or evaluate verb prints the usage of every verb with the flags --help gives", () => {
  const { home } = setup();
  const review = a4e(["review", "frobnicate"], home);
  assert.equal(review.code, 2);
  assert.match(review.err, /usage: a4e review prepare <dir> \[--handle <login>\] \[--short\] \| a4e review finish --session <id> --output <file> \[--output <file>\.\.\.\] \[--short\] \| a4e review sessions --clean/);
  const evaluate = a4e(["evaluate", "frobnicate"], home);
  assert.equal(evaluate.code, 2);
  assert.match(evaluate.err, /usage: a4e evaluate prepare <dir> \[--handle <login>\] \[--save <file>\] \| a4e evaluate finish --session <id> --output <file> \[--save <file>\]/);
  assert.doesNotMatch(evaluate.err, /--short|sessions --clean/);
  const help = a4e(["--help"], home).out;
  for (const line of ["a4e review prepare <dir> [--handle <login>] [--short]", "a4e review finish --session <id> --output <file> [--output <file>...] [--short]",
    "a4e evaluate prepare <dir> [--handle <login>] [--save <file>]", "a4e evaluate finish --session <id> --output <file> [--save <file>]"]) {
    assert.ok(help.includes(line), `help gives ${line}`);
  }
});

test("--help lists review prepare, evaluate prepare and review sessions --clean", () => {
  const { home } = setup();
  const help = a4e(["--help"], home);
  for (const words of ["review prepare <dir>", "evaluate prepare <dir>", "review sessions --clean", "--handle"]) {
    assert.ok(help.out.includes(words), `help names ${words}`);
  }
});

test("unifiedDiff writes removed lines before added ones, ignores line endings and returns \"\" for the same text", () => {
  assert.equal(unifiedDiff("a\r\nb\r\n", "a\nb\n"), "");
  assert.equal(unifiedDiff("a\nb\nc\n", "a\nB\nc\n", { from: "old", to: "new" }), "--- old\n+++ new\n@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n");
  const far = unifiedDiff([..."abcdefghijklmnop"].join("\n"), [..."Abcdefghijklmnoq"].join("\n"));
  assert.equal(far.match(/^@@/gm).length, 2, "changes more than six lines apart are separate hunks");
  assert.match(far, /^@@ -1,4 \+1,4 @@$/m);
  assert.match(far, /^@@ -13,4 \+13,4 @@$/m);
  assert.equal(unifiedDiff("", "x\n"), "--- a\n+++ b\n@@ -0,0 +1,1 @@\n+x\n");
});

// ---- fix round 1 ---------------------------------------------------------------------------------------

test("sandboxPath is <os.tmpdir()>/a4e-sandbox-<session-id> and refuses anything that is not a session id", () => {
  assert.equal(sandboxPath("20261203T101530Z-abc123"), join(tmpdir(), "a4e-sandbox-20261203T101530Z-abc123"));
  for (const bad of ["", "../x", "20261203T101530Z-abc123/..", "20261203T101530Z-ABC123", "x".repeat(23), undefined]) {
    assert.throws(() => sandboxPath(bad), SessionError, String(bad));
  }
});

test("cleanSessions skips an entry it cannot remove and counts only what it removed", async () => {
  const { dir, home } = setup();
  const now = new Date();
  const old = await prep({ dir, mode: "review", home, now: new Date(now.getTime() - 25 * 3600 * 1000) });
  const folderNamedLikeASession = join(sessionsDir(home), "20010101T000000Z-abcdef.json");
  mkdirSync(folderNamedLikeASession);
  assert.equal(cleanSessions({ home, now }), 1);
  assert.ok(!existsSync(old.sandboxDir));
  assert.ok(existsSync(folderNamedLikeASession), "a folder is not a session file and is left alone");
});

test("a session id already in use is replaced by a new one, and after five tries prepare refuses", async () => {
  const { dir, home } = setup();
  const now = uniqueNow();
  const taken = `${stampOf(now)}-aaaaaa`;
  mkdirSync(sandboxPath(taken));
  sandboxes.add(sandboxPath(taken));
  const ids = ["aaaaaa", "bbbbbb"];
  const r = await prep({ dir, mode: "review", home, now, randomHex: () => ids.shift() });
  assert.equal(r.sessionId, `${stampOf(now)}-bbbbbb`);
  await assert.rejects(prep({ dir, mode: "review", home, now, randomHex: () => "aaaaaa" }), SessionError);
  assert.deepEqual(sessionFiles(home), [`${r.sessionId}.json`]);
});

test("the sandbox and the sessions folder are private to the user, the session file too", { skip: process.platform === "win32" && "Windows does not keep POSIX permission bits; CI on Linux runs this test" }, async () => {
  const { dir, home } = setup();
  const r = await prep({ dir, mode: "review", home });
  assert.equal(statSync(r.sandboxDir).mode & 0o777, 0o700);
  assert.equal(statSync(sessionsDir(home)).mode & 0o777, 0o700);
  assert.equal(statSync(join(sessionsDir(home), `${r.sessionId}.json`)).mode & 0o777, 0o600);
});

// A copy of the plugin whose bundle edits the contribution while the script checks run.
function pluginThatEditsDuringChecks() {
  const plugin = temp("a4e-plugin-");
  cpSync(join(PLUGIN, "standard"), join(plugin, "standard"), { recursive: true });
  mkdirSync(join(plugin, "checks"));
  const real = pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href;
  writeFileSync(join(plugin, "checks", "a4e-checks.mjs"), [
    `import { appendFileSync } from "node:fs";`,
    `import { join } from "node:path";`,
    `import { runValidation as real } from ${JSON.stringify(real)};`,
    `export * from ${JSON.stringify(real)};`,
    `export function runValidation(root, opts) {`,
    `  const findings = real(root, opts);`,
    `  appendFileSync(join(opts.contributionDir, "index.md"), "\\nEdited during the checks.\\n");`,
    `  return findings;`,
    `}`
  ].join("\n"));
  return plugin;
}

test("content edited while the checks run is refused, never frozen unchecked", async () => {
  const { dir, home } = setup();
  const now = uniqueNow();
  const r = await prep({ dir, mode: "review", home, now, pluginDir: pluginThatEditsDuringChecks() });
  assert.equal(r.status, "script-findings");
  assert.equal(r.findings.length, 1);
  assert.match(r.findings[0].message, /changed while the checks ran/);
  assert.ok(r.findings[0].fix);
  assert.deepEqual(sessionFiles(home), []);
  assert.deepEqual(sandboxesFor(now), []);
});

test("an unexpected error in review prepare exits 2 with one line on stderr and nothing on stdout", () => {
  const { dir } = setup();
  const notAFolder = join(temp(), "home-is-a-file");
  writeFileSync(notAFolder, "x");
  const r = a4e(["review", "prepare", dir, "--handle", HANDLE], notAFolder);
  assert.equal(r.code, 2);
  assert.equal(r.out, "");
  assert.equal(r.err.trim().split("\n").length, 1, r.err);
  assert.match(r.err, /^a4e: review failed unexpectedly: /);
});
