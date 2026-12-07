// Calibration mode (Task 57; spec 6.7, B07, B08, B16, N17, N18). A calibration run reviews a materialised calibration
// case (evals/review/cases.yaml, built through inject) against a candidate standard copied into the run's own folder.
// Every test injects `home` and a `claude --version` answer, gives the case's `as_of` date as `today`, and removes
// every folder and sandbox it creates under os.tmpdir(); nothing here touches the real home folder, the real clock's
// date or a model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { finish, prepare, sandboxPath, SessionError } from "../lib/session.mjs";
import { run as runCommand } from "../bin/a4e.mjs";
import { inject, loadCases } from "../../../../evals/review/inject.mjs";

// A child environment without the caller's EVAL_A4E_* and A4E_HOME, so a developer's shell cannot redirect the A4E home.
const cleanEnv = (extra = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$)/i.test(k))), ...extra });

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const STANDARD = join(PLUGIN, "standard");
const REPO = fileURLToPath(new URL("../../../../", import.meta.url));
const CASES = loadCases(join(REPO, "evals", "review", "cases.yaml"));
const DIMS = ["soundness", "evidence", "clarity", "usefulness"];
const CLAUDE_VERSION = "2.1.331";

const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);
const standard = checks.loadStandard(STANDARD);

const temps = [];
const sandboxes = new Set();
test.after(() => {
  for (const path of [...temps, ...sandboxes]) rmSync(path, { recursive: true, force: true });
});

const temp = (prefix = "a4e-calibration-") => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};

const caseNamed = (id) => {
  const c = CASES.find((x) => x.id === id);
  assert.ok(c, `cases.yaml has ${id}`);
  return c;
};
const NOTE = caseNamed("note-clean-1-clean");
const TUTORIAL = caseNamed("tutorial-clean-1-clean");
const REPORT = caseNamed("tr-clean-1-clean");
const NOTE_MISSING_SECTION = caseNamed("note-clean-1-missing-section");

// The case materialised through inject (a clean case too), a fresh home and a fresh run root, each in its own temp folder.
function setup(c = NOTE) {
  const dir = inject(c.dir, c.defect, temp()).dir;
  const home = temp("a4e-calibration-home-");
  const runRoot = temp("a4e-calibration-runs-");
  return { c, dir, home, runRoot };
}

// A copy of the plugin's standard to edit as a candidate.
function candidate() {
  const dir = join(temp("a4e-candidate-"), "standard");
  cpSync(STANDARD, dir, { recursive: true });
  return dir;
}

// `claude --version` answered here, so no test ever starts the real claude.
const fakeExec = async (cmd) => {
  if (cmd === "claude") return { stdout: `${CLAUDE_VERSION} (Claude Code)\n` };
  throw Object.assign(new Error(`${cmd} is not available in tests`), { code: "ENOENT" });
};

// Calibration prepare with every value explicit; each sandbox it reports is removed after the run.
async function calibrate({ c, dir, home, runRoot }, opts = {}) {
  const result = await prepare({
    pluginDir: PLUGIN, mode: "calibration", standardDir: STANDARD, dir, caseId: c.id, runRoot, today: c.as_of, home, ...opts
  });
  if (result.sandboxDir) sandboxes.add(result.sandboxDir);
  return result;
}

const fin = (opts) => finish({ pluginDir: PLUGIN, exec: fakeExec, ...opts });

const sessionFile = (home, id) => join(home, ".a4e", "sessions", `${id}.json`);
const readSession = (home, id) => JSON.parse(readFileSync(sessionFile(home, id), "utf8"));
const sessionFiles = (home) => (existsSync(join(home, ".a4e", "sessions")) ? readdirSync(join(home, ".a4e", "sessions")) : []);
const list = (dir) => (existsSync(dir) ? readdirSync(dir) : []);
const isOutputError = (err) => err instanceof checks.ReviewOutputError;

function editFile(file, from, to) {
  const before = readFileSync(file, "utf8");
  const after = before.replace(from, to);
  assert.notEqual(after, before, `${file} has no ${from}`);
  writeFileSync(file, after);
}

// One reviewer's output for a session: every applicable reviewer check answered, the four dimensions scored.
function output(session, { failing = [], score = 3 } = {}) {
  return {
    checks: session.applicable.filter((c) => c.kind === "reviewer").map((c) => ({
      id: c.id, interpretation: "How this check reads here", expects: "what it expects", shows: "what it shows",
      pass: !failing.includes(c.id), evidence: ["index.md#Summary"],
      ...(failing.includes(c.id) ? { what: `${c.id} what`, where: `${c.id} where`, fix: `${c.id} fix` } : {})
    })),
    dimensions: Object.fromEntries(DIMS.map((d) => [d, { score, rationale: `${d} rationale text`, improvement: `${d} improvement text` }])),
    summary: "A short summary of the review."
  };
}

// A whole calibration run: prepare, then finish with one passing output per reviewer the session asks for.
async function run(ctx, opts = {}) {
  const r = await calibrate(ctx, opts);
  assert.equal(r.status, "ready", JSON.stringify(r.findings ?? r));
  const session = readSession(ctx.home, r.sessionId);
  const outputs = Array.from({ length: session.reviewers }, () => JSON.stringify(output(session)));
  const done = await fin({ sessionId: r.sessionId, outputs, home: ctx.home });
  return { prepared: r, session, done };
}

// ---- Step 1 (the brief) ------------------------------------------------------------------------------------------

test("three calibration runs of one case produce three distinct run folders", async () => {
  const ctx = setup();
  const runs = [];
  for (let i = 0; i < 3; i++) runs.push(await run(ctx));
  const dirs = runs.map((r) => r.session.run_dir);
  assert.equal(new Set(dirs).size, 3, "each run has its own folder");
  for (const { prepared, session, done } of runs) {
    assert.equal(session.mode, "calibration");
    assert.equal(prepared.runDir, session.run_dir);
    assert.deepEqual(relative(ctx.runRoot, session.run_dir).split(sep), [standard.sha256.slice(0, 12), prepared.sessionId, ctx.c.id]);
    assert.equal(done.mode, "calibration");
    assert.equal(done.file, join(session.run_dir, "scorecard.json"));
    const card = JSON.parse(readFileSync(done.file, "utf8"));
    assert.deepEqual(card, done.scorecard);
    assert.equal(card.calibration, true);
    assert.deepEqual(card.run_by, { handle: "calibration", role: "author" });
    assert.equal(card.standard_sha256, standard.sha256);
    assert.equal(card.session, prepared.sessionId);
    assert.ok(!existsSync(sessionFile(ctx.home, prepared.sessionId)), "the finished session is removed");
    assert.ok(!existsSync(sandboxPath(prepared.sessionId)), "its sandbox is removed");
  }
  assert.ok(!existsSync(join(ctx.dir, "reviews")), "nothing is written in the case");
  assert.deepEqual(list(ctx.runRoot), [standard.sha256.slice(0, 12)]);
});

test("calibration output fails the scorecard schema", async () => {
  const { done } = await run(setup());
  const card = JSON.parse(readFileSync(done.file, "utf8"));
  const validate = checks.getValidator("scorecard");
  assert.equal(validate(card), false, "a calibration scorecard can never be published");
  assert.ok(validate.errors.some((e) => e.instancePath === "/calibration"), JSON.stringify(validate.errors));
  assert.equal(validate({ ...card, calibration: false }), true, "calibration: true is the only thing the schema rejects");
});

test("the cache is never used in calibration mode (a matching round exists in the case)", async () => {
  const ctx = setup();
  // A real author round for the case as it is, run by the handle calibration, under the plugin's standard.
  const review = await prepare({ pluginDir: PLUGIN, mode: "review", handle: "calibration", dir: ctx.dir, home: ctx.home });
  sandboxes.add(review.sandboxDir);
  assert.equal(review.status, "ready");
  const reviewSession = readSession(ctx.home, review.sessionId);
  await fin({ sessionId: review.sessionId, outputs: [JSON.stringify(output(reviewSession))], home: ctx.home });
  const again = await prepare({ pluginDir: PLUGIN, mode: "review", handle: "calibration", dir: ctx.dir, home: ctx.home });
  assert.equal(again.status, "cached", "the round in the case matches, so review mode would reuse it");
  const roundFile = join(ctx.dir, "reviews", "round-01.json");
  const before = readFileSync(roundFile);

  const { prepared, session, done } = await run(ctx);
  assert.equal(prepared.status, "ready");
  assert.equal(session.round, 1);
  assert.equal(session.previous, null, "a calibration run never builds on a round in the case");
  assert.equal(done.file, join(session.run_dir, "scorecard.json"));
  assert.deepEqual(list(join(ctx.dir, "reviews")), ["round-01.json"], "the case's reviews/ is never touched");
  assert.ok(readFileSync(roundFile).equals(before));
});

test("a candidate standard that differs from the plugin's is the one used, and its hash is recorded", async () => {
  const ctx = setup();
  const cand = candidate();
  writeFileSync(join(cand, "reviewer-prompt.md"), `${readFileSync(join(cand, "reviewer-prompt.md"), "utf8")}\nCandidate wording for calibration.\n`);
  // The candidate's Note asks for two reviewers: the count follows the copied standard's type file.
  editFile(join(cand, "types", "note.yaml"), /^reviewers: 1$/m, "reviewers: 2");
  const hash = checks.standardHash(cand);
  assert.notEqual(hash, standard.sha256);

  const r = await calibrate(ctx, { standardDir: cand });
  assert.equal(r.status, "ready");
  assert.equal(r.reviewers, 2);
  const session = readSession(ctx.home, r.sessionId);
  const copy = join(ctx.runRoot, hash.slice(0, 12), r.sessionId, "standard");
  assert.equal(session.standard_dir, copy, "the standard is read from the run's own copy");
  assert.equal(session.standard_sha256, hash);
  assert.equal(checks.standardHash(copy), hash);
  assert.equal(session.prompt_sha256, checks.hashFile(join(cand, "reviewer-prompt.md")));
  assert.equal(session.reviewers, 2);
  assert.equal(session.run_dir, join(ctx.runRoot, hash.slice(0, 12), r.sessionId, ctx.c.id));
  assert.match(readFileSync(join(r.sandboxDir, "reviewer-prompt.md"), "utf8"), /Candidate wording for calibration\./);

  const outputs = [JSON.stringify(output(session)), JSON.stringify(output(session))];
  const done = await fin({ sessionId: r.sessionId, outputs, home: ctx.home });
  assert.equal(done.scorecard.standard_sha256, hash);
  assert.equal(done.scorecard.reviewer_version.prompt_sha256, session.prompt_sha256);
  assert.equal(done.scorecard.reviewers.length, 2);
});

test("editing the candidate folder after prepare does not change the run (N18)", async () => {
  const ctx = setup();
  const cand = candidate();
  const hash = checks.standardHash(cand);
  const r = await calibrate(ctx, { standardDir: cand });
  assert.equal(r.status, "ready");
  const session = readSession(ctx.home, r.sessionId);
  writeFileSync(join(cand, "reviewer-prompt.md"), "An edit made after prepare.\n");
  editFile(join(cand, "types", "note.yaml"), /^reviewers: 1$/m, "reviewers: 2");

  const done = await fin({ sessionId: r.sessionId, outputs: [JSON.stringify(output(session))], home: ctx.home });
  assert.equal(done.scorecard.standard_sha256, hash);
  assert.equal(done.scorecard.reviewers.length, 1);
  assert.equal(checks.standardHash(session.standard_dir), hash, "the copy is as prepare made it");
  assert.ok(existsSync(join(session.run_dir, "scorecard.json")));
});

test("a changed copy inside the run folder is refused at finish", async () => {
  const ctx = setup();
  const r = await calibrate(ctx);
  assert.equal(r.status, "ready");
  const session = readSession(ctx.home, r.sessionId);
  writeFileSync(join(session.standard_dir, "reviewer-prompt.md"), "A changed copy.\n");
  await assert.rejects(fin({ sessionId: r.sessionId, outputs: [JSON.stringify(output(session))], home: ctx.home }),
    (err) => err instanceof SessionError && /standard/.test(err.message));
  assert.deepEqual(list(session.run_dir), [], "no scorecard is written");
  assert.ok(!existsSync(sessionFile(ctx.home, r.sessionId)), "the session can no longer be used");
});

test("a file added to the copy inside the run folder is refused at finish", async () => {
  const ctx = setup();
  const r = await calibrate(ctx);
  const session = readSession(ctx.home, r.sessionId);
  writeFileSync(join(session.standard_dir, "types", "extra.yaml"), "reviewers: 1\n");
  await assert.rejects(fin({ sessionId: r.sessionId, outputs: [JSON.stringify(output(session))], home: ctx.home }), SessionError);
  assert.deepEqual(list(session.run_dir), []);
});

test("a case failing a script check is refused", async () => {
  const ctx = setup(NOTE_MISSING_SECTION);
  const r = await calibrate(ctx);
  assert.equal(r.status, "script-findings");
  assert.ok(r.findings.some((f) => f.check === "C-S2"), JSON.stringify(r.findings));
  assert.deepEqual(sessionFiles(ctx.home), [], "no session is written");
  assert.deepEqual(list(ctx.runRoot), [], "no run folder or standard copy is left");
});

test("the command line with --standard-dir, --case-id and --run-root produces the same session as the library call", async () => {
  const ctx = setup();
  const lib = await calibrate(ctx);
  assert.equal(lib.status, "ready");
  const cli = spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), "review", "prepare", ctx.dir, "--calibration",
    "--standard-dir", STANDARD, "--case-id", ctx.c.id, "--run-root", ctx.runRoot, "--today", ctx.c.as_of], { encoding: "utf8", env: cleanEnv({ A4E_HOME: ctx.home }) });
  assert.equal(cli.status, 0, cli.stderr);
  const printed = JSON.parse(cli.stdout);
  sandboxes.add(printed.sandboxDir);
  assert.equal(printed.status, "ready");
  const a = readSession(ctx.home, lib.sessionId);
  const b = readSession(ctx.home, printed.sessionId);
  // Only what comes from the session id and the time differs.
  const own = ["session_id", "sandbox_dir", "run_dir", "standard_dir", "created"];
  const without = (s) => Object.fromEntries(Object.entries(s).filter(([k]) => !own.includes(k)));
  assert.deepEqual(without(b), without(a));
  assert.equal(b.run_dir, join(ctx.runRoot, standard.sha256.slice(0, 12), printed.sessionId, ctx.c.id));
  assert.equal(b.standard_dir, join(ctx.runRoot, standard.sha256.slice(0, 12), printed.sessionId, "standard"));
  assert.equal(printed.runDir, b.run_dir);

  // The command finishes a calibration session with review finish (run in this process, so claude is never started).
  const out = join(temp("a4e-calibration-output-"), "reviewer-1.json");
  writeFileSync(out, JSON.stringify(output(b)));
  let text = "";
  let errors = "";
  const code = await runCommand(["review", "finish", "--session", printed.sessionId, "--output", out],
    { stdout: { write: (s) => (text += s) }, stderr: { write: (s) => (errors += s) }, home: ctx.home, exec: fakeExec });
  assert.equal(code, 0, errors);
  const result = JSON.parse(text);
  assert.equal(result.mode, "calibration");
  assert.equal(result.file, join(b.run_dir, "scorecard.json"));
  assert.equal(JSON.parse(readFileSync(result.file, "utf8")).calibration, true);
});

test("the command line refuses calibration flags without --calibration, a missing value, --handle and --short with --calibration", () => {
  const ctx = setup();
  const a4e = (args) => spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), ...args], { encoding: "utf8", env: cleanEnv({ A4E_HOME: ctx.home }) });
  const full = ["review", "prepare", ctx.dir, "--calibration", "--standard-dir", STANDARD, "--case-id", ctx.c.id, "--run-root", ctx.runRoot, "--today", ctx.c.as_of];
  for (const flag of ["--standard-dir", "--case-id", "--run-root", "--today"]) {
    const i = full.indexOf(flag);
    const r = a4e([...full.slice(0, i), ...full.slice(i + 2)]);
    assert.equal(r.status, 2, `without ${flag}`);
    assert.match(r.stderr, new RegExp(`${flag} is required with --calibration`));
  }
  const r = a4e(["review", "prepare", ctx.dir, "--standard-dir", STANDARD]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--standard-dir is only for --calibration/);
  const h = a4e([...full, "--handle", "nick-l"]);
  assert.equal(h.status, 2);
  assert.match(h.stderr, /--handle/);
  assert.deepEqual(sessionFiles(ctx.home), []);
  assert.deepEqual(list(ctx.runRoot), []);
  const short = a4e([...full, "--short"]);
  assert.equal(short.status, 2);
  assert.match(short.stderr, /--short is not used with --calibration/);
  const help = a4e(["--help"]).stdout;
  assert.ok(help.includes("a4e review prepare <dir> --calibration --standard-dir <dir> --case-id <id> --run-root <dir> --today <YYYY-MM-DD>"));
});

// ---- the rulings -------------------------------------------------------------------------------------------------

test("a Tutorial case dated by as_of passes its script checks regardless of the real date", async () => {
  const ctx = setup(TUTORIAL);
  // A clock years after the case: the session's time follows it, the script checks follow `today`.
  const r = await calibrate(ctx, { now: new Date("2031-06-01T12:00:00Z") });
  assert.equal(r.status, "ready", JSON.stringify(r.findings ?? r));
  // The same case with a `today` more than six months after its Tested on date fails U9, so `today` is what the checks use.
  const late = await calibrate({ ...ctx, c: { ...ctx.c, as_of: "2031-06-01" } });
  assert.equal(late.status, "script-findings");
  assert.ok(late.findings.some((f) => f.check === "U9"), JSON.stringify(late.findings));
});

test("calibration prepare requires a real date, a case id, a standard folder, a run root and no handle", async () => {
  const ctx = setup();
  for (const today of [undefined, "", "2026-12-7", "2026-13-01", "2026-02-30", "07/12/2026", 20261207]) {
    await assert.rejects(calibrate(ctx, { today }), (err) => err instanceof SessionError && /today/.test(err.message), String(today));
  }
  for (const caseId of [undefined, "", "Has Capitals", "../escape", "a/b", "-dash-first", "standard"]) {
    await assert.rejects(calibrate(ctx, { caseId }), (err) => err instanceof SessionError && /case id/.test(err.message), String(caseId));
  }
  await assert.rejects(calibrate(ctx, { standardDir: undefined }), SessionError);
  await assert.rejects(calibrate(ctx, { standardDir: join(ctx.runRoot, "missing") }), SessionError);
  await assert.rejects(calibrate(ctx, { runRoot: undefined }), SessionError);
  await assert.rejects(calibrate(ctx, { runRoot: join(ctx.runRoot, "missing") }), SessionError);
  await assert.rejects(calibrate(ctx, { handle: "nick-l" }), (err) => err instanceof SessionError && /handle/.test(err.message));
  assert.deepEqual(sessionFiles(ctx.home), []);
  assert.deepEqual(list(ctx.runRoot), []);
});

test("a Technical report case asks for two reviewers, and one output is refused with nothing written", async () => {
  const ctx = setup(REPORT);
  const r = await calibrate(ctx);
  assert.equal(r.status, "ready", JSON.stringify(r.findings ?? r));
  assert.equal(r.reviewers, 2);
  const session = readSession(ctx.home, r.sessionId);
  assert.equal(session.reviewers, 2);
  await assert.rejects(fin({ sessionId: r.sessionId, outputs: [JSON.stringify(output(session))], home: ctx.home }), isOutputError);
  assert.deepEqual(list(session.run_dir), [], "nothing is written");
  assert.ok(existsSync(sessionFile(ctx.home, r.sessionId)), "the session is kept for a retry");
  // Two reviewers who split on a must-pass check: the same combine path as review mode.
  const mustPass = session.applicable.find((c) => c.kind === "reviewer" && c.must_pass).id;
  const done = await fin({ sessionId: r.sessionId, outputs: [JSON.stringify(output(session)), JSON.stringify(output(session, { failing: [mustPass] }))], home: ctx.home });
  assert.equal(done.scorecard.decision, "needs-editor");
  assert.equal(done.scorecard.reviewers.length, 2);
});

test("the run root is kept apart from the case, the standard and any content/ tree, and every path is stored absolute", async () => {
  const ctx = setup();
  const inCase = join(ctx.dir, "runs");
  mkdirSync(inCase);
  await assert.rejects(calibrate(ctx, { runRoot: inCase }), (err) => err instanceof SessionError && /case/.test(err.message));
  await assert.rejects(calibrate(ctx, { runRoot: ctx.dir }), SessionError);
  const cand = candidate();
  mkdirSync(join(cand, "runs"));
  await assert.rejects(calibrate(ctx, { standardDir: cand, runRoot: join(cand, "runs") }), (err) => err instanceof SessionError && /standard/.test(err.message));
  // A content/ tree of a repository: the platform's own, and one in any other clone.
  const contentTree = (err) => err instanceof SessionError && /a content\/ tree of a repository/.test(err.message);
  await assert.rejects(calibrate(ctx, { runRoot: join(REPO, "content", "calibration-runs") }), contentTree);
  const clone = temp("a4e-calibration-clone-");
  mkdirSync(join(clone, ".git"));
  mkdirSync(join(clone, "content", "runs"), { recursive: true });
  await assert.rejects(calibrate(ctx, { runRoot: join(clone, "content", "runs") }), contentTree);
  // Where the file system ignores case, CONTENT/ is the same folder.
  if (process.platform === "win32" || process.platform === "darwin") {
    await assert.rejects(calibrate(ctx, { runRoot: join(clone, "CONTENT", "runs") }), contentTree);
  }
  assert.deepEqual(list(join(clone, "content", "runs")), []);
  assert.deepEqual(sessionFiles(ctx.home), []);

  const r = await calibrate(ctx);
  const session = readSession(ctx.home, r.sessionId);
  for (const key of ["contribution_dir", "standard_dir", "run_dir", "plugin_dir", "sandbox_dir"]) assert.ok(isAbsolute(session[key]), key);
});

test("review finish refuses a calibration session given to evaluate finish", async () => {
  const ctx = setup();
  const r = await calibrate(ctx);
  const session = readSession(ctx.home, r.sessionId);
  await assert.rejects(fin({ sessionId: r.sessionId, outputs: [JSON.stringify(output(session))], home: ctx.home, mode: "evaluator" }),
    (err) => err instanceof SessionError && /review finish/.test(err.message));
  assert.ok(existsSync(sessionFile(ctx.home, r.sessionId)), "a mode mismatch keeps the session");
});

// ---- polish round (review minors M2, M3) ---------------------------------------------------------------------------

// A copy of the plugin (its standard and compat.json; the bundle re-exports the real one, so its error classes are the
// ones this file checks against).
function pluginCopy() {
  const plugin = temp("a4e-calibration-plugin-");
  cpSync(STANDARD, join(plugin, "standard"), { recursive: true });
  cpSync(join(PLUGIN, "compat.json"), join(plugin, "compat.json"));
  mkdirSync(join(plugin, "checks"));
  const real = pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href;
  writeFileSync(join(plugin, "checks", "a4e-checks.mjs"), `export * from ${JSON.stringify(real)};\n`);
  return plugin;
}

// A junction (Windows) or a symbolic link (elsewhere) at `path` to the folder `target`, or null when this machine refuses it.
function linkFolder(target, path) {
  try {
    symlinkSync(target, path, "junction");
    return path;
  } catch (err) {
    if (err.code === "EPERM") return null;
    throw err;
  }
}

test("a run root inside the plugin's own standard/ is refused, by its path and by its real path, when the candidate is elsewhere", async (t) => {
  const ctx = setup();
  const cand = candidate();
  const isPluginStandard = (err) => err instanceof SessionError && /inside the standard folder .*standard/.test(err.message);
  // The real plugin: refused before anything is looked up, so nothing is ever created under it.
  await assert.rejects(calibrate(ctx, { standardDir: cand, runRoot: join(STANDARD, "runs") }), isPluginStandard);
  assert.ok(!existsSync(join(STANDARD, "runs")));
  // A plugin copy whose standard/ holds a run root folder, given directly and through a link.
  const plugin = pluginCopy();
  const inside = join(plugin, "standard", "runs");
  mkdirSync(inside);
  await assert.rejects(calibrate(ctx, { pluginDir: plugin, standardDir: cand, runRoot: inside }), isPluginStandard);
  assert.deepEqual(list(inside), []);
  const link = linkFolder(inside, join(temp("a4e-calibration-link-"), "runs"));
  if (link === null) {
    t.skip("creating a link needs extra rights on this machine (EPERM); the lexical case above still ran");
    return;
  }
  await assert.rejects(calibrate(ctx, { pluginDir: plugin, standardDir: cand, runRoot: link }), isPluginStandard);
  assert.deepEqual(list(inside), []);
  assert.deepEqual(sessionFiles(ctx.home), []);
});

test("a hash folder under the run root that is a link to elsewhere is refused, and nothing is written through it", async (t) => {
  const ctx = setup();
  const clone = temp("a4e-calibration-clone-");
  mkdirSync(join(clone, ".git"));
  const target = join(clone, "content", "runs");
  mkdirSync(target, { recursive: true });
  const hashDir = join(ctx.runRoot, standard.sha256.slice(0, 12));
  if (linkFolder(target, hashDir) === null) {
    t.skip("creating a link needs extra rights on this machine (EPERM); CI on Linux runs this test");
    return;
  }
  await assert.rejects(calibrate(ctx), (err) => err instanceof SessionError && /is not a folder \(it is a link or a file\)/.test(err.message));
  assert.deepEqual(list(target), [], "nothing is written in the content tree");
  assert.ok(lstatSync(hashDir).isSymbolicLink(), "the link this call did not make is left as it was");
  assert.deepEqual(sessionFiles(ctx.home), []);
});
