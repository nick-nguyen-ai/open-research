// The live run wrapper's code state and large outputs (Task 60: M40, N53, N54) and the run-record items carried from
// Stage 2 (observed.platform, supplied.tools, an environment with no lock file, --lock, T6, T8). Each project is a
// real git repository in the OS temp folder, removed after the test; the command is a fake one that writes files.
import { FAKE_KEY, FAKE_KEY_ID } from "./fake-secrets.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { release, tmpdir, type } from "node:os";
import { basename, join, parse, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import * as checks from "../checks/a4e-checks.mjs";
import { defaultExec, loadPluginStandard } from "../lib/config.mjs";
import { initWork, readWork } from "../lib/work.mjs";
import { RecordError, SafetyError, TooLargeError, WRITE_LOCK, removeLeftovers, removeStaleLock, writePending, writeRun } from "../lib/record.mjs";
import { PENDING_DIR, environmentPathOf, runAndRecord, withTools } from "../lib/run.mjs";
import { run } from "../bin/a4e.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const standard = await loadPluginStandard(PLUGIN);
const safety = standard.safety;
const KEY = FAKE_KEY;
const hasGit = spawnSync("git", ["--version"]).status === 0;
const needsGit = { skip: !hasGit && "git is not installed" };
const MB = 1024 * 1024;

// A project that is a git repository with two commits (eval.py, then the .gitignore work init wrote, as a project
// commits it), holding a work folder. An untracked .gitignore makes the tree dirty (fix wave F1), so a test that wants
// one makes it.
function repo(id = "first-tutorial") {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "a4e-state-")));
  const git = (...args) => {
    const r = spawnSync("git", ["-c", "user.name=Ada Example", "-c", "user.email=ada@example.org", "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const file = (rel, content) => {
    const abs = join(root, ...rel.split("/"));
    mkdirSync(join(abs, ".."), { recursive: true });
    writeFileSync(abs, content);
    return abs;
  };
  git("init", "-q", "-b", "main");
  git("config", "core.autocrlf", "false");
  file("eval.py", "import helper\nprint(1)\n");
  git("add", "eval.py");
  git("commit", "-q", "-m", "first");
  const workDir = initWork({ projectDir: root, id, type: "note", standard });
  git("add", ".gitignore");
  git("commit", "-q", "-m", "ignore the work folders");
  return { root, workDir, file, git, head: git("rev-parse", "HEAD"), done: () => rmSync(root, { recursive: true, force: true }) };
}

// A fake exec: the command (spawned with stdio "inherit") calls `onRun` and exits with `code`; git is the real one.
function fakeExec({ code = 0, onRun = () => {} } = {}) {
  const calls = [];
  const exec = async (cmd, args = [], options = {}) => {
    calls.push({ cmd, args, options });
    if (options.stdio === "inherit") {
      await onRun();
      return { code };
    }
    if (cmd === "git") return defaultExec(cmd, args, options);
    if (args.length === 1 && args[0] === "--version" && cmd === "python") return { stdout: "Python 3.12.4\n", stderr: "" };
    throw Object.assign(new Error(`${cmd} is not installed`), { code: "ENOENT" });
  };
  exec.ran = () => calls.filter((c) => c.options.stdio === "inherit");
  return exec;
}

let tick = 0;
const clock = () => new Date(Date.UTC(2026, 11, 6, 9, 0, tick++));

const wrap = (p, options = {}) => runAndRecord({
  command: ["python", "eval.py"], cwd: p.root, workDir: p.workDir, role: "treatment", watch: ["out"], checks, safety, now: clock,
  exec: fakeExec({ onRun: () => p.file("out/scores.json", '{"f1": 0.72}\n') }), ...options
});
const valid = (record) => assert.equal(checks.getValidator("run-record")(record), true, JSON.stringify(checks.getValidator("run-record").errors));
const recordText = (p, id) => readFileSync(join(p.workDir, "evidence", "runs", `${id}.yaml`), "utf8");
const untrackedDir = (p, id) => join(p.workDir, "evidence", "code", "untracked", id);
const statIsFile = (abs) => statSync(abs, { throwIfNoEntry: false })?.isFile() === true;
const listing = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map((n) => n.replaceAll("\\", "/")).sort() : []);

function capture() {
  let text = "";
  return { write: (s) => { text += s; }, get text() { return text; } };
}
const cli = async (argv, exec = fakeExec(), lock) => {
  const stdout = capture();
  const stderr = capture();
  const code = await run(argv, { stdout, stderr, exec, lock });
  return { code, stdout: stdout.text, stderr: stderr.text };
};

// ---- the brief's Step 1 tests ------------------------------------------------------------------------------------

test("a dirty tree saves a patch", needsGit, async () => {
  const p = repo();
  try {
    p.file("eval.py", "import helper\nprint(2)\n");
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    const patch = join(p.workDir, "evidence", "runs", "treat-01.patch");
    assert.deepEqual(record.observed.code, {
      repository: basename(p.root), commit: p.head, dirty: true, patch: "runs/treat-01.patch", patch_sha256: checks.hashFile(patch)
    });
    assert.match(readFileSync(patch, "utf8"), /^-print\(1\)$/m);
    // The saved patch rebuilds the tree from the commit.
    p.git("checkout", "-q", "--", "eval.py");
    p.git("apply", patch);
    assert.equal(readFileSync(join(p.root, "eval.py"), "utf8"), "import helper\nprint(2)\n");
  } finally {
    p.done();
  }
});

test("a patch containing a secret gives unrebuildable", needsGit, async () => {
  const p = repo();
  try {
    p.file("eval.py", `import helper\nKEY = "${KEY}"\n`);
    const { record, notes } = await wrap(p, { id: "treat-01" });
    valid(record);
    assert.equal(record.observed.code.dirty, true);
    assert.match(record.observed.code.unrebuildable, /safety scan/);
    assert.equal(record.observed.code.patch, undefined);
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-01.patch")), false);
    assert.ok(notes.some((n) => /not be rebuildable|not rebuildable/.test(n)), "the person is told before the run");
    for (const text of [recordText(p, "treat-01"), ...notes]) assert.ok(!text.includes(KEY));
  } finally {
    p.done();
  }
});

test("an untracked helper.py imported by the script is copied and listed", needsGit, async () => {
  const p = repo();
  try {
    p.file("helper.py", "def f():\n    return 1\n");
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    const copy = join(untrackedDir(p, "treat-01"), "helper.py");
    assert.equal(readFileSync(copy, "utf8"), "def f():\n    return 1\n");
    assert.deepEqual(record.observed.code, {
      repository: basename(p.root), commit: p.head, dirty: true, untracked: [{ path: "helper.py", sha256: checks.hashFile(copy) }]
    });
  } finally {
    p.done();
  }
});

test("an untracked file holding a secret gives unrebuildable", needsGit, async () => {
  const p = repo();
  try {
    p.file("helper.py", `TOKEN = "${KEY}"\n`);
    p.file("other.py", "x = 1\n");
    const { record, notes } = await wrap(p, { id: "treat-01" });
    valid(record);
    assert.match(record.observed.code.unrebuildable, /helper\.py.*safety scan/);
    assert.equal(record.observed.code.untracked, undefined, "nothing untracked is listed");
    assert.deepEqual(listing(untrackedDir(p, "treat-01")), [], "nothing untracked is copied");
    for (const text of [recordText(p, "treat-01"), ...notes]) assert.ok(!text.includes(KEY));
  } finally {
    p.done();
  }
});

test("a git-ignored file is neither copied nor listed", needsGit, async () => {
  const p = repo();
  try {
    p.file(".gitignore", "cache/\nlocal.py\n");
    p.git("add", ".gitignore");
    p.git("commit", "-q", "-m", "ignore");
    p.file("cache/helper.py", "x = 1\n");
    p.file("local.py", "y = 2\n");
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    assert.deepEqual(record.observed.code, { repository: basename(p.root), commit: p.git("rev-parse", "HEAD"), dirty: false });
    assert.deepEqual(listing(untrackedDir(p, "treat-01")), []);
  } finally {
    p.done();
  }
});

test("a 6 MB output leaves a pending run, and run finish with a summary completes it with derived_from", needsGit, async () => {
  const p = repo();
  try {
    const exec = fakeExec({ onRun: () => {
      p.file("out/big.bin", Buffer.alloc(6 * MB, 7));
      p.file("out/small.json", "{\"n\": 1}\n");
    } });
    const big = join(p.root, "out", "big.bin");
    await assert.rejects(wrap(p, { id: "treat-01", exec }), (err) => err instanceof TooLargeError && err.files.some((f) => f.path === "out/big.bin")
      && err.pending === "treat-01" && /a4e run finish/.test(err.message));
    const pending = join(p.workDir, PENDING_DIR, "treat-01.json");
    assert.ok(existsSync(pending), "the pending record is in the work folder");
    assert.ok(!readFileSync(pending, "utf8").includes(p.root.replaceAll("\\", "/")) && !readFileSync(pending, "utf8").includes(JSON.stringify(p.root).slice(1, -1)), "no absolute path");
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-01.yaml")), false);
    assert.deepEqual(readWork(p.workDir).runs, []);

    const summary = join(p.workDir, "summaries", "big-summary.json");
    mkdirSync(join(p.workDir, "summaries"));
    writeFileSync(summary, "{\"mean\": 7}\n");
    const done = await cli(["run", "finish", "--work-dir", p.workDir, "treat-01", "--summary", `${big}=${summary}`, "--method", "python summarize.py out/big.bin"]);
    assert.equal(done.code, 0, done.stderr);
    assert.match(done.stdout, /recorded run treat-01 in evidence\/runs\/treat-01\.yaml/);
    const record = checks.parseYaml(recordText(p, "treat-01"));
    valid(record);
    assert.equal(record.observed.exit_code, 0);
    assert.deepEqual(record.observed.outputs, [
      { path: "results/treat-01/out/big-summary.json", sha256: checks.hashFile(summary),
        derived_from: { path: "out/big.bin", sha256: checks.hashFile(big), size: 6 * MB, method: "python summarize.py out/big.bin" } },
      { path: "results/treat-01/out/small.json", sha256: checks.hashFile(join(p.root, "out", "small.json")) }
    ]);
    assert.deepEqual(listing(join(p.workDir, "evidence", "results", "treat-01")), ["out", "out/big-summary.json", "out/small.json"], "the original is never copied");
    assert.equal(existsSync(pending), false, "the pending record is removed");
    assert.deepEqual(readWork(p.workDir).runs, ["treat-01"]);
  } finally {
    p.done();
  }
});

test("a pending run from a dirty tree keeps its code state: run finish saves the patch and the untracked copy", needsGit, async () => {
  const p = repo();
  try {
    p.file("eval.py", "import helper\nprint(2)\n");
    p.file("helper.py", "def f():\n    return 1\n");
    const big = join(p.root, "out", "big.bin");
    await assert.rejects(wrap(p, { id: "treat-01", exec: fakeExec({ onRun: () => p.file("out/big.bin", Buffer.alloc(6 * MB, 5)) }) }), TooLargeError);
    // The tree changes after the run: the record keeps the state the command ran with.
    p.file("eval.py", "import helper\nprint(3)\n");
    const summary = join(p.workDir, "big-summary.json");
    writeFileSync(summary, "{\"mean\": 5}\n");
    const done = await cli(["run", "finish", "--work-dir", p.workDir, "treat-01", "--summary", `${big}=${summary}`, "--method", "summarize"]);
    assert.equal(done.code, 0, done.stderr);
    const record = checks.parseYaml(recordText(p, "treat-01"));
    valid(record);
    const patch = join(p.workDir, "evidence", "runs", "treat-01.patch");
    const copy = join(untrackedDir(p, "treat-01"), "helper.py");
    assert.match(readFileSync(patch, "utf8"), /^\+print\(2\)$/m);
    assert.equal(readFileSync(copy, "utf8"), "def f():\n    return 1\n");
    assert.deepEqual(record.observed.code, {
      repository: basename(p.root), commit: p.head, dirty: true, patch: "runs/treat-01.patch", patch_sha256: checks.hashFile(patch),
      untracked: [{ path: "helper.py", sha256: checks.hashFile(copy) }]
    });
  } finally {
    p.done();
  }
});

test("run finish scans the pending code state again: a secret put into the pending file is refused by kind, never the text", needsGit, async () => {
  const p = repo();
  try {
    p.file("eval.py", "import helper\nprint(2)\n");
    const big = join(p.root, "out", "big.bin");
    await assert.rejects(wrap(p, { id: "treat-01", exec: fakeExec({ onRun: () => p.file("out/big.bin", Buffer.alloc(6 * MB, 5)) }) }), TooLargeError);
    const pending = join(p.workDir, PENDING_DIR, "treat-01.json");
    const json = JSON.parse(readFileSync(pending, "utf8"));
    json.code.patch += `+KEY = "${KEY}"\n`;
    writeFileSync(pending, JSON.stringify(json));
    const summary = join(p.workDir, "big-summary.json");
    writeFileSync(summary, "{\"mean\": 5}\n");
    const done = await cli(["run", "finish", "--work-dir", p.workDir, "treat-01", "--summary", `${big}=${summary}`, "--method", "summarize"]);
    assert.equal(done.code, 1);
    assert.match(done.stderr, /the patch in \.pending\/treat-01\.json/);
    assert.ok(!done.stderr.includes(KEY) && !done.stdout.includes(KEY));
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-01.patch")), false);
    assert.ok(existsSync(pending), "the pending run is kept");
  } finally {
    p.done();
  }
});

test("run finish without --method exits 2", needsGit, async () => {
  const p = repo();
  try {
    await assert.rejects(wrap(p, { id: "treat-01", exec: fakeExec({ onRun: () => p.file("out/big.bin", Buffer.alloc(6 * MB, 1)) }) }), TooLargeError);
    const summary = join(p.workDir, "s.json");
    writeFileSync(summary, "{}\n");
    const done = await cli(["run", "finish", "--work-dir", p.workDir, "treat-01", "--summary", `${join(p.root, "out", "big.bin")}=${summary}`]);
    assert.equal(done.code, 2);
    assert.match(done.stderr, /--method/);
    assert.ok(existsSync(join(p.workDir, PENDING_DIR, "treat-01.json")), "the pending run stays");
  } finally {
    p.done();
  }
});

// ---- pending runs (ruling 5) and run finish parsing (ruling 3) ---------------------------------------------------

test("run finish refuses an id with no pending record, a summary outside the work folder, and an output changed since the run", needsGit, async () => {
  const p = repo();
  try {
    const big = join(p.root, "out", "big.bin");
    await assert.rejects(wrap(p, { id: "treat-01", exec: fakeExec({ onRun: () => {
      p.file("out/big.bin", Buffer.alloc(6 * MB, 2));
      p.file("out/small.json", "1\n");
    } }) }), TooLargeError);
    const inside = join(p.workDir, "s.json");
    writeFileSync(inside, "{}\n");
    const outside = p.file("s-outside.json", "{}\n");
    const finish = (id, summary) => cli(["run", "finish", "--work-dir", p.workDir, id, "--summary", `${big}=${summary}`, "--method", "head -c 100"]);

    const none = await finish("treat-09", inside);
    assert.equal(none.code, 2);
    assert.match(none.stderr, /no pending run/);
    const away = await finish("treat-01", outside);
    assert.equal(away.code, 2);
    assert.match(away.stderr, /inside the work folder/);
    mkdirSync(join(p.workDir, "evidence", "results", "treat-01"), { recursive: true });
    const underEvidence = join(p.workDir, "evidence", "results", "treat-01", "s.json");
    writeFileSync(underEvidence, "{}\n");
    const inEvidence = await finish("treat-01", underEvidence);
    assert.equal(inEvidence.code, 2);
    assert.match(inEvidence.stderr, /under the work folder's evidence\//);
    rmSync(join(p.workDir, "evidence", "results", "treat-01"), { recursive: true });
    p.file("out/small.json", "2\n");
    const changed = await finish("treat-01", inside);
    assert.equal(changed.code, 1);
    assert.match(changed.stderr, /out\/small\.json.*changed since the run/);
    assert.ok(existsSync(join(p.workDir, PENDING_DIR, "treat-01.json")));
    assert.deepEqual(readWork(p.workDir).runs, []);
  } finally {
    p.done();
  }
});

test("a summary holding a secret is refused by kind and line, never the text; the pending run stays", needsGit, async () => {
  const p = repo();
  try {
    const big = join(p.root, "out", "big.bin");
    await assert.rejects(wrap(p, { id: "treat-01", exec: fakeExec({ onRun: () => p.file("out/big.bin", Buffer.alloc(6 * MB, 3)) }) }), TooLargeError);
    const summary = join(p.workDir, "s.json");
    writeFileSync(summary, `{"key": "${KEY}"}\n`);
    const done = await cli(["run", "finish", "--work-dir", p.workDir, "treat-01", "--summary", `${big}=${summary}`, "--method", "summarize"]);
    assert.equal(done.code, 1);
    assert.match(done.stderr, /safety scan/);
    assert.ok(!done.stderr.includes(KEY) && !done.stdout.includes(KEY));
    assert.ok(existsSync(join(p.workDir, PENDING_DIR, "treat-01.json")));
  } finally {
    p.done();
  }
});

test("a pending run's id is not taken by another run", needsGit, async () => {
  const p = repo();
  try {
    await assert.rejects(wrap(p, { exec: fakeExec({ onRun: () => p.file("out/big.bin", Buffer.alloc(6 * MB, 4)) }) }), (err) => err.pending === "treatment-01");
    const { record } = await wrap(p, { exec: fakeExec({ onRun: () => p.file("out/s.json", "1\n") }) });
    assert.equal(record.id, "treatment-02");
    await assert.rejects(wrap(p, { id: "treatment-01" }), (err) => err instanceof RecordError && /already exists/.test(err.message));
  } finally {
    p.done();
  }
});

test("run finish is a sub-verb only as the first argument after run; a command named finish after -- still runs", needsGit, async () => {
  const p = repo();
  const cwd = process.cwd();
  try {
    process.chdir(p.root);
    const exec = fakeExec({ onRun: () => p.file("out/s.json", "1\n") });
    const ran = await cli(["run", "--work-dir", p.workDir, "--role", "other", "--watch", "out", "--", "finish", "--work-dir", "x"], exec);
    assert.equal(ran.code, 0, ran.stderr);
    assert.deepEqual(exec.ran().map((c) => [c.cmd, ...c.args]), [["finish", "--work-dir", "x"]]);
    assert.equal(checks.parseYaml(recordText(p, "other-01")).observed.command, "finish --work-dir x");
    // "finish" after an option is not the sub-verb: it is a stray word before --.
    const late = await cli(["run", "--work-dir", p.workDir, "finish", "other-01", "--method", "m"], exec);
    assert.equal(late.code, 2);
    assert.equal(exec.ran().length, 1);
  } finally {
    process.chdir(cwd);
    p.done();
  }
});

// ---- the bounded untracked capture (ruling 2) --------------------------------------------------------------------

test("the untracked capture leaves out the environment folder", needsGit, async () => {
  const p = repo();
  try {
    p.file("uv.lock", "version = 1\n");
    p.git("add", "uv.lock");
    p.git("commit", "-q", "-m", "lock");
    p.file(".venv/lib/site.py", "x = 1\n");
    const { record } = await wrap(p, { setupCommand: "uv sync --frozen", environmentPath: ".venv" });
    assert.equal(record.observed.code.dirty, false);
  } finally {
    p.done();
  }
});

test("the untracked capture leaves out .a4e/ folders, the work folder among them", needsGit, async () => {
  const p = repo();
  try {
    p.file(".a4e/notes.md", "local state\n");
    p.file("sub/.a4e/other.md", "local state\n");
    const { record } = await wrap(p, {});
    assert.equal(record.observed.code.dirty, false);
  } finally {
    p.done();
  }
});

test("the untracked capture leaves out the watched output paths", needsGit, async () => {
  const p = repo();
  try {
    p.file("out/old.json", "{}\n");
    p.file("results.txt", "old\n");
    const { record } = await wrap(p, { watch: ["out", "results.txt"] });
    assert.equal(record.observed.code.dirty, false);
  } finally {
    p.done();
  }
});

test("the untracked capture leaves out every a4e-clean-runs/ folder except the run's own", needsGit, async () => {
  const p = repo();
  try {
    p.file("a4e-clean-runs/first-tutorial/other-01/helper.py", "old = 1\n");
    p.file("a4e-clean-runs/another/other-01/x.py", "x = 1\n");
    const own = join(p.root, "a4e-clean-runs", "first-tutorial", "other-02");
    p.file("a4e-clean-runs/first-tutorial/other-02/helper.py", "new = 2\n");
    const { record } = await wrap(p, { id: "other-02", role: "other", cwd: own,
      exec: fakeExec({ onRun: () => p.file("a4e-clean-runs/first-tutorial/other-02/out/s.json", "1\n") }) });
    valid(record);
    assert.deepEqual(record.observed.code.untracked.map((u) => u.path), ["a4e-clean-runs/first-tutorial/other-02/helper.py"]);
    assert.equal(record.observed.code.untracked_elsewhere, 2, "the other clean runs' files are counted, never saved (fix wave F1)");
  } finally {
    p.done();
  }
});

test("the untracked capture leaves out .claude/ and .harness/ folders", needsGit, async () => {
  const p = repo();
  try {
    p.file(".claude/settings.json", "{}\n");
    p.file(".harness/memory/notes.md", "x\n");
    p.file("sub/.claude/agents.md", "x\n");
    const { record } = await wrap(p, {});
    assert.equal(record.observed.code.dirty, false);
  } finally {
    p.done();
  }
});

test("an untracked credential or settings file is never saved: the tree stays dirty and the code unrebuildable, with a count and no name", needsGit, async () => {
  const p = repo();
  try {
    const names = [".env", ".env.local", "server.pem", "id_ed25519", "id_rsa.pub", "credentials", "credentials.json", "config/settings.local.json"];
    for (const name of names) p.file(name, "not code\n");
    p.file("helper.py", "def f():\n    return 1\n");
    const { record, notes } = await wrap(p, { id: "treat-01" });
    valid(record);
    assert.equal(record.observed.code.dirty, true);
    assert.match(record.observed.code.unrebuildable, /8 untracked files were left out because their names mark them as a credential or settings file/);
    // D2: code that cannot be rebuilt keeps no copy, so helper.py is not saved either.
    assert.equal(record.observed.code.untracked, undefined);
    assert.deepEqual(listing(untrackedDir(p, "treat-01")), []);
    assert.ok(notes.some((n) => /not be rebuildable|not rebuildable/.test(n)), notes.join("\n"));
    const text = recordText(p, "treat-01");
    // The reason lists the name patterns; it never names the files themselves.
    for (const name of ["server.pem", "id_rsa.pub", "credentials.json", "config/settings.local.json", ".env.local"]) {
      assert.ok(!text.includes(name) && !notes.join("\n").includes(name), name);
    }
  } finally {
    p.done();
  }
});

test("an untracked .env alone keeps dirty: true and gives unrebuildable, without its name (fix round 1, Important 3)", needsGit, async () => {
  const p = repo();
  try {
    p.file(".env", "TOKEN=local\n");
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    assert.equal(record.observed.code.dirty, true);
    assert.match(record.observed.code.unrebuildable, /^1 untracked file was left out because its name marks it as a credential or settings file/);
    assert.ok(!recordText(p, "treat-01").includes("TOKEN"));
  } finally {
    p.done();
  }
});

test("ordinary code named like a credential is captured: an imported id_utils.py and credentials_check.py are copied and listed", needsGit, async () => {
  const p = repo();
  try {
    p.file("id_utils.py", "def ids():\n    return [1]\n");
    p.file("credentials_check.py", "def ok():\n    return True\n");
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    assert.equal(record.observed.code.unrebuildable, undefined);
    assert.deepEqual(record.observed.code.untracked.map((u) => u.path), ["credentials_check.py", "id_utils.py"]);
    assert.equal(readFileSync(join(untrackedDir(p, "treat-01"), "id_utils.py"), "utf8"), "def ids():\n    return [1]\n");
  } finally {
    p.done();
  }
});

test("a changed tracked credential or settings file, or one in .claude/, keeps the patch unsaved: unrebuildable with a count, never the name (fix round 1, Important 2)", needsGit, async () => {
  const p = repo();
  try {
    p.file(".env", "HOST=a.example\n");
    p.file(".claude/settings.json", "{}\n");
    p.git("add", ".env", ".claude/settings.json");
    p.git("commit", "-q", "-m", "settings");
    const head = p.git("rev-parse", "HEAD");
    p.file(".env", "HOST=internal.example\n");
    p.file("eval.py", "import helper\nprint(2)\n");
    const env = await wrap(p, { id: "treat-01" });
    valid(env.record);
    assert.deepEqual(env.record.observed.code, {
      repository: basename(p.root), commit: head, dirty: true,
      unrebuildable: env.record.observed.code.unrebuildable
    });
    assert.match(env.record.observed.code.unrebuildable, /^1 changed tracked file is a credential or settings file by name .* so the uncommitted changes \(git diff HEAD\) were not saved$/);
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-01.patch")), false);
    assert.ok(!recordText(p, "treat-01").includes("internal.example"));
    p.git("checkout", "-q", "--", ".env");
    p.file(".claude/settings.json", "{\"model\": \"x\"}\n");
    const claude = await wrap(p, { id: "treat-02" });
    assert.match(claude.record.observed.code.unrebuildable, /^1 changed tracked file is/);
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-02.patch")), false);
  } finally {
    p.done();
  }
});

test("an untracked .gitignore or .gitattributes, which work init may have made, is not copied as code, but makes the tree dirty and is counted, never named (fix wave F1)", needsGit, async () => {
  const p = repo();
  try {
    // As in a project whose .gitignore work init made and nobody committed.
    p.git("rm", "-q", "--cached", ".gitignore");
    p.git("commit", "-q", "-m", "untrack the ignore file");
    p.file("sub/.gitattributes", "*.py text eol=lf\n");
    const { record } = await wrap(p, {});
    valid(record);
    const code = record.observed.code;
    assert.equal(code.dirty, true, "the commit alone does not hold them");
    assert.equal(code.untracked_elsewhere, 2);
    assert.equal(code.untracked, undefined);
    assert.equal(code.unrebuildable, undefined);
    assert.ok(!JSON.stringify(code).includes("gitattributes"));
  } finally {
    p.done();
  }
});

test("dirty is git's answer less only the tool-state folders: a run from the project folder with another clean run's folder untracked is dirty, and counts its files without saving them (fix wave F1)", needsGit, async () => {
  const p = repo();
  try {
    p.file("a4e-clean-runs/first-tutorial/other-01/helper.py", "old = 1\n");
    p.file("a4e-clean-runs/first-tutorial/other-01/evidence/code/untracked/other-01/x.py", "x = 1\n");
    p.file(".claude/settings.json", "{}\n");
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    const code = record.observed.code;
    assert.equal(code.dirty, true);
    assert.equal(code.untracked_elsewhere, 2, "the clean run's file and its untracked copy; .claude/ is never counted");
    assert.equal(code.untracked, undefined);
    assert.equal(code.unrebuildable, undefined);
    assert.ok(!JSON.stringify(code).includes("helper.py"));
  } finally {
    p.done();
  }
});

test("untracked files over 5 MB in total give unrebuildable, and nothing untracked is copied", needsGit, async () => {
  const p = repo();
  try {
    p.file("data/a.txt", "a".repeat(3 * MB));
    p.file("data/b.txt", "b".repeat(3 * MB));
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    assert.match(record.observed.code.unrebuildable, /5 MB/);
    assert.equal(record.observed.code.untracked, undefined);
    assert.deepEqual(listing(untrackedDir(p, "treat-01")), []);
  } finally {
    p.done();
  }
});

test("every untracked file of a clean run's fresh folder is copied under the run's id, those byte for byte the work folder's evidence/code included (Task 61 fix round 1)", needsGit, async () => {
  const p = repo();
  try {
    const code = join(p.workDir, "evidence", "code");
    mkdirSync(join(code, "sample"), { recursive: true });
    writeFileSync(join(code, "tutorial.sh"), "#!/usr/bin/env bash\nmkdir -p out\necho 1 > out/step-1.txt\n");
    writeFileSync(join(code, "requirements.txt"), "pandas==2.2.2\n");
    writeFileSync(join(code, "sample", "index.md"), "# Sample\n");
    const fresh = "a4e-clean-runs/first-tutorial/other-01";
    for (const rel of ["tutorial.sh", "requirements.txt", "sample/index.md"]) {
      p.file(`${fresh}/evidence/code/${rel}`, readFileSync(join(code, ...rel.split("/"))));
    }
    p.file(`${fresh}/tutorial.sh`, readFileSync(join(code, "tutorial.sh")));
    p.file(`${fresh}/requirements.txt`, readFileSync(join(code, "requirements.txt")));
    p.file(`${fresh}/a4e-run.yaml`, "schema: a4e/run-input@1\nenvironment_clean: true\n");
    const { record } = await wrap(p, { id: "other-01", role: "other", cwd: join(p.root, ...fresh.split("/")), command: ["bash", "tutorial.sh"],
      exec: fakeExec({ onRun: () => p.file(`${fresh}/out/step-1.txt`, "1\n") }) });
    valid(record);
    const rels = ["a4e-run.yaml", "evidence/code/requirements.txt", "evidence/code/sample/index.md", "evidence/code/tutorial.sh", "requirements.txt", "tutorial.sh"]
      .map((rel) => `${fresh}/${rel}`);
    const own = (rel) => join(untrackedDir(p, "other-01"), ...rel.split("/"));
    assert.deepEqual(record.observed.code.untracked, rels.map((path) => ({ path, sha256: checks.hashFile(own(path)) })));
    for (const path of rels) {
      assert.ok(readFileSync(own(path)).equals(readFileSync(join(p.root, ...path.split("/")))), `${path} is the run's own byte copy`);
      assert.ok(!("same_as" in record.observed.code.untracked.find((u) => u.path === path)));
    }
    // A later change to the work folder's evidence/code/ leaves the run's own copies, and so its record, as they were.
    writeFileSync(join(code, "tutorial.sh"), "#!/usr/bin/env bash\nmkdir -p out\necho 2 > out/step-1.txt\n");
    assert.equal(checks.hashFile(own(`${fresh}/tutorial.sh`)), record.observed.code.untracked.find((u) => u.path === `${fresh}/tutorial.sh`).sha256);
  } finally {
    p.done();
  }
});

test("a binary file of a fresh folder byte for byte one of the work folder's evidence/code is copied like a text file; another binary file still makes the code not rebuildable, counted, never named (Task 61 fix round 2)", needsGit, async () => {
  const p = repo();
  try {
    const fresh = "a4e-clean-runs/first-tutorial/other-01";
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    mkdirSync(join(p.workDir, "evidence", "code"), { recursive: true });
    writeFileSync(join(p.workDir, "evidence", "code", "figure.png"), png);
    p.file(`${fresh}/evidence/code/figure.png`, png);
    p.file(`${fresh}/tutorial.sh`, "mkdir -p out\n");
    const run = (id, dir) => wrap(p, { id, role: "other", cwd: join(p.root, ...dir.split("/")), command: ["bash", "tutorial.sh"],
      exec: fakeExec({ onRun: () => p.file(`${dir}/out/step-1.txt`, "1\n") }) });
    const { record } = await run("other-01", fresh);
    valid(record);
    assert.equal(record.observed.code.unrebuildable, undefined, "the twin keeps the code rebuildable");
    const copy = join(untrackedDir(p, "other-01"), ...fresh.split("/"), "evidence", "code", "figure.png");
    assert.ok(readFileSync(copy).equals(png), "the binary file is copied byte for byte");
    assert.deepEqual(record.observed.code.untracked.map((u) => u.path), [`${fresh}/evidence/code/figure.png`, `${fresh}/tutorial.sh`]);
    assert.equal(record.observed.code.untracked[0].sha256, checks.hashFile(copy));
    // A binary file that is not the twin of one in evidence/code/ (other bytes) is not saved, and makes the code not
    // rebuildable, as before.
    const other = "a4e-clean-runs/first-tutorial/other-02";
    p.file(`${other}/evidence/code/figure.png`, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 1, 1, 1]));
    p.file(`${other}/tutorial.sh`, "mkdir -p out\n");
    const second = (await run("other-02", other)).record;
    valid(second);
    assert.match(second.observed.code.unrebuildable, /^1 untracked file is not text/);
    assert.ok(!second.observed.code.unrebuildable.includes("figure"), "counted, never named");
    assert.equal(second.observed.code.untracked, undefined, "unrebuildable code keeps no untracked entry");
    assert.deepEqual(listing(untrackedDir(p, "other-02")), []);
  } finally {
    p.done();
  }
});

test("a clean run's untracked capture is its fresh folder: an untracked binary sample and notes elsewhere are counted, never named or copied, and the code stays rebuildable; a run that is not a clean run still gives unrebuildable (Task 61 fix round 3)", needsGit, async () => {
  const p = repo();
  try {
    const fresh = "a4e-clean-runs/first-tutorial/other-01";
    const sample = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
    const code = join(p.workDir, "evidence", "code");
    mkdirSync(code, { recursive: true });
    writeFileSync(join(code, "sample.bin"), sample);
    writeFileSync(join(code, "count.py"), "print(1)\n");
    // The author's project: the sample, untracked, and a note, outside the fresh folder.
    p.file("tutorials/word-count/sample.bin", sample);
    p.file("notes.txt", "to do\n");
    p.file(`${fresh}/evidence/code/sample.bin`, sample);
    p.file(`${fresh}/evidence/code/count.py`, "print(1)\n");
    p.file(`${fresh}/tutorial.sh`, "mkdir -p out\n");
    const { record } = await wrap(p, { id: "other-01", role: "other", cwd: join(p.root, ...fresh.split("/")), command: ["bash", "tutorial.sh"],
      exec: fakeExec({ onRun: () => p.file(`${fresh}/out/step-1.txt`, "1\n") }) });
    valid(record);
    const observed = record.observed.code;
    assert.equal(observed.unrebuildable, undefined, "the files elsewhere are no reason the code cannot be rebuilt");
    assert.equal(observed.dirty, true);
    assert.equal(observed.untracked_elsewhere, 2);
    const rels = ["evidence/code/count.py", "evidence/code/sample.bin", "tutorial.sh"].map((rel) => `${fresh}/${rel}`);
    assert.deepEqual(observed.untracked.map((u) => u.path), rels);
    for (const path of rels) {
      assert.ok(readFileSync(join(untrackedDir(p, "other-01"), ...path.split("/"))).equals(readFileSync(join(p.root, ...path.split("/")))), `${path} is copied`);
    }
    assert.deepEqual(listing(untrackedDir(p, "other-01")).filter((n) => !n.startsWith("a4e-clean-runs")), [], "nothing elsewhere is copied");
    assert.ok(!JSON.stringify(record).includes("notes.txt") && !JSON.stringify(record).includes("tutorials/"), "a file elsewhere is never named");
    // The same project, run from the project folder: not a clean run, so the capture is as before.
    const plain = (await wrap(p, { id: "treat-01" })).record;
    valid(plain);
    assert.match(plain.observed.code.unrebuildable, /^1 untracked file is not text/);
    assert.equal(plain.observed.code.untracked_elsewhere, 4, "the clean run's folder, another run's to this one, is counted (fix wave F1)");
    assert.equal(plain.observed.code.untracked, undefined);
  } finally {
    p.done();
  }
});

test("a clean run with a credential file by name elsewhere in the repository counts it with the rest, and one in its fresh folder still makes the code not rebuildable (Task 61 fix round 3)", needsGit, async () => {
  const p = repo();
  try {
    const fresh = "a4e-clean-runs/first-tutorial/other-01";
    p.file(".env.local", "X=1\n");
    p.file(`${fresh}/tutorial.sh`, "mkdir -p out\n");
    const run = (id, dir) => wrap(p, { id, role: "other", cwd: join(p.root, ...dir.split("/")), command: ["bash", "tutorial.sh"],
      exec: fakeExec({ onRun: () => p.file(`${dir}/out/step-1.txt`, "1\n") }) });
    const first = (await run("other-01", fresh)).record;
    valid(first);
    assert.equal(first.observed.code.unrebuildable, undefined);
    assert.equal(first.observed.code.untracked_elsewhere, 1);
    const other = "a4e-clean-runs/first-tutorial/other-02";
    p.file(`${other}/tutorial.sh`, "mkdir -p out\n");
    p.file(`${other}/.env`, "X=1\n");
    const second = (await run("other-02", other)).record;
    valid(second);
    assert.match(second.observed.code.unrebuildable, /^1 untracked file was left out because its name marks it as a credential or settings file/);
    assert.equal(second.observed.code.untracked_elsewhere, 3, ".env.local, and the first clean run's script and output (fix wave F1)");
  } finally {
    p.done();
  }
});

test("a run in an a4e-clean-runs folder less deep than <work id>/<run id> is not a clean run: its capture is as before (Task 61 fix round 3)", needsGit, async () => {
  const p = repo();
  try {
    p.file("notes.txt", "to do\n");
    p.file("a4e-clean-runs/first-tutorial/tutorial.sh", "mkdir -p out\n");
    const { record } = await wrap(p, { id: "other-01", role: "other", cwd: join(p.root, "a4e-clean-runs", "first-tutorial"), command: ["bash", "tutorial.sh"],
      exec: fakeExec({ onRun: () => p.file("a4e-clean-runs/first-tutorial/out/step-1.txt", "1\n") }) });
    valid(record);
    assert.equal(record.observed.code.untracked_elsewhere, undefined);
    assert.deepEqual(record.observed.code.untracked.map((u) => u.path), ["a4e-clean-runs/first-tutorial/tutorial.sh", "notes.txt"]);
  } finally {
    p.done();
  }
});

// Task 61 fix rounds 4 and 5: a clean run is its own fresh folder however the folder was typed. The record must say
// dirty: true with the fresh folder's files, and spell every path the way the folders list them. The project holds no
// other untracked file, so the reviewer's false record (dirty: false, nothing captured) cannot hide behind another.
const FRESH = "a4e-clean-runs/first-tutorial/other-01";

// The 8.3 short form of an existing path (Windows), or null where there is none (8.3 names off on the volume, or
// another system).
function shortPathOf(abs) {
  if (process.platform !== "win32") return null;
  const r = spawnSync("cmd.exe", ["/d", "/s", "/c", `"for %I in ("${abs}") do @echo %~sI"`], { encoding: "utf8", windowsVerbatimArguments: true });
  const short = r.status === 0 ? r.stdout.trim() : "";
  return short && short.toLowerCase() !== abs.toLowerCase() ? short : null;
}

async function cleanRunTyped(p, typedRoot, typedBelow) {
  const cwd = join(typedRoot, ...typedBelow);
  const { record } = await wrap(p, { id: "other-01", role: "other", cwd, workDir: join(cwd, "..", "..", "..", ".a4e", "work", "first-tutorial"),
    command: ["bash", "tutorial.sh"], exec: fakeExec({ onRun: () => p.file(`${FRESH}/out/step-1.txt`, "1\n") }) });
  valid(record);
  assert.equal(record.observed.code.dirty, true, "the fresh folder's files make the tree dirty");
  assert.equal(record.observed.code.unrebuildable, undefined);
  assert.deepEqual(record.observed.code.untracked.map((u) => u.path), [`${FRESH}/tutorial.sh`], "the fresh folder's file, spelled as on disk");
  assert.equal(record.observed.code.untracked_elsewhere, undefined);
  assert.deepEqual(record.observed.outputs.map((o) => o.path), [`results/other-01/${FRESH}/out/step-1.txt`], "the output spelled as on disk");
  assert.ok(existsSync(join(p.workDir, "evidence", "results", "other-01", ...FRESH.split("/"), "out", "step-1.txt")));
  assert.ok(readdirSync(join(p.workDir, "evidence", "results", "other-01")).includes("a4e-clean-runs"), "the results folder is named as on disk");
}

test("a clean run started from its fresh folder typed in another case is its own clean run: dirty, its files captured, every path spelled as on disk (Task 61 fix rounds 4 and 5)", needsGit, async (t) => {
  const p = repo();
  try {
    p.file(`${FRESH}/tutorial.sh`, "mkdir -p out\n");
    if (!existsSync(join(p.root, "A4E-Clean-Runs", "First-Tutorial", "Other-01"))) {
      t.skip("this file system tells names apart by case, so a folder typed in another case is another folder");
      return;
    }
    await cleanRunTyped(p, p.root, ["A4E-Clean-Runs", "First-Tutorial", "Other-01"]);
  } finally {
    p.done();
  }
});

test("a clean run started through an 8.3 short name below the repository's top is its own clean run, spelled with the long names (Task 61 fix round 5)", needsGit, async (t) => {
  const p = repo();
  try {
    p.file(`${FRESH}/tutorial.sh`, "mkdir -p out\n");
    const short = shortPathOf(join(p.root, "a4e-clean-runs"));
    if (short === null) {
      t.skip("no 8.3 short name here (another system, or short names are off on this volume)");
      return;
    }
    await cleanRunTyped(p, p.root, [basename(short), "first-tutorial", "other-01"]);
  } finally {
    p.done();
  }
});

test("a clean run started through an 8.3 short name above the repository's top (the temporary folder's) is its own clean run (Task 61 fix round 5)", needsGit, async (t) => {
  const p = repo();
  try {
    p.file(`${FRESH}/tutorial.sh`, "mkdir -p out\n");
    const short = shortPathOf(p.root);
    if (short === null) {
      t.skip("the temporary folder has no 8.3 short form here (another system, or short names are off on this volume)");
      return;
    }
    await cleanRunTyped(p, short, FRESH.split("/"));
  } finally {
    p.done();
  }
});

test("a clean run started with the drive letter in lower case is its own clean run (Task 61 fix round 5)", needsGit, async (t) => {
  const p = repo();
  try {
    p.file(`${FRESH}/tutorial.sh`, "mkdir -p out\n");
    if (!/^[A-Z]:/.test(p.root)) {
      t.skip("no drive letter here (another system)");
      return;
    }
    await cleanRunTyped(p, p.root[0].toLowerCase() + p.root.slice(1), FRESH.split("/"));
  } finally {
    p.done();
  }
});

// Task 61 fix round 5: the fresh folder is a4e-clean-runs/<work id>/<run id>, by the work folder's id and the run's
// id, never by the text of the folder the command runs in.
test("a run started inside its own fresh folder, below its top, is its own clean run; a run whose id is not the folder's is not a clean run, and keeps that folder's files like any other (Task 61 fix round 5)", needsGit, async () => {
  for (const [id, below] of [["other-01", ["sub"]], ["other-02", []]]) {
    const p = repo();
    try {
      p.file("notes.txt", "to do\n");
      p.file(`${FRESH}/tutorial.sh`, "mkdir -p out\n");
      p.file(`${FRESH}/sub/step.sh`, "echo 1\n");
      const { record } = await wrap(p, { id, role: "other", cwd: join(p.root, ...FRESH.split("/"), ...below), command: ["bash", "step.sh"],
        exec: fakeExec({ onRun: () => p.file([FRESH, ...below, "out", "step-1.txt"].join("/"), "1\n") }) });
      valid(record);
      assert.equal(record.observed.code.dirty, true);
      assert.equal(record.observed.code.unrebuildable, undefined);
      if (id === "other-01") {
        assert.deepEqual(record.observed.code.untracked.map((u) => u.path), [`${FRESH}/sub/step.sh`, `${FRESH}/tutorial.sh`], "the whole fresh folder");
        assert.equal(record.observed.code.untracked_elsewhere, 1, "notes.txt is outside the fresh folder");
      } else {
        assert.deepEqual(record.observed.code.untracked.map((u) => u.path), [`${FRESH}/sub/step.sh`, `${FRESH}/tutorial.sh`, "notes.txt"], "an ordinary run: every untracked file");
        assert.equal(record.observed.code.untracked_elsewhere, undefined);
      }
    } finally {
      p.done();
    }
  }
});

test("a fresh folder reached through a junction is not a clean run's own: the run is not a clean run (Task 61 fix round 5)", needsGit, async () => {
  const p = repo();
  try {
    p.file("notes.txt", "to do\n");
    p.file("elsewhere/other-01/tutorial.sh", "mkdir -p out\n");
    mkdirSync(join(p.root, "a4e-clean-runs", "first-tutorial"), { recursive: true });
    symlinkSync(join(p.root, "elsewhere", "other-01"), join(p.root, ...FRESH.split("/")), "junction");
    const { record } = await wrap(p, { id: "other-01", role: "other", cwd: join(p.root, ...FRESH.split("/")), command: ["bash", "tutorial.sh"],
      exec: fakeExec({ onRun: () => p.file("elsewhere/other-01/out/step-1.txt", "1\n") }) });
    valid(record);
    assert.equal(record.observed.code.dirty, true);
    assert.equal(record.observed.code.untracked_elsewhere, 1, "not a clean run: git also lists tutorial.sh through the junction, below a4e-clean-runs/, which the capture leaves out and counts (fix wave F1)");
    assert.ok(record.observed.code.untracked.some((u) => u.path === "notes.txt"), JSON.stringify(record.observed.code));
  } finally {
    p.done();
  }
});

// Stage 3 fix wave F1 (Task 61 re-review 4, cases H, K and J): the folder the command runs in is an outside junction
// whose stored target spells a folder below a4e-clean-runs/ another way, and the run's id is not that folder's. The
// target's spelling must never decide which files are code: the project holds only that folder's file, which the
// record must list, spelled as on disk. A false record said dirty: false with the file left out.
function outsideJunction(p, t, target) {
  const outside = mkdtempSync(join(tmpdir(), "a4e-outlink-"));
  const link = join(outside, "link");
  symlinkSync(target, link, "junction");
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  return link;
}

const runThrough = (p, cwd, fresh, id = "other-07") => wrap(p, { id, role: "other", cwd, workDir: p.workDir, command: ["bash", "tutorial.sh"],
  watch: [join(p.root, ...fresh.split("/"), "out")], exec: fakeExec({ onRun: () => p.file(`${fresh}/out/step-1.txt`, "1\n") }) });

test("H: a run through an outside junction whose target mis-cases the folders below a4e-clean-runs/, with another run's id, lists that folder's file as on disk (fix wave F1)", needsGit, async (t) => {
  const p = repo();
  try {
    p.file(`${FRESH}/tutorial.sh`, "mkdir -p out\n");
    if (!existsSync(join(p.root, "a4e-clean-runs", "First-Tutorial", "Other-01"))) {
      t.skip("this file system tells names apart by case, so a target typed in another case is another folder");
      return;
    }
    const link = outsideJunction(p, t, join(p.root, "a4e-clean-runs", "First-Tutorial", "Other-01"));
    const { record } = await runThrough(p, link, FRESH);
    valid(record);
    assert.equal(record.observed.code.dirty, true);
    assert.equal(record.observed.code.unrebuildable, undefined);
    assert.deepEqual(record.observed.code.untracked.map((u) => u.path), [`${FRESH}/tutorial.sh`], "the folder's file, spelled as on disk");
  } finally {
    p.done();
  }
});

test("K: a run through an outside junction whose target names a folder below a4e-clean-runs/ by its 8.3 short name, with another run's id, lists that folder's file with the long name (fix wave F1)", needsGit, async (t) => {
  const p = repo();
  try {
    const long = "a4e-clean-runs/first-tutorial/other-01-long-name";
    p.file(`${long}/tutorial.sh`, "mkdir -p out\n");
    const short = shortPathOf(join(p.root, ...long.split("/")));
    if (short === null) {
      t.skip("no 8.3 short name here (another system, or short names are off on this volume)");
      return;
    }
    const link = outsideJunction(p, t, join(p.root, "a4e-clean-runs", "first-tutorial", basename(short)));
    const { record } = await runThrough(p, link, long);
    valid(record);
    assert.equal(record.observed.code.dirty, true);
    assert.equal(record.observed.code.unrebuildable, undefined);
    assert.deepEqual(record.observed.code.untracked.map((u) => u.path), [`${long}/tutorial.sh`], "the folder's file, spelled with its long name");
  } finally {
    p.done();
  }
});

test("J: a run through an outside junction whose target mis-cases a4e-clean-runs itself, with another run's id, is placed by its spelling on disk and lists the folder's file (fix wave F1)", needsGit, async (t) => {
  const p = repo();
  try {
    p.file(`${FRESH}/tutorial.sh`, "mkdir -p out\n");
    if (!existsSync(join(p.root, "A4E-Clean-Runs", "first-tutorial", "other-01"))) {
      t.skip("this file system tells names apart by case, so a target typed in another case is another folder");
      return;
    }
    const link = outsideJunction(p, t, join(p.root, "A4E-Clean-Runs", "first-tutorial", "other-01"));
    const { record } = await runThrough(p, link, FRESH);
    valid(record);
    assert.equal(record.observed.code.dirty, true);
    assert.equal(record.observed.code.unrebuildable, undefined, "the folder is placed by the names on disk, so its files are known");
    assert.deepEqual(record.observed.code.untracked.map((u) => u.path), [`${FRESH}/tutorial.sh`]);
  } finally {
    p.done();
  }
});

test("a run inside a4e-clean-runs/ by identity though its path does not show it (a4e-clean-runs a junction to another folder of the repository) fails closed: dirty, not rebuildable, nothing saved (fix wave F1)", needsGit, async () => {
  const p = repo();
  try {
    p.file("elsewhere/first-tutorial/other-01/tutorial.sh", "mkdir -p out\n");
    symlinkSync(join(p.root, "elsewhere"), join(p.root, "a4e-clean-runs"), "junction");
    const { record } = await runThrough(p, join(p.root, "elsewhere", "first-tutorial", "other-01"), "elsewhere/first-tutorial/other-01", "other-01");
    valid(record);
    const code = record.observed.code;
    assert.equal(code.dirty, true);
    assert.match(code.unrebuildable, /the folder the command runs in is inside a4e-clean-runs\/, though its path does not show it, so which files are its code is not known, and no untracked file was saved/);
    assert.equal(code.untracked, undefined);
    assert.equal(code.patch, undefined);
  } finally {
    p.done();
  }
});

test("a run whose folder cannot be placed in the repository git names (GIT_DIR and GIT_WORK_TREE set to another repository) fails closed: dirty, not rebuildable, nothing saved (fix wave F1)", needsGit, async () => {
  const p = repo();
  const other = repo("other-work");
  try {
    other.file("notes.txt", "to do\n");
    // git is told another repository through the environment, as an author's shell may: its top is not above the
    // folder the command runs in.
    const exec = fakeExec({ onRun: () => p.file("out/s.txt", "1\n") });
    const through = async (cmd, args = [], options = {}) => exec(cmd, args, cmd === "git"
      ? { ...options, env: { ...(options.env ?? process.env), GIT_DIR: join(other.root, ".git"), GIT_WORK_TREE: other.root } } : options);
    const { record } = await wrap(p, { id: "treat-01", exec: through });
    valid(record);
    const code = record.observed.code;
    assert.equal(code.dirty, true);
    assert.match(code.unrebuildable, /the folder the command runs in could not be placed in the repository, so which files are its code is not known, and no untracked file was saved/);
    assert.equal(code.untracked, undefined);
  } finally {
    p.done();
    other.done();
  }
});

test("a run whose folder cannot be placed in the repository git names is never recorded clean, even when that repository is clean (Task 66 R8)", needsGit, async () => {
  const p = repo();
  const other = repo("other-work");
  try {
    // The run's own code is an untracked file of the project; the repository git is told of has no change and no
    // untracked file, so git alone would call the tree clean.
    p.file("helper.py", "VALUE = 1\n");
    const exec = fakeExec({ onRun: () => p.file("out/s.txt", "1\n") });
    const through = async (cmd, args = [], options = {}) => exec(cmd, args, cmd === "git"
      ? { ...options, env: { ...(options.env ?? process.env), GIT_DIR: join(other.root, ".git"), GIT_WORK_TREE: other.root } } : options);
    const { record } = await wrap(p, { id: "treat-01", exec: through });
    valid(record);
    const code = record.observed.code;
    assert.equal(code.dirty, true);
    assert.match(code.unrebuildable, /the folder the command runs in could not be placed in the repository, so which files are its code is not known, and no untracked file was saved/);
    assert.equal(code.untracked, undefined);
    assert.equal(code.patch, undefined);
  } finally {
    p.done();
    other.done();
  }
});

test("a pending run keeps a binary twin by its path and hash, and run finish copies it from evidence/code/; when that file changed meanwhile, finish refuses and keeps the pending run (Task 61 fix round 2)", needsGit, async () => {
  for (const changed of [false, true]) {
    const p = repo();
    try {
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);
      mkdirSync(join(p.workDir, "evidence", "code"), { recursive: true });
      writeFileSync(join(p.workDir, "evidence", "code", "logo.png"), png);
      p.file("logo.png", png);
      await bigRun(p);
      const pending = JSON.parse(readFileSync(pendingPath(p), "utf8"));
      assert.deepEqual(pending.code.copies.find((c) => c.path === "logo.png"), { path: "logo.png", twin: "logo.png", sha256: createHash("sha256").update(png).digest("hex") });
      if (changed) writeFileSync(join(p.workDir, "evidence", "code", "logo.png"), Buffer.from([1, 2, 3]));
      const done = await finishCli(p, summaryIn(p));
      if (changed) {
        assert.equal(done.code, 1, done.stderr);
        assert.match(done.stderr, /evidence\/code\/logo\.png, which the untracked logo\.png matched byte for byte, changed after the run's code was read/);
        assert.ok(existsSync(pendingPath(p)), "the pending run stays");
      } else {
        assert.equal(done.code, 0, done.stderr);
        assert.ok(readFileSync(join(untrackedDir(p, "treat-01"), "logo.png")).equals(png));
      }
    } finally {
      p.done();
    }
  }
});

test("a binary twin reached through a link is no twin: evidence/code/sub a junction to the project's own sub/ leaves the code not rebuildable, nothing copied (Task 61 fix round 4)", needsGit, async () => {
  const p = repo();
  try {
    const weights = Buffer.from([0, 1, 2, 3, 0xff, 0xfe]);
    p.file("sub/weights.bin", weights);
    const code = join(p.workDir, "evidence", "code");
    mkdirSync(code, { recursive: true });
    // The reviewer's reproduction: the file is its own "twin" through the junction.
    symlinkSync(join(p.root, "sub"), join(code, "sub"), "junction");
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    assert.match(record.observed.code.unrebuildable, /^1 untracked file is not text/);
    assert.equal(record.observed.code.untracked, undefined);
    assert.deepEqual(listing(untrackedDir(p, "treat-01")), [], "nothing is copied");
    // Control: the same bytes as a plain file of evidence/code/ are a twin.
    rmSync(join(code, "sub"), { recursive: true, force: true });
    mkdirSync(join(code, "sub"));
    writeFileSync(join(code, "sub", "weights.bin"), weights);
    const plain = (await wrap(p, { id: "treat-02" })).record;
    valid(plain);
    assert.equal(plain.observed.code.unrebuildable, undefined);
    assert.ok(readFileSync(join(untrackedDir(p, "treat-02"), "sub", "weights.bin")).equals(weights));
  } finally {
    p.done();
  }
});

test("run finish reads a pending binary twin only as a plain file: evidence/code/ made a junction meanwhile is refused, and the pending run stays (Task 61 fix round 4)", needsGit, async () => {
  const p = repo();
  const away = realpathSync(mkdtempSync(join(tmpdir(), "a4e-outside-")));
  try {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7]);
    const code = join(p.workDir, "evidence", "code");
    mkdirSync(code, { recursive: true });
    writeFileSync(join(code, "logo.png"), png);
    p.file("logo.png", png);
    await bigRun(p);
    // The same bytes, now reached through a junction.
    writeFileSync(join(away, "logo.png"), png);
    rmSync(code, { recursive: true, force: true });
    symlinkSync(away, code, "junction");
    const done = await finishCli(p, summaryIn(p));
    assert.equal(done.code, 1, done.stderr);
    assert.match(done.stderr, /evidence\/code\/logo\.png, which the untracked logo\.png matched byte for byte, changed after the run's code was read/);
    assert.ok(existsSync(pendingPath(p)), "the pending run stays");
    assert.deepEqual(readdirSync(away), ["logo.png"]);
  } finally {
    rmSync(join(p.workDir, "evidence", "code"), { recursive: true, force: true });
    rmSync(away, { recursive: true, force: true });
    p.done();
  }
});

test("a run started from a subfolder finds a binary twin by its path from the project, as work copy-code stores it (Task 61 fix round 4, Minor 1)", needsGit, async () => {
  const p = repo();
  try {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 3, 3]);
    p.file("app/assets/logo.png", png);
    const code = join(p.workDir, "evidence", "code", "app", "assets");
    mkdirSync(code, { recursive: true });
    writeFileSync(join(code, "logo.png"), png);
    const { record } = await wrap(p, { id: "treat-01", cwd: join(p.root, "app"),
      exec: fakeExec({ onRun: () => p.file("app/out/scores.json", '{"f1": 0.72}\n') }) });
    valid(record);
    assert.equal(record.observed.code.unrebuildable, undefined, "the twin is found from the subfolder");
    assert.deepEqual(record.observed.code.untracked.map((u) => u.path), ["app/assets/logo.png"]);
    assert.ok(readFileSync(join(untrackedDir(p, "treat-01"), "app", "assets", "logo.png")).equals(png));
  } finally {
    p.done();
  }
});

test("an untracked file that is not text, or a tracked binary change, gives unrebuildable", needsGit, async () => {
  const p = repo();
  try {
    p.file("weights.bin", Buffer.from([0, 1, 2, 3]));
    const binary = await wrap(p, { id: "treat-01" });
    valid(binary.record);
    assert.match(binary.record.observed.code.unrebuildable, /^1 untracked file is not text/);
    assert.ok(!binary.record.observed.code.unrebuildable.includes("weights"), "a file that is not text is counted, never named (D3)");
    rmSync(join(p.root, "weights.bin"));
    p.file("logo.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]));
    p.git("add", "logo.png");
    p.git("commit", "-q", "-m", "logo");
    p.file("logo.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 1]));
    const changed = await wrap(p, { id: "treat-02" });
    valid(changed.record);
    assert.match(changed.record.observed.code.unrebuildable, /binary/);
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-02.patch")), false);
  } finally {
    p.done();
  }
});

test("two runs capturing one untracked path with different bytes keep both copies, each under its run id", needsGit, async () => {
  const p = repo();
  try {
    p.file("helper.py", "v = 1\n");
    const first = await wrap(p, { id: "treat-01" });
    p.file("helper.py", "v = 2\n");
    const second = await wrap(p, { id: "treat-02" });
    assert.equal(readFileSync(join(untrackedDir(p, "treat-01"), "helper.py"), "utf8"), "v = 1\n");
    assert.equal(readFileSync(join(untrackedDir(p, "treat-02"), "helper.py"), "utf8"), "v = 2\n");
    assert.notEqual(first.record.observed.code.untracked[0].sha256, second.record.observed.code.untracked[0].sha256);
  } finally {
    p.done();
  }
});

// ---- the carried Stage 2 run-record items (ruling 1) -------------------------------------------------------------

test("observed.platform names the OS and its release, from Node's os module", needsGit, async () => {
  const p = repo();
  try {
    const { record } = await wrap(p, {});
    valid(record);
    assert.equal(record.observed.platform, `${type()} ${release()}`);
  } finally {
    p.done();
  }
});

test("--tool <name>=<version> is recorded under supplied.tools in order, never inferred; a malformed one exits 2", needsGit, async () => {
  const p = repo();
  const cwd = process.cwd();
  try {
    process.chdir(p.root);
    const exec = fakeExec({ onRun: () => p.file("out/s.json", "1\n") });
    const done = await cli(["run", "--work-dir", p.workDir, "--role", "other", "--tool", "claude-code=2.1.331", "--tool", "gh=2.96.0", "--watch", "out", "--", "python", "eval.py"], exec);
    assert.equal(done.code, 0, done.stderr);
    const record = checks.parseYaml(recordText(p, "other-01"));
    valid(record);
    assert.deepEqual(record.supplied.tools, [{ name: "claude-code", version: "2.1.331" }, { name: "gh", version: "2.96.0" }]);
    const none = await cli(["run", "--work-dir", p.workDir, "--role", "other", "--watch", "out", "--", "python", "eval.py"], exec);
    assert.equal(none.code, 0, none.stderr);
    assert.equal(checks.parseYaml(recordText(p, "other-02")).supplied.tools, undefined);
    for (const bad of ["gh", "=1.0", "gh="]) {
      const refused = await cli(["run", "--work-dir", p.workDir, "--role", "other", "--tool", bad, "--watch", "out", "--", "python", "eval.py"], exec);
      assert.equal(refused.code, 2, bad);
      assert.match(refused.stderr, /--tool/);
    }
    const twice = await cli(["run", "--work-dir", p.workDir, "--role", "other", "--tool", "gh=1", "--tool", "gh=2", "--watch", "out", "--", "python", "eval.py"], exec);
    assert.equal(twice.code, 2);
    const secret = await cli(["run", "--work-dir", p.workDir, "--role", "other", "--tool", `gh=${KEY}`, "--watch", "out", "--", "python", "eval.py"], exec);
    assert.equal(secret.code, 1);
    assert.ok(!secret.stderr.includes(KEY));
    assert.equal(exec.ran().length, 2);
  } finally {
    process.chdir(cwd);
    p.done();
  }
});

test("an environment with no lock file is recorded as such, with its setup command and path", needsGit, async () => {
  const p = repo();
  try {
    const { record, notes } = await wrap(p, { setupCommand: "claude plugin install a4e@a4e", environmentPath: "home" });
    valid(record);
    assert.deepEqual(record.observed.environment, { setup_command: "claude plugin install a4e@a4e", path: "home", lockfile: "none" });
    assert.ok(notes.some((n) => /lock file/.test(n) && /lockfile: none/.test(n)), notes.join("\n"));
  } finally {
    p.done();
  }
});

test("--lock <file> records that lock file's path and hash, not the first lock file by name", needsGit, async () => {
  const p = repo();
  try {
    p.file("requirements.txt", "pandas==2.2.2\n");
    p.file("envs/environment.yml", "name: t\n");
    p.git("add", "requirements.txt", "envs/environment.yml");
    p.git("commit", "-q", "-m", "locks");
    const { record } = await wrap(p, { setupCommand: "conda env create -f envs/environment.yml", environmentPath: "envs/t", lockFile: "envs/environment.yml" });
    valid(record);
    assert.deepEqual(record.observed.environment.lockfile, { path: "envs/environment.yml", sha256: checks.hashFile(join(p.root, "envs", "environment.yml")) });
    await assert.rejects(wrap(p, { lockFile: "envs/environment.yml" }), (err) => err instanceof RecordError && /--lock/.test(err.message));
    await assert.rejects(wrap(p, { setupCommand: "x", environmentPath: ".venv", lockFile: "missing.lock" }), (err) => err instanceof RecordError && /not a file/.test(err.message));
    const outside = realpathSync(mkdtempSync(join(tmpdir(), "a4e-lock-")));
    try {
      writeFileSync(join(outside, "uv.lock"), "version = 1\n");
      await assert.rejects(wrap(p, { setupCommand: "x", environmentPath: ".venv", lockFile: join(outside, "uv.lock") }), (err) => err instanceof RecordError && /outside the project/.test(err.message));
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  } finally {
    p.done();
  }
});

test("T8: a relative --env-path outside the project is recorded relative to the project, not to the folder the command ran in", needsGit, async () => {
  const p = repo();
  try {
    const sub = join(p.root, "sub");
    mkdirSync(sub);
    const { record } = await wrap(p, { cwd: sub, setupCommand: "conda create -p ../../envs/x", environmentPath: "../../envs/x",
      exec: fakeExec({ onRun: () => p.file("sub/out/s.json", "1\n") }) });
    assert.equal(record.observed.environment.path, "../envs/x");
  } finally {
    p.done();
  }
});

test("T6: an unreadable set-aside lock is put back as a placeholder lock, so the writers stay apart; only a gone one is not", () => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-lock-"));
  try {
    const lock = join(dir, WRITE_LOCK);
    writeFileSync(lock, "another waiter's live lock");
    const busy = Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
    assert.equal(removeStaleLock(lock, "stale", { read: () => { throw busy; } }), false);
    assert.ok(existsSync(lock), "a lock is put back");
    rmSync(lock, { force: true });
    for (const n of readdirSync(dir)) rmSync(join(dir, n), { force: true });

    writeFileSync(lock, "stale");
    const gone = Object.assign(new Error("ENOENT: no such file or directory"), { code: "ENOENT" });
    assert.equal(removeStaleLock(lock, "stale", { read: () => { throw gone; } }), false);
    assert.equal(existsSync(lock), false, "a set-aside lock swept meanwhile leaves nothing to put back");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- Task 60 fix round 1 ------------------------------------------------------------------------------------------

const bigRun = (p, id = "treat-01", extra = () => {}) => assert.rejects(wrap(p, { id, exec: fakeExec({ onRun: () => {
  p.file("out/big.bin", Buffer.alloc(6 * MB, 4));
  extra();
} }) }), TooLargeError);
const pendingPath = (p, id = "treat-01") => join(p.workDir, PENDING_DIR, `${id}.json`);
const summaryIn = (p) => {
  const summary = join(p.workDir, "big-summary.json");
  writeFileSync(summary, "{\"mean\": 4}\n");
  return summary;
};
const finishCli = (p, summary, id = "treat-01") => cli(["run", "finish", "--work-dir", p.workDir, id, "--summary", `${join(p.root, "out", "big.bin")}=${summary}`, "--method", "summarize"]);

test("a pending clean run keeps its count of untracked files elsewhere, run finish refuses a count that is not one and records a true one (Task 61 fix round 3)", needsGit, async () => {
  const p = repo();
  try {
    const fresh = "a4e-clean-runs/first-tutorial/other-01";
    p.file("notes.txt", "to do\n");
    p.file(`${fresh}/tutorial.sh`, "mkdir -p out\n");
    await assert.rejects(wrap(p, { id: "other-01", role: "other", cwd: join(p.root, ...fresh.split("/")), command: ["bash", "tutorial.sh"],
      exec: fakeExec({ onRun: () => p.file(`${fresh}/out/big.bin`, Buffer.alloc(6 * MB, 4)) }) }), TooLargeError);
    const kept = readFileSync(pendingPath(p, "other-01"), "utf8");
    assert.equal(JSON.parse(kept).code.untracked_elsewhere, 1);
    const finish = () => cli(["run", "finish", "--work-dir", p.workDir, "other-01", "--summary", `${join(p.root, ...fresh.split("/"), "out", "big.bin")}=${summaryIn(p)}`, "--method", "summarize"]);
    // A count that is not one is refused (exit 2), and the pending run stays.
    const edited = JSON.parse(kept);
    edited.code.untracked_elsewhere = -1;
    writeFileSync(pendingPath(p, "other-01"), JSON.stringify(edited));
    const refused = await finish();
    assert.equal(refused.code, 2, refused.stderr);
    assert.match(refused.stderr, /a hash, size or count is not one/);
    writeFileSync(pendingPath(p, "other-01"), kept);
    const done = await finish();
    assert.equal(done.code, 0, done.stderr);
    const record = checks.parseYaml(recordText(p, "other-01"));
    valid(record);
    assert.equal(record.observed.code.untracked_elsewhere, 1);
    assert.deepEqual(record.observed.code.untracked.map((u) => u.path), [`${fresh}/tutorial.sh`]);
  } finally {
    p.done();
  }
});

test("D2: code that cannot be rebuilt keeps no saved part, whichever part failed", needsGit, async () => {
  const p = repo();
  try {
    // A patch that fails the scan: the untracked file that could be copied is not.
    p.file("eval.py", `import helper\nKEY = "${KEY}"\n`);
    p.file("helper.py", "def f():\n    return 1\n");
    const first = await wrap(p, { id: "treat-01" });
    valid(first.record);
    assert.match(first.record.observed.code.unrebuildable, /safety scan/);
    assert.equal(first.record.observed.code.patch, undefined);
    assert.equal(first.record.observed.code.untracked, undefined);
    assert.deepEqual(listing(untrackedDir(p, "treat-01")), []);
    // An untracked file that fails: the patch that could be saved is not.
    p.file("eval.py", "import helper\nprint(2)\n");
    p.file("helper.py", `KEY = "${KEY}"\n`);
    const second = await wrap(p, { id: "treat-02" });
    valid(second.record);
    assert.match(second.record.observed.code.unrebuildable, /helper\.py was not saved/);
    assert.equal(second.record.observed.code.patch, undefined);
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-02.patch")), false);
  } finally {
    p.done();
  }
});

test("a patch over 5 MB gives unrebuildable and saves no patch", needsGit, async () => {
  const p = repo();
  try {
    p.file("data.txt", "a\n");
    p.git("add", "data.txt");
    p.git("commit", "-q", "-m", "data");
    p.file("data.txt", "abcdefghij\n".repeat(600_000));
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    assert.match(record.observed.code.unrebuildable, /over the 5 MB limit for a patch/);
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-01.patch")), false);
  } finally {
    p.done();
  }
});

test("a patch that is not UTF-8 gives unrebuildable and saves no patch", needsGit, async () => {
  const p = repo();
  try {
    p.file("notes.txt", "cafe\n");
    p.git("add", "notes.txt");
    p.git("commit", "-q", "-m", "notes");
    p.file("notes.txt", Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    assert.match(record.observed.code.unrebuildable, /not UTF-8 text/);
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-01.patch")), false);
  } finally {
    p.done();
  }
});

test("Important 4: a second clean run lists nothing from the first run's untracked copies, even when they were copied into its fresh folder", needsGit, async () => {
  const p = repo();
  try {
    const code = join(p.workDir, "evidence", "code");
    mkdirSync(code, { recursive: true });
    writeFileSync(join(code, "tutorial.sh"), "#!/usr/bin/env bash\nmkdir -p out\necho 1 > out/step-1.txt\n");
    const fresh = (run) => `a4e-clean-runs/first-tutorial/${run}`;
    const cleanRun = async (run) => {
      // The fresh folder as an older recipe made it: all of evidence/code/, untracked/ included.
      for (const rel of listing(code).filter((n) => statIsFile(join(code, ...n.split("/"))))) {
        p.file(`${fresh(run)}/evidence/code/${rel}`, readFileSync(join(code, ...rel.split("/"))));
      }
      p.file(`${fresh(run)}/tutorial.sh`, readFileSync(join(code, "tutorial.sh")));
      p.file(`${fresh(run)}/a4e-run.yaml`, "schema: a4e/run-input@1\nenvironment_clean: true\n");
      return wrap(p, { id: run, role: "other", cwd: join(p.root, ...fresh(run).split("/")), command: ["bash", "tutorial.sh"],
        exec: fakeExec({ onRun: () => p.file(`${fresh(run)}/out/step-1.txt`, "1\n") }) });
    };
    const first = await cleanRun("other-01");
    valid(first.record);
    assert.ok(existsSync(join(code, "untracked", "other-01")), "the first run copied its run input");
    const second = await cleanRun("other-02");
    valid(second.record);
    const paths = second.record.observed.code.untracked.map((u) => u.path);
    assert.deepEqual(paths, [`${fresh("other-02")}/a4e-run.yaml`, `${fresh("other-02")}/evidence/code/tutorial.sh`, `${fresh("other-02")}/tutorial.sh`]);
    assert.ok(paths.every((path) => !path.includes("/untracked/")));
  } finally {
    p.done();
  }
});

test("fix round 2: an evidence/code/untracked/ folder outside the work folder and outside a clean run's fresh folder is ordinary code: captured, and dirty", needsGit, async () => {
  const p = repo();
  try {
    p.file("evidence/code/untracked/old/helper.py", "def f():\n    return 1\n");
    p.file("vendor/evidence/code/untracked/x/util.py", "def g():\n    return 2\n");
    const { record } = await wrap(p, { id: "treat-01" });
    valid(record);
    const code = record.observed.code;
    assert.equal(code.dirty, true);
    assert.equal(code.unrebuildable, undefined);
    assert.deepEqual(code.untracked.map((u) => u.path), ["evidence/code/untracked/old/helper.py", "vendor/evidence/code/untracked/x/util.py"]);
    assert.ok(statIsFile(join(untrackedDir(p, "treat-01"), "evidence", "code", "untracked", "old", "helper.py")));
    assert.ok(statIsFile(join(untrackedDir(p, "treat-01"), "vendor", "evidence", "code", "untracked", "x", "util.py")));
  } finally {
    p.done();
  }
});

test("Important 1: run finish refuses a pending file whose paths leave the project, and writes nothing outside the work folder", needsGit, async () => {
  const p = repo();
  try {
    p.file("helper.py", "def f():\n    return 1\n");
    await bigRun(p);
    const pending = pendingPath(p);
    const original = readFileSync(pending, "utf8");
    const summary = summaryIn(p);
    const edits = {
      "a copied untracked file": (json) => { json.code.copies[0].path = "../../escape.py"; },
      "an output": (json) => { json.large[0].path = "../escape.bin"; },
    };
    for (const [what, edit] of Object.entries(edits)) {
      const json = JSON.parse(original);
      edit(json);
      writeFileSync(pending, JSON.stringify(json));
      const done = await finishCli(p, summary);
      assert.equal(done.code, 2, what);
      assert.match(done.stderr, /not a plain path inside the project/, what);
    }
    for (const dir of [p.root, join(p.workDir, "evidence"), join(p.workDir, "evidence", "code")]) {
      assert.equal(existsSync(join(dir, "escape.py")), false);
    }
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-01.yaml")), false);

    // A pending file an older version wrote, which listed files by same_as (removed in Task 61 fix round 1), is not
    // finished: the run is made again.
    const older = JSON.parse(original);
    older.code.listed = [{ path: "escape.py", sha256: "0".repeat(64), same_as: "code/escape.py" }];
    writeFileSync(pending, JSON.stringify(older));
    const old = await finishCli(p, summary);
    assert.equal(old.code, 2);
    assert.match(old.stderr, /lists untracked files by same_as, which this version no longer records/);

    const moved = JSON.parse(original);
    moved.root = "../..";
    writeFileSync(pending, JSON.stringify(moved));
    const elsewhere = await finishCli(p, summary);
    assert.equal(elsewhere.code, 2);
    assert.match(elsewhere.stderr, /names a project folder other than the one this run would have/);
    assert.ok(existsSync(pending), "the pending run is kept");
  } finally {
    p.done();
  }
});

test("Minor 3: the pending file's whole text is scanned before it is written: a large output whose name the scan flags leaves nothing", needsGit, async () => {
  const p = repo();
  try {
    await assert.rejects(wrap(p, { id: "treat-01", exec: fakeExec({ onRun: () => p.file(`out/${FAKE_KEY_ID}.bin`, Buffer.alloc(6 * MB, 1)) }) }),
      (err) => err instanceof SafetyError && !err.message.includes(FAKE_KEY_ID));
    assert.equal(existsSync(pendingPath(p)), false);
  } finally {
    p.done();
  }
});

test("Minor 5: run finish when the large output is gone refuses as gone and keeps the pending run (the original need not exist to be named)", needsGit, async () => {
  const p = repo();
  try {
    await bigRun(p);
    rmSync(join(p.root, "out", "big.bin"));
    const done = await finishCli(p, summaryIn(p));
    assert.equal(done.code, 1);
    assert.match(done.stderr, /out\/big\.bin is gone since the run/);
    assert.match(done.stderr, /the pending run is kept/);
    assert.ok(existsSync(pendingPath(p)));
  } finally {
    p.done();
  }
});

test("C1: run discard removes only the pending file, frees the id, and refuses an id with no pending run", needsGit, async () => {
  const p = repo();
  try {
    await bigRun(p);
    assert.ok(existsSync(pendingPath(p)));
    const done = await cli(["run", "discard", "--work-dir", p.workDir, "treat-01"]);
    assert.equal(done.code, 0, done.stderr);
    assert.match(done.stdout, /^discarded pending run treat-01 /);
    assert.equal(existsSync(pendingPath(p)), false);
    assert.ok(existsSync(join(p.root, "out", "big.bin")), "the outputs stay where the command wrote them");
    assert.deepEqual(readdirSync(join(p.workDir, PENDING_DIR)), []);
    const again = await cli(["run", "discard", "--work-dir", p.workDir, "treat-01"]);
    assert.equal(again.code, 2);
    assert.match(again.stderr, /no pending run treat-01/);
    const usage = await cli(["run", "discard", "--work-dir", p.workDir]);
    assert.equal(usage.code, 2);
    // The id is free again.
    const { record } = await wrap(p, { id: "treat-01" });
    assert.equal(record.id, "treat-01");
  } finally {
    p.done();
  }
});

test("fix round 2: run discard refuses a flagged id and a busy write lock with exit 1, as finish does, and keeps the pending run", needsGit, async () => {
  const p = repo();
  try {
    await bigRun(p);
    const flagged = await cli(["run", "discard", "--work-dir", p.workDir, FAKE_KEY]);
    assert.equal(flagged.code, 1, flagged.stderr);
    assert.match(flagged.stderr, /the run id: secret/);
    assert.ok(!flagged.stderr.includes(FAKE_KEY) && !flagged.stdout.includes(FAKE_KEY));
    // A flagged id is refused before the work folder is looked at, as in finish.
    const nowhere = await cli(["run", "discard", "--work-dir", join(p.root, "missing"), FAKE_KEY]);
    assert.equal(nowhere.code, 1, nowhere.stderr);
    const lock = join(p.workDir, WRITE_LOCK);
    writeFileSync(lock, "held");
    const frozen = Date.now();
    let calls = 0;
    const clock = () => frozen + (calls++ === 0 ? 0 : 1_000); // the lock is one second old; the wait of 500 ms is over
    const busy = await cli(["run", "discard", "--work-dir", p.workDir, "treat-01"], fakeExec(), { waitMs: 500, now: clock });
    assert.equal(busy.code, 1, busy.stderr);
    assert.match(busy.stderr, /^a4e: another a4e command has held this work folder's write lock/);
    assert.equal(readFileSync(lock, "utf8"), "held", "the lock is left alone");
    assert.ok(existsSync(pendingPath(p)), "the pending run is kept");
    rmSync(lock);
    const done = await cli(["run", "discard", "--work-dir", p.workDir, "treat-01"]);
    assert.equal(done.code, 0, done.stderr);
  } finally {
    p.done();
  }
});

test("Minor 7: a run input that names tools together with --tool exits 2 rather than one list replacing the other", needsGit, async () => {
  const p = repo();
  const cwd = process.cwd();
  try {
    p.file("a4e-run.yaml", "schema: a4e/run-input@1\ntools:\n  - name: gh\n    version: 2.96.0\n");
    process.chdir(p.root);
    const done = await cli(["run", "--work-dir", p.workDir, "--role", "other", "--tool", "gh=2.97.0", "--watch", "out", "--", "python", "eval.py"],
      fakeExec({ onRun: () => p.file("out/s.json", "1\n") }));
    assert.equal(done.code, 2);
    assert.match(done.stderr, /tools/);
    assert.deepEqual(readWork(p.workDir).runs, []);
  } finally {
    process.chdir(cwd);
    p.done();
  }
});

test("fix round 2: environmentPathOf refuses an environment on another drive than the project, on every machine (path.win32)", () => {
  const onDrive = (cwd, envPath) => environmentPathOf("C:\\work", cwd, envPath, win32);
  assert.throws(() => onDrive("D:\\env", ".venv"), (err) => err instanceof RecordError && /another drive than the project/.test(err.message));
  assert.throws(() => onDrive("C:\\work", "D:\\env\\.venv"), (err) => err instanceof RecordError && /outside the project/.test(err.message));
  assert.throws(() => onDrive("C:\\work", "C:\\other\\.venv"), (err) => err instanceof RecordError && /outside the project/.test(err.message));
  assert.deepEqual(onDrive("C:\\work", ".venv"), { abs: "C:\\work\\.venv", path: ".venv" });
  assert.deepEqual(onDrive("C:\\work\\sub", "..\\.venv"), { abs: "C:\\work\\.venv", path: ".venv" });
  assert.deepEqual(onDrive("C:\\work", "."), { abs: "C:\\work", path: "." });
  // A relative path outside the project, on its drive, is named from the project (Stage 2 review T8).
  assert.deepEqual(onDrive("C:\\work", "..\\envs\\a"), { abs: "C:\\envs\\a", path: "../envs/a" });
});

test("fix round 2: withTools refuses a run input that already names tools, whatever the schema allows (Minor 7's guard)", () => {
  const given = [{ name: "gh", version: "2.97.0" }];
  assert.throws(() => withTools({ tools: [{ name: "gh", version: "2.96.0" }] }, given, "a4e-run.yaml"),
    (err) => err instanceof RecordError && err.refusal !== true && /the run input a4e-run\.yaml already names tools, and --tool names them too/.test(err.message));
  assert.deepEqual(withTools({ seed: 1 }, given, "a4e-run.yaml"), { seed: 1, tools: given });
  assert.deepEqual(withTools({ tools: [{ name: "gh", version: "2.96.0" }] }, undefined, "a4e-run.yaml"), { tools: [{ name: "gh", version: "2.96.0" }] });
});

// Minor 2 needs a project and a folder to run from on two drives: a Windows machine whose temporary folder and this
// plugin sit on different drives.
const otherDrive = process.platform === "win32" && parse(tmpdir()).root.toLowerCase() !== parse(PLUGIN).root.toLowerCase();
test("Minor 2: an environment path that is on another drive than the project is refused, never recorded as an absolute path", { skip: !otherDrive && "needs Windows with the temporary folder and the plugin on different drives" }, async () => {
  const p = repo();
  try {
    await assert.rejects(wrap(p, { cwd: PLUGIN, setupCommand: "uv sync --frozen", environmentPath: ".venv", watch: [join(p.root, "out")] }),
      (err) => err instanceof RecordError && /another drive/.test(err.message));
    assert.deepEqual(readWork(p.workDir).runs, []);
  } finally {
    p.done();
  }
});

// ---------------------------------------------------------------- Task 61 fix round 2: nothing is written through a link

// Makes `rel` (under the work folder) a junction to a new folder outside the project, holding `keep.txt`. Junctions
// need no privilege on Windows; elsewhere the type is ignored and a folder link is made.
function linkOut(p, rel) {
  const away = realpathSync(mkdtempSync(join(tmpdir(), "a4e-outside-")));
  writeFileSync(join(away, "keep.txt"), "outside\n");
  const link = join(p.workDir, ...rel.split("/"));
  rmSync(link, { recursive: true, force: true });
  mkdirSync(join(link, ".."), { recursive: true });
  symlinkSync(away, link, "junction");
  return { away, done: () => rmSync(away, { recursive: true, force: true }) };
}

test("a run whose results, runs, untracked-copies or pending folder is a link writes nothing through it: exit 1, the path named from the work folder, the outside folder unchanged", needsGit, async () => {
  for (const [rel, big] of [["evidence/results", false], ["evidence/runs", false], ["evidence/code/untracked", false], ["evidence/code", false], [PENDING_DIR, true]]) {
    const p = repo();
    const out = linkOut(p, rel);
    try {
      p.file("helper.py", "def f():\n    return 1\n");
      const exec = fakeExec({ onRun: () => p.file(big ? "out/big.bin" : "out/scores.json", big ? Buffer.alloc(6 * MB, 4) : '{"f1": 0.72}\n') });
      const cwd = process.cwd();
      process.chdir(p.root);
      let r;
      try {
        r = await cli(["run", "--work-dir", p.workDir, "--role", "treatment", "--id", "treat-01", "--watch", "out", "--", "python", "eval.py"], exec);
      } finally {
        process.chdir(cwd);
      }
      assert.equal(r.code, 1, `${rel}: ${r.stderr}`);
      assert.ok(r.stderr.includes(`a4e: ${rel} is a link (or a junction), so nothing is written through it`), `${rel}: ${r.stderr}`);
      assert.ok(!r.stderr.includes(out.away) && !r.stderr.includes(basename(out.away)), `${rel}: the link's target is never named`);
      assert.deepEqual(readdirSync(out.away), ["keep.txt"], `${rel}: nothing was written outside`);
      assert.ok(!existsSync(join(p.workDir, "evidence", "runs", "treat-01.yaml")) || rel === "evidence/runs", `${rel}: no record`);
    } finally {
      out.done();
      p.done();
    }
  }
});

// The destination itself a junction, on every machine (lstat reports it as a link). A link that resolves makes the id
// taken before the run (idTaken, usedRunIds), so the junction here points to a folder not there yet: existsSync, which
// follows links, misses it, and only the link guard keeps the run from making that folder through it.
test("a run whose untracked-copies folder or patch file is a junction to a folder not there yet writes nothing through it: exit 1, the path named from the work folder, the target never made", needsGit, async () => {
  for (const rel of ["evidence/code/untracked/treat-01", "evidence/runs/treat-01.patch"]) {
    const p = repo();
    const out = linkOut(p, rel);
    const gone = join(out.away, "gone");
    rmSync(join(p.workDir, ...rel.split("/")), { recursive: true, force: true });
    symlinkSync(gone, join(p.workDir, ...rel.split("/")), "junction");
    try {
      p.file("helper.py", "def f():\n    return 1\n");
      p.file("eval.py", "import helper\nprint(2)\n");
      const exec = fakeExec({ onRun: () => p.file("out/scores.json", '{"f1": 0.72}\n') });
      const cwd = process.cwd();
      process.chdir(p.root);
      let r;
      try {
        r = await cli(["run", "--work-dir", p.workDir, "--role", "treatment", "--id", "treat-01", "--watch", "out", "--", "python", "eval.py"], exec);
      } finally {
        process.chdir(cwd);
      }
      assert.equal(r.code, 1, `${rel}: ${r.stderr}`);
      assert.ok(r.stderr.includes(`a4e: ${rel} is a link (or a junction), so nothing is written through it`), `${rel}: ${r.stderr}`);
      assert.ok(!r.stderr.includes(out.away) && !r.stderr.includes(basename(out.away)), `${rel}: the link's target is never named`);
      assert.deepEqual(readdirSync(out.away), ["keep.txt"], `${rel}: nothing was written outside`);
      assert.ok(!existsSync(gone), `${rel}: the place the junction points to was never made`);
    } finally {
      out.done();
      p.done();
    }
  }
});

// Fix round 4: the sweep of an interrupted record's leftovers never deletes through a link. Each folder holds, outside
// the work folder, an entry named as this run's leftover would be; the run is refused before the sweep, and the
// entry survives.
test("a run never sweeps leftovers through a linked results, untracked-copies, runs or pending folder: exit 1, and the outside entry survives (Task 61 fix round 4)", needsGit, async () => {
  const leftovers = [
    ["evidence/results", ".treat-01.partial-aaaaaaaaaaaa", true, false],
    ["evidence/code/untracked", ".treat-01.partial-bbbbbbbbbbbb", true, false],
    ["evidence/runs", "treat-01.yaml.cccccccccccc.partial", false, false],
    [PENDING_DIR, "treat-01.json.dddddddddddd.partial", false, true]
  ];
  for (const [rel, name, folder, big] of leftovers) {
    const p = repo();
    const out = linkOut(p, rel);
    try {
      if (folder) {
        mkdirSync(join(out.away, name));
        writeFileSync(join(out.away, name, "kept.txt"), "outside\n");
      } else {
        writeFileSync(join(out.away, name), "outside\n");
      }
      const exec = fakeExec({ onRun: () => p.file(big ? "out/big.bin" : "out/scores.json", big ? Buffer.alloc(6 * MB, 4) : '{"f1": 0.72}\n') });
      const cwd = process.cwd();
      process.chdir(p.root);
      let r;
      try {
        r = await cli(["run", "--work-dir", p.workDir, "--role", "treatment", "--id", "treat-01", "--watch", "out", "--", "python", "eval.py"], exec);
      } finally {
        process.chdir(cwd);
      }
      assert.equal(r.code, 1, `${rel}: ${r.stderr}`);
      assert.ok(r.stderr.includes(`a4e: ${rel} is a link (or a junction), so nothing is written through it`), `${rel}: ${r.stderr}`);
      assert.ok(existsSync(join(out.away, name)), `${rel}: the outside entry named as a leftover survives`);
      assert.equal(readFileSync(folder ? join(out.away, name, "kept.txt") : join(out.away, name), "utf8"), "outside\n");
    } finally {
      out.done();
      p.done();
    }
  }
});

test("removeLeftovers alone skips a folder reached through a link, and still sweeps the work folder's own (Task 61 fix round 4)", needsGit, async () => {
  const p = repo();
  const out = linkOut(p, "evidence/results");
  try {
    mkdirSync(join(out.away, ".base-01.partial-aaaaaaaaaaaa"));
    mkdirSync(join(p.workDir, "evidence", "runs"), { recursive: true });
    writeFileSync(join(p.workDir, "evidence", "runs", "base-01.yaml.cccccccccccc.partial"), "x\n");
    removeLeftovers(join(p.workDir, "evidence"), "base-01", Date.now());
    assert.ok(existsSync(join(out.away, ".base-01.partial-aaaaaaaaaaaa")), "the linked folder is not swept");
    assert.ok(!existsSync(join(p.workDir, "evidence", "runs", "base-01.yaml.cccccccccccc.partial")), "the work folder's own leftover is");
  } finally {
    out.done();
    p.done();
  }
});

test("run discard removes nothing through a linked pending folder: exit 1, and the outside file survives (Task 61 fix round 4)", needsGit, async () => {
  const p = repo();
  const out = linkOut(p, PENDING_DIR);
  try {
    writeFileSync(join(out.away, "treat-01.json"), "{}\n");
    const r = await cli(["run", "discard", "--work-dir", p.workDir, "treat-01"]);
    assert.equal(r.code, 1, r.stderr);
    assert.ok(r.stderr.includes(`a4e: ${PENDING_DIR} is a link (or a junction), so nothing is written through it`), r.stderr);
    assert.ok(existsSync(join(out.away, "treat-01.json")), "the outside file survives");
  } finally {
    out.done();
    p.done();
  }
});

test("run discard through a linked pending folder that holds no such run is refused the same way, exit 1, not answered as no pending run (Task 61 fix round 5)", needsGit, async () => {
  const p = repo();
  const out = linkOut(p, PENDING_DIR);
  try {
    const r = await cli(["run", "discard", "--work-dir", p.workDir, "treat-01"]);
    assert.equal(r.code, 1, r.stderr);
    assert.ok(r.stderr.includes(`a4e: ${PENDING_DIR} is a link (or a junction), so nothing is written through it`), r.stderr);
    assert.deepEqual(readdirSync(out.away), ["keep.txt"]);
  } finally {
    out.done();
    p.done();
  }
});

test("run finish writes nothing through a linked results folder: exit 1, and the pending run stays", needsGit, async () => {
  const p = repo();
  try {
    await bigRun(p);
    const out = linkOut(p, "evidence/results");
    try {
      const r = await finishCli(p, summaryIn(p));
      assert.equal(r.code, 1, r.stderr);
      assert.ok(r.stderr.includes("a4e: evidence/results is a link (or a junction), so nothing is written through it"), r.stderr);
      assert.deepEqual(readdirSync(out.away), ["keep.txt"]);
      assert.ok(existsSync(pendingPath(p)), "the pending run stays");
    } finally {
      out.done();
    }
  } finally {
    p.done();
  }
});

// Fix round 4 (Minor 2): placeFile's own check of the file it writes. Through the CLI any entry at a run file's
// path, a dangling link included, already makes the id taken, so the link is made where a racing process would: after
// the id is claimed, from makePending and makeRecord, just before the file is placed. A junction to a place not there
// yet runs on every machine; a file link to a missing file where the system allows one.
test("a link made where a pending file or a record goes, after the id is claimed, is refused by placeFile: a refusal naming the path, and the place it points to never made", needsGit, async (t) => {
  for (const kind of ["junction", "file"]) {
    for (const what of ["pending", "record"]) {
      const p = repo();
      const away = realpathSync(mkdtempSync(join(tmpdir(), "a4e-outside-")));
      try {
        const rel = what === "pending" ? `${PENDING_DIR}/treat-01.json` : "evidence/runs/treat-01.yaml";
        const target = join(away, kind === "file" ? "missing.json" : "missing");
        const plant = () => {
          mkdirSync(join(p.workDir, ...rel.split("/").slice(0, -1)), { recursive: true });
          symlinkSync(target, join(p.workDir, ...rel.split("/")), kind);
        };
        if (kind === "file") {
          try {
            symlinkSync(join(away, "probe"), join(away, "probe-link"), "file");
          } catch (err) {
            if (err.code === "EPERM") {
              t.diagnostic("creating a file symbolic link needs extra rights on this machine (EPERM); the junction cases ran, and CI on Linux runs the file-link cases");
              return;
            }
            throw err;
          }
        }
        // A valid record to place: an earlier run's, under this id.
        const valid01 = (await wrap(p, { id: "base-01", role: "baseline" })).record;
        const write = () => (what === "pending"
          ? writePending({ workDir: p.workDir, id: "treat-01", checks, safety, makePending: (id) => { plant(); return { id }; } })
          : writeRun({ workDir: p.workDir, id: "treat-01", files: [], checks, safety, makeRecord: (copies, id) => { plant(); return { ...valid01, id }; } }));
        assert.throws(write, (err) => err instanceof RecordError && err.refusal === true
          && err.message === `${rel} is a link (or a junction), so nothing is written through it; remove the link, then try again`, `${kind} ${what}`);
        assert.ok(!existsSync(target), `${kind} ${what}: the place the link points to was never made`);
      } finally {
        rmSync(away, { recursive: true, force: true });
        p.done();
      }
    }
  }
});
