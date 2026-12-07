// The live run wrapper: runs a command, observes what it can (command, code version, runtime, environment, times,
// exit code, the files it wrote under the watched paths) and writes a live run record (spec 5.4, B04, M41, M42, N12,
// N13, N36, N51, N52, N55). Every test but the last builds its project in a temp folder and runs a fake command
// (`exec`); the last runs the real a4e command on a real node script.
import { FAKE_KEY } from "./fake-secrets.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, parse } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as checks from "../checks/a4e-checks.mjs";
import { defaultExec, loadPluginStandard } from "../lib/config.mjs";
import { initWork, readWork } from "../lib/work.mjs";
import {
  RecordError, RunExistsError, SafetyError, TooLargeError, WRITE_LOCK, WRITE_LOCK_STALE_MS, WRITE_LOCK_WAIT_MS, removeStaleLock
} from "../lib/record.mjs";
import {
  LOCK_FILES, PENDING_DIR, caseCollision, holdsHome, quoteCommand, repositoryName, runAndRecord, runExec, withoutHome
} from "../lib/run.mjs";
import { HELP, run } from "../bin/a4e.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const BIN = join(PLUGIN, "bin", "a4e.mjs");
const standard = await loadPluginStandard(PLUGIN);
const safety = standard.safety;
const KEY = FAKE_KEY;
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const hasGit = spawnSync("git", ["--version"]).status === 0;

// A project folder with a work folder in it, and helpers to write files in the project.
function project(id = "first-tutorial") {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "a4e-run-")));
  const workDir = initWork({ projectDir: root, id, type: "note", standard });
  const file = (rel, text) => {
    const abs = join(root, ...rel.split("/"));
    mkdirSync(join(abs, ".."), { recursive: true });
    writeFileSync(abs, text);
    return abs;
  };
  return { root, workDir, file };
}

// The git a fake exec answers with: null is no repository at all; otherwise { top, head, origin, diff, untracked }
// (`git diff HEAD`, whose --name-only answer is read from it, and the untracked files, "/"-separated from the top).
const REPO = (root, extra = {}) => ({ top: root, head: HEAD, origin: "https://example.org/team/proj.git", diff: "", untracked: [], ...extra });

// The git sub-command and its arguments, after guardedGit's -C, -c and --no-optional-locks.
function gitCommand(args) {
  let i = 0;
  while (i < args.length) {
    if (args[i] === "-C" || args[i] === "-c") i += 2;
    else if (args[i] === "--no-optional-locks") i += 1;
    else break;
  }
  return args.slice(i);
}

const failed = (message, code) => Object.assign(new Error(message), { code, stderr: message });

// `state.ignored` lists what git ignores ("cache/" for a folder), for ls-files and check-ignore.
function fakeGit(state, args, options = {}) {
  if (state === null) throw failed("fatal: not a git repository (or any of the parent directories): .git", 128);
  const [sub, ...rest] = gitCommand(args);
  const out = (text) => ({ stdout: `${text}\n`, stderr: "" });
  const ignored = state.ignored ?? [];
  if (sub === "ls-files") return { stdout: (rest.includes("--ignored") ? ignored : state.untracked ?? []).map((p) => `${p}\0`).join(""), stderr: "" };
  // --name-only: the files the diff names, from its "diff --git a/<path> b/<path>" lines.
  if (sub === "diff" && rest.includes("--name-only")) {
    return { stdout: [...String(state.diff ?? "").matchAll(/^diff --git a\/(\S+) b\//gm)].map((m) => `${m[1]}\0`).join(""), stderr: "" };
  }
  if (sub === "diff") return { stdout: Buffer.from(state.diff ?? ""), stderr: "" };
  if (sub === "check-ignore") {
    const hits = String(options.input ?? "").split("\0").filter(Boolean)
      .filter((p) => ignored.some((i) => (i.endsWith("/") ? p.startsWith(i) : p === i)));
    if (hits.length === 0) throw failed("", 1);
    return { stdout: hits.map((p) => `${p}\0`).join(""), stderr: "" };
  }
  if (sub === "rev-parse" && rest.includes("--show-toplevel")) return out(state.top);
  if (sub === "rev-parse") {
    if (!state.head) throw failed("", 1);
    return out(state.head);
  }
  if (sub === "remote") {
    if (!state.origin) throw failed("error: No such remote 'origin'", 2);
    return out(state.origin);
  }
  if (sub === "config") throw failed("", 1); // no filter driver is configured
  throw failed(`unexpected git ${sub}`, 129);
}

// A fake exec. The command (spawned with stdio "inherit") calls `onRun` and exits with `code`; git is answered by
// fakeGit, or by the real git when `git` is "real"; `<program> --version` prints `versions[program]`.
function fakeExec({ code = 0, onRun = () => {}, git = null, versions = { python: "Python 3.12.4", node: "v22.11.0" } } = {}) {
  const calls = [];
  const exec = async (cmd, args = [], options = {}) => {
    calls.push({ cmd, args, options });
    if (options.stdio === "inherit") {
      await onRun();
      return { code };
    }
    if (cmd === "git") return git === "real" ? defaultExec(cmd, args, options) : fakeGit(git, args, options);
    if (args.length === 1 && args[0] === "--version" && Object.hasOwn(versions, cmd)) return { stdout: `${versions[cmd]}\n`, stderr: "" };
    throw failed(`${cmd} is not installed`, "ENOENT");
  };
  exec.calls = calls;
  exec.ran = () => calls.filter((c) => c.options.stdio === "inherit");
  return exec;
}

let tick = 0;
// A clock that moves one second on every call, so started and ended differ.
const clock = () => new Date(Date.UTC(2026, 11, 6, 9, 0, tick++));

const wrap = (p, options = {}) => runAndRecord({
  command: ["python", "eval.py", "--config", "configs/a.yaml"], cwd: p.root, workDir: p.workDir, role: "treatment", watch: ["out"],
  checks, safety, now: clock, ...options
});
const listing = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);
const yamlOf = (workDir, id) => checks.parseYaml(readFileSync(join(workDir, "evidence", "runs", `${id}.yaml`), "utf8"));

test("the record validates against the schema, holds what was observed, and its output is the copy U4 and U12 read", async () => {
  const p = project();
  try {
    p.file("a4e-run.yaml", "schema: a4e/run-input@1\nenvironment_clean: true\nmodels: [claude-opus-5-5]\n");
    const exec = fakeExec({ git: REPO(p.root), onRun: () => p.file("out/scores.json", '{"f1": 0.72}\n') });
    const { record, unexpected } = await wrap(p, { id: "treat-01", exec });
    assert.equal(checks.getValidator("run-record")(record), true, JSON.stringify(checks.getValidator("run-record").errors));
    assert.equal(record.id, "treat-01");
    assert.equal(record.recorded, "live");
    assert.equal(record.role, "treatment");
    assert.equal(record.observed.command, "python eval.py --config configs/a.yaml");
    assert.deepEqual(record.observed.code, { repository: "https://example.org/team/proj.git", commit: HEAD, dirty: false });
    assert.equal(record.observed.exit_code, 0);
    assert.ok(Date.parse(record.observed.ended) > Date.parse(record.observed.started));
    const copy = join(p.workDir, "evidence", "results", "treat-01", "out", "scores.json");
    assert.equal(readFileSync(copy, "utf8"), '{"f1": 0.72}\n');
    assert.deepEqual(record.observed.outputs, [{ path: "results/treat-01/out/scores.json", sha256: checks.hashFile(copy) }]);
    // U4 and U12 resolve an output's path against evidence/ and compare the hash there.
    assert.equal(checks.hashFile(join(p.workDir, "evidence", ...record.observed.outputs[0].path.split("/"))), record.observed.outputs[0].sha256);
    assert.deepEqual(record.supplied, { environment_clean: true, models: ["claude-opus-5-5"] });
    assert.deepEqual(unexpected, []);
    assert.deepEqual(yamlOf(p.workDir, "treat-01"), record);
    assert.deepEqual(listing(join(p.workDir, "evidence", "results")), ["treat-01"], "no staging folder is left");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("the run id is added to a4e.yaml, and an id defaults to <role>-<NN> with the next free number", async () => {
  const p = project();
  try {
    let n = 0;
    const exec = fakeExec({ onRun: () => p.file(`out/s${n++}.json`, "{}\n") });
    assert.equal((await wrap(p, { exec, role: "baseline" })).record.id, "baseline-01");
    assert.equal((await wrap(p, { exec, role: "baseline" })).record.id, "baseline-02");
    assert.equal((await wrap(p, { exec, role: "treatment", id: "treatment-07" })).record.id, "treatment-07");
    assert.equal((await wrap(p, { exec, role: "treatment" })).record.id, "treatment-08");
    assert.deepEqual(readWork(p.workDir).runs, ["baseline-01", "baseline-02", "treatment-07", "treatment-08"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a failing command still yields a record with its exit code and empty outputs", async () => {
  const p = project();
  try {
    const exec = fakeExec({ code: 3 });
    const { record } = await wrap(p, { id: "treat-01", exec });
    assert.equal(record.observed.exit_code, 3);
    assert.deepEqual(record.observed.outputs, []);
    assert.equal(checks.getValidator("run-record")(record), true);
    assert.ok(existsSync(join(p.workDir, "evidence", "runs", "treat-01.yaml")));
    assert.deepEqual(readWork(p.workDir).runs, ["treat-01"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a failing command's outputs are recorded too; a successful command that wrote nothing is refused and writes nothing", async () => {
  const p = project();
  try {
    const partial = await wrap(p, { id: "treat-01", exec: fakeExec({ code: 1, onRun: () => p.file("out/partial.json", "{}\n") }) });
    assert.deepEqual(partial.record.observed.outputs.map((o) => o.path), ["results/treat-01/out/partial.json"]);
    await assert.rejects(wrap(p, { id: "treat-02", exec: fakeExec() }), (err) => err instanceof RecordError && err.refusal === true
      && /exited with code 0/.test(err.message) && /out/.test(err.message));
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-02.yaml")), false);
    assert.deepEqual(readWork(p.workDir).runs, ["treat-01"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("the command is spawned with stdio inherit and no shell, in cwd, with its arguments as given", async () => {
  const p = project();
  try {
    const exec = fakeExec({ onRun: () => p.file("out/s.json", "{}\n") });
    await wrap(p, { exec, command: ["python", "eval.py", "--name", "two words", "it's"] });
    const [spawned] = exec.ran();
    assert.equal(spawned.cmd, "python");
    assert.deepEqual(spawned.args, ["eval.py", "--name", "two words", "it's"]);
    assert.equal(spawned.options.stdio, "inherit");
    assert.equal(spawned.options.shell, false);
    assert.equal(spawned.options.cwd, p.root);
    assert.equal(exec.ran().length, 1, "the command runs once");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("the command is quoted for a POSIX shell in the record only", () => {
  assert.equal(quoteCommand(["python", "eval.py", "--config", "configs/a.yaml"]), "python eval.py --config configs/a.yaml");
  assert.equal(quoteCommand(["node", "-e", "console.log('hi there')", ""]), "node -e 'console.log('\\''hi there'\\'')' ''");
  assert.equal(quoteCommand(["C:\\Tools\\run.exe", "a=b", "x,y:z@1%"]), "'C:\\Tools\\run.exe' a=b x,y:z@1%");
});

test("supplied fields are read from a4e-run.yaml, unchanged; --input names another file; no file gives an empty supplied", async () => {
  const p = project();
  try {
    let n = 0;
    const exec = fakeExec({ onRun: () => p.file(`out/s${n++}.json`, "{}\n") });
    const input = [
      "schema: a4e/run-input@1",
      "models: [claude-opus-5-5]",
      "settings: { temperature: 0, max_tokens: 512 }",
      "seeds: [0, 1, 2]",
      "data: [{ name: d, version: '1', access: ask the data team, classification: internal }]",
      "hardware: 1 GPU",
      "environment_clean: true",
      "synthetic: { generator: scripts/make_sample.py, seed: 7 }",
      ""
    ].join("\n");
    p.file("a4e-run.yaml", input);
    const { record } = await wrap(p, { exec });
    assert.deepEqual(record.supplied, {
      models: ["claude-opus-5-5"], settings: { temperature: 0, max_tokens: 512 }, seeds: [0, 1, 2],
      data: [{ name: "d", version: "1", access: "ask the data team", classification: "internal" }],
      hardware: "1 GPU", environment_clean: true, synthetic: { generator: "scripts/make_sample.py", seed: 7 }
    });
    assert.equal(record.supplied.schema, undefined, "the schema key is not copied");

    p.file("inputs/other.yaml", "schema: a4e/run-input@1\nhardware: a laptop\n");
    assert.deepEqual((await wrap(p, { exec, inputFile: join(p.root, "inputs", "other.yaml") })).record.supplied, { hardware: "a laptop" });

    rmSync(join(p.root, "a4e-run.yaml"));
    const bare = await wrap(p, { exec });
    assert.deepEqual(bare.record.supplied, {});
    assert.ok(bare.notes.some((n) => /a4e-run\.yaml/.test(n)), "a note says no run input was read");

    await assert.rejects(wrap(p, { exec, inputFile: join(p.root, "missing.yaml") }), (err) => err instanceof RecordError && !err.refusal);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("an unknown key in a4e-run.yaml is rejected, and so is a missing or wrong schema; nothing is executed", async () => {
  const p = project();
  try {
    for (const text of [
      "schema: a4e/run-input@1\nrole: baseline\n",
      "schema: a4e/run-input@1\ncommand: python x.py\n",
      "models: [m]\n",
      "schema: a4e/run-input@2\n",
      "schema: a4e/run-input@1\nseeds: [one]\n",
      "- just a list\n",
      ""
    ]) {
      p.file("a4e-run.yaml", text);
      const exec = fakeExec();
      await assert.rejects(wrap(p, { exec }), (err) => err instanceof RecordError && !err.refusal && /a4e-run\.yaml/.test(err.message), text);
      assert.equal(exec.ran().length, 0, text);
    }
    p.file("a4e-run.yaml", "schema: a4e/run-input@1\nrole: baseline\n");
    await assert.rejects(wrap(p, { exec: fakeExec() }), /role/);
    assert.deepEqual(readWork(p.workDir).runs, []);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a secret in a4e-run.yaml, the command or the setup command is refused before anything runs", async () => {
  const p = project();
  try {
    p.file("a4e-run.yaml", `schema: a4e/run-input@1\nhardware: ${KEY}\n`);
    let exec = fakeExec();
    await assert.rejects(wrap(p, { exec }), (err) => err instanceof SafetyError && !err.message.includes(KEY));
    assert.equal(exec.ran().length, 0);
    rmSync(join(p.root, "a4e-run.yaml"));
    exec = fakeExec();
    await assert.rejects(wrap(p, { exec, command: ["python", "eval.py", "--key", KEY] }), (err) => err instanceof SafetyError && !err.message.includes(KEY));
    await assert.rejects(wrap(p, { exec, setupCommand: `pip install x --token ${KEY}`, environmentPath: ".venv" }), SafetyError);
    assert.equal(exec.ran().length, 0);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("experiment_plan becomes a top-level field with the plan's hash, not a supplied field", async () => {
  const p = project();
  try {
    const plan = join(p.workDir, "evidence", "plan.md");
    writeFileSync(plan, "# Plan\r\nRun the baseline first.\r\n");
    p.file("a4e-run.yaml", "schema: a4e/run-input@1\nexperiment_plan: plan.md\nhardware: 1 GPU\n");
    // The plan is hashed before the command starts: a command that edits it does not change the recorded hash.
    const before = checks.hashFile(plan);
    const exec = fakeExec({ onRun: () => {
      writeFileSync(plan, "# Plan\nchanged\n");
      p.file("out/s.json", "{}\n");
    } });
    const { record } = await wrap(p, { exec });
    assert.deepEqual(record.experiment_plan, { path: "plan.md", sha256: before });
    assert.deepEqual(record.supplied, { hardware: "1 GPU" });
    assert.equal(checks.getValidator("run-record")(record), true);

    for (const bad of ["missing.md", "../a4e.yaml", "/etc/passwd"]) {
      p.file("a4e-run.yaml", `schema: a4e/run-input@1\nexperiment_plan: ${bad}\n`);
      const none = fakeExec();
      await assert.rejects(wrap(p, { exec: none }), (err) => err instanceof RecordError && /experiment_plan/.test(err.message), bad);
      assert.equal(none.ran().length, 0, bad);
    }
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("an existing run id is refused and nothing is executed", async () => {
  const p = project();
  try {
    await wrap(p, { id: "treat-01", exec: fakeExec({ onRun: () => p.file("out/s.json", "1\n") }) });
    const exec = fakeExec({ onRun: () => p.file("out/s.json", "2\n") });
    await assert.rejects(wrap(p, { id: "treat-01", exec }), RunExistsError);
    assert.equal(exec.ran().length, 0);
    // An id taken only in a4e.yaml, or only by a results folder, is refused the same way.
    mkdirSync(join(p.workDir, "evidence", "results", "treat-02"), { recursive: true });
    await assert.rejects(wrap(p, { id: "treat-02", exec }), RunExistsError);
    await assert.rejects(wrap(p, { id: "Treat 3", exec }), (err) => err instanceof RecordError && !err.refusal);
    assert.equal(exec.ran().length, 0);
    assert.equal(readFileSync(join(p.workDir, "evidence", "results", "treat-01", "out", "s.json"), "utf8"), "1\n");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("the role and the work folder are required", async () => {
  const p = project();
  try {
    await assert.rejects(wrap(p, { role: undefined, exec: fakeExec() }), (err) => err instanceof RecordError && /role/.test(err.message));
    await assert.rejects(wrap(p, { role: "control", exec: fakeExec() }), (err) => err instanceof RecordError && /role/.test(err.message));
    await assert.rejects(wrap(p, { workDir: undefined, exec: fakeExec() }), (err) => err instanceof RecordError && /work folder|workDir/.test(err.message));
    await assert.rejects(wrap(p, { watch: [], exec: fakeExec() }), (err) => err instanceof RecordError && /watch/.test(err.message));
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("two contributions in one project record into their own work folders", async () => {
  const p = project("first-note");
  try {
    const second = initWork({ projectDir: p.root, id: "second-note", type: "note", standard });
    await wrap(p, { id: "run-01", exec: fakeExec({ onRun: () => p.file("out/a.json", "1\n") }) });
    await wrap(p, { id: "run-01", workDir: second, exec: fakeExec({ onRun: () => p.file("out/b.json", "2\n") }) });
    assert.deepEqual(readWork(p.workDir).runs, ["run-01"]);
    assert.deepEqual(readWork(second).runs, ["run-01"]);
    assert.deepEqual(listing(join(p.workDir, "evidence", "results", "run-01", "out")), ["a.json"]);
    assert.deepEqual(listing(join(second, "evidence", "results", "run-01", "out")), ["b.json"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("the runtime and the environment are recorded", async () => {
  const p = project();
  try {
    let n = 0;
    const exec = fakeExec({ onRun: () => p.file(`out/s${n++}.json`, "{}\n"), versions: { python: "Python 3.12.4", node: "v22.11.0", Rscript: "Rscript (R) version 4.4.1 (2024-06-14)" } });
    p.file("uv.lock", "version = 1\n");
    p.file("requirements.txt", "pandas==2.2.2\n");
    const py = await wrap(p, { exec, setupCommand: "uv sync --frozen", environmentPath: ".venv" });
    assert.equal(py.record.observed.runtime, "python 3.12.4");
    assert.deepEqual(py.record.observed.environment, {
      setup_command: "uv sync --frozen", path: ".venv", lockfile: { path: "uv.lock", sha256: checks.hashFile(join(p.root, "uv.lock")) }
    });
    p.file("package-lock.json", "{}\n");
    const js = await wrap(p, { exec, command: ["node", "eval.mjs"], setupCommand: "npm ci", environmentPath: "node_modules" });
    assert.equal(js.record.observed.runtime, "node 22.11.0");
    assert.equal(js.record.observed.environment.lockfile.path, "package-lock.json", "package-lock.json comes first");
    assert.equal((await wrap(p, { exec, command: ["Rscript", "eval.R"] })).record.observed.runtime, "Rscript (R) version 4.4.1 (2024-06-14)");
    assert.equal((await wrap(p, { exec, command: ["julia", "eval.jl"] })).record.observed.runtime, "unknown");
    // A script named by a path is never run a second time to ask its version.
    const script = await wrap(p, { exec, command: ["./run.sh"] });
    assert.equal(script.record.observed.runtime, "unknown");
    assert.equal(exec.calls.filter((c) => c.cmd === "./run.sh").length, 1);
    // The version is asked of the program the command names, in cwd.
    const venv = await wrap(p, { exec: fakeExec({ onRun: () => p.file("out/v.json", "{}\n"), versions: { ".venv/bin/python3": "Python 3.11.9" } }), command: [".venv/bin/python3", "eval.py"] });
    assert.equal(venv.record.observed.runtime, "python 3.11.9");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("the environment is recorded only whole: setup and path go together, and without a lock file it is recorded with lockfile: none and a note says so", async () => {
  const p = project();
  try {
    let n = 0;
    const exec = fakeExec({ onRun: () => p.file(`out/s${n++}.json`, "{}\n") });
    await assert.rejects(wrap(p, { exec, setupCommand: "uv sync" }), (err) => err instanceof RecordError && /environment/.test(err.message));
    await assert.rejects(wrap(p, { exec, environmentPath: ".venv" }), RecordError);
    const { record, notes } = await wrap(p, { exec, setupCommand: "pip install pandas", environmentPath: ".venv" });
    assert.deepEqual(record.observed.environment, { setup_command: "pip install pandas", path: ".venv", lockfile: "none" });
    assert.ok(notes.some((note) => /lock file/.test(note)));
    assert.equal(checks.getValidator("run-record")(record), true);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("an old result file still present is not attributed to the new run; one the run rewrites is", async () => {
  const p = project();
  try {
    const old = p.file("out/old.json", "{}\n");
    const same = p.file("out/same.json", "1\n");
    const past = new Date("2026-01-01T00:00:00Z");
    utimesSync(old, past, past);
    utimesSync(same, past, past);
    const exec = fakeExec({ onRun: () => {
      p.file("out/new.json", "{}\n");
      p.file("out/same.json", "1\n"); // rewritten with the same content
    } });
    const { record } = await wrap(p, { id: "treat-01", exec });
    assert.deepEqual(record.observed.outputs.map((o) => o.path).sort(), ["results/treat-01/out/new.json", "results/treat-01/out/same.json"]);
    assert.deepEqual(listing(join(p.workDir, "evidence", "results", "treat-01", "out")), ["new.json", "same.json"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("two runs writing the same filename keep both", async () => {
  const p = project();
  try {
    await wrap(p, { id: "base-01", role: "baseline", exec: fakeExec({ onRun: () => p.file("out/scores.json", "1\n") }) });
    await wrap(p, { id: "treat-01", exec: fakeExec({ onRun: () => p.file("out/scores.json", "2\n") }) });
    assert.equal(readFileSync(join(p.workDir, "evidence", "results", "base-01", "out", "scores.json"), "utf8"), "1\n");
    assert.equal(readFileSync(join(p.workDir, "evidence", "results", "treat-01", "out", "scores.json"), "utf8"), "2\n");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("two watched folders each writing scores.json keep both, a watched file counts, and overlapping watch paths list a file once", async () => {
  const p = project();
  try {
    const exec = fakeExec({ onRun: () => {
      p.file("out/a/scores.json", "1\n");
      p.file("out/b/scores.json", "2\n");
      p.file("summary.json", "3\n");
    } });
    const { record } = await wrap(p, { id: "treat-01", exec, watch: ["out/a", "out/b", "out", "summary.json"] });
    assert.deepEqual(record.observed.outputs.map((o) => o.path).sort(),
      ["results/treat-01/out/a/scores.json", "results/treat-01/out/b/scores.json", "results/treat-01/summary.json"]);
    const results = join(p.workDir, "evidence", "results", "treat-01");
    assert.equal(readFileSync(join(results, "out", "a", "scores.json"), "utf8"), "1\n");
    assert.equal(readFileSync(join(results, "out", "b", "scores.json"), "utf8"), "2\n");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a watch path outside the working folder is refused before anything runs", async () => {
  const p = project();
  try {
    const exec = fakeExec();
    await assert.rejects(wrap(p, { exec, watch: [join(p.root, "..")] }), (err) => err instanceof RecordError && /watch/.test(err.message));
    await assert.rejects(wrap(p, { exec, watch: ["../elsewhere"] }), RecordError);
    assert.equal(exec.ran().length, 0);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("names that differ only in case are a collision, refused before copying", async (t) => {
  const p = project();
  try {
    const exec = fakeExec({ onRun: () => {
      p.file("out/a/Scores.json", "1\n");
      p.file("out/A/scores.json", "2\n");
    } });
    // On a file system that ignores case the two writes are one file, and there is nothing to refuse.
    const caseFolds = existsSync(join(p.root, "A4E.YAML")) || existsSync(join(p.workDir, "A4E.YAML"));
    if (caseFolds) {
      t.skip("this file system ignores case, so the two writes are one file (caseCollision is tested on its own)");
      return;
    }
    await assert.rejects(wrap(p, { id: "treat-01", exec }), (err) => err instanceof RecordError && /case/.test(err.message));
    assert.equal(existsSync(join(p.workDir, "evidence", "results", "treat-01")), false);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a file outside the watch paths is listed as unexpected and not copied", async () => {
  const p = project();
  try {
    const untouched = p.file("notes.txt", "keep\n");
    const past = new Date("2026-01-01T00:00:00Z");
    utimesSync(untouched, past, past);
    const exec = fakeExec({ onRun: () => {
      p.file("out/scores.json", "{}\n");
      p.file("cache/stray.json", "{}\n");
    } });
    const { record, unexpected } = await wrap(p, { id: "treat-01", exec });
    assert.deepEqual(unexpected, ["cache/stray.json"]);
    assert.deepEqual(record.observed.outputs.map((o) => o.path), ["results/treat-01/out/scores.json"]);
    assert.equal(existsSync(join(p.workDir, "evidence", "results", "treat-01", "cache")), false);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("an output with a secret stops recording and copies nothing", async () => {
  const p = project();
  try {
    const exec = fakeExec({ onRun: () => {
      p.file("out/fine.json", "{}\n");
      p.file("out/leak.txt", `token\n${KEY}\n`);
    } });
    await assert.rejects(wrap(p, { id: "treat-01", exec }), (err) => {
      assert.ok(err instanceof SafetyError);
      assert.deepEqual(err.hits.map((h) => [h.path, h.line]), [["out/leak.txt", 2]]);
      assert.ok(!err.message.includes(KEY));
      return true;
    });
    assert.deepEqual(listing(join(p.workDir, "evidence", "results")), []);
    assert.deepEqual(listing(join(p.workDir, "evidence", "runs")), []);
    assert.deepEqual(readWork(p.workDir).runs, []);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("an output over 5 MB, or a data file over 200 KB not declared synthetic, throws TooLargeError, copies nothing and leaves the run pending", async () => {
  const p = project();
  try {
    await assert.rejects(wrap(p, { id: "treat-01", exec: fakeExec({ onRun: () => p.file("out/big.bin.json", "x".repeat(checks.MAX_FILE_BYTES + 1)) }) }),
      (err) => err instanceof TooLargeError && err.files[0].path === "out/big.bin.json");
    const csv = `a,b\n${"1,2\n".repeat(60000)}`;
    await assert.rejects(wrap(p, { id: "treat-02", exec: fakeExec({ onRun: () => p.file("out/data.csv", csv) }) }), TooLargeError);
    assert.deepEqual(listing(join(p.workDir, "evidence", "results")), []);
    assert.deepEqual(listing(join(p.workDir, PENDING_DIR)), ["treat-01.json", "treat-02.json"]);
    p.file("a4e-run.yaml", "schema: a4e/run-input@1\nsynthetic: { generator: make.py }\n");
    const { record } = await wrap(p, { id: "treat-03", exec: fakeExec({ onRun: () => p.file("out/data.csv", `${csv}3,4\n`) }) });
    assert.deepEqual(record.observed.outputs.map((o) => o.path), ["results/treat-03/out/data.csv"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("outside a git repository the code is recorded as unrebuildable, named by the project folder; credentials leave the remote address", async () => {
  const p = project();
  try {
    let n = 0;
    const exec = fakeExec({ git: null, onRun: () => p.file(`out/s${n++}.json`, "{}\n") });
    const { record } = await wrap(p, { exec });
    assert.equal(record.observed.code.repository, basename(p.root));
    assert.equal(record.observed.code.dirty, true);
    assert.match(record.observed.code.unrebuildable, /git repository/);
    assert.equal(checks.getValidator("run-record")(record), true);

    const noCommit = await wrap(p, { exec: fakeExec({ git: REPO(p.root, { head: null }), onRun: () => p.file("out/c.json", "{}\n") }) });
    assert.match(noCommit.record.observed.code.unrebuildable, /no commit/);
    assert.equal(noCommit.record.observed.code.dirty, true);

    const secret = await wrap(p, { exec: fakeExec({ git: REPO(p.root, { origin: "https://ada:hunter2@example.org/team/proj.git" }), onRun: () => p.file("out/d.json", "{}\n") }) });
    assert.equal(secret.record.observed.code.repository, "https://example.org/team/proj.git");

    const noOrigin = await wrap(p, { exec: fakeExec({ git: REPO(p.root, { origin: null }), onRun: () => p.file("out/e.json", "{}\n") }) });
    assert.equal(noOrigin.record.observed.code.repository, basename(p.root));
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("an ssh origin keeps its user git, which it needs to stay cloneable; an origin or a watch path the scan flags refuses the run before it starts", async () => {
  const p = project();
  try {
    const ssh = await wrap(p, { exec: fakeExec({ git: REPO(p.root, { origin: "git@github.com:team/proj.git" }), onRun: () => p.file("out/s.json", "{}\n") }) });
    assert.equal(ssh.record.observed.code.repository, "git@github.com:team/proj.git");
    const exec = fakeExec({ git: REPO(p.root, { origin: `https://example.org/${KEY}/proj.git` }) });
    await assert.rejects(wrap(p, { exec }), (err) => err instanceof SafetyError && !err.message.includes(KEY));
    await assert.rejects(wrap(p, { exec: fakeExec(), watch: [`out/${KEY}`] }), (err) => err instanceof SafetyError && !err.message.includes(KEY));
    assert.equal(exec.ran().length, 0);
    assert.deepEqual(readWork(p.workDir).runs, [ssh.record.id]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a dirty tree records its patch, saved beside the record (run-state.test.js covers the code state with a real git)", async () => {
  const p = project();
  try {
    const diff = "diff --git a/eval.py b/eval.py\n--- a/eval.py\n+++ b/eval.py\n@@ -1 +1 @@\n-print(1)\n+print(2)\n";
    const exec = fakeExec({ git: REPO(p.root, { diff }), onRun: () => p.file("out/s.json", "{}\n") });
    const { record } = await wrap(p, { id: "treat-01", exec });
    const patch = join(p.workDir, "evidence", "runs", "treat-01.patch");
    assert.equal(readFileSync(patch, "utf8"), diff);
    assert.deepEqual(record.observed.code, { repository: "https://example.org/team/proj.git", commit: HEAD, dirty: true, patch: "runs/treat-01.patch", patch_sha256: checks.hashFile(patch) });
    assert.equal(checks.getValidator("run-record")(record), true);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("with a real git: old outputs in a watched folder leave the tree clean, an edited tracked file makes it dirty", { skip: !hasGit && "git is not installed" }, async () => {
  const p = project();
  const git = (...args) => {
    const r = spawnSync("git", ["-c", "user.name=Ada Example", "-c", "user.email=ada@corp.example.org", "-c", "commit.gpgsign=false", ...args], { cwd: p.root, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  try {
    git("init", "-q", "-b", "main");
    p.file("eval.py", "print(1)\n");
    // .a4e/ is not ignored here (the repository came after work init): the work folder is still not code.
    git("add", "eval.py");
    git("commit", "-q", "-m", "first");
    const head = git("rev-parse", "HEAD");
    p.file("out/old.json", "{}\n"); // untracked, but under a watched path
    let n = 0;
    const exec = fakeExec({ git: "real", onRun: () => p.file(`out/s${n++}.json`, "{}\n") });
    const clean = await wrap(p, { exec });
    assert.deepEqual(clean.record.observed.code, { repository: basename(p.root), commit: head, dirty: false });
    p.file("eval.py", "print(2)\n");
    const dirty = await wrap(p, { exec });
    const patch = join(p.workDir, "evidence", "runs", `${dirty.record.id}.patch`);
    assert.deepEqual(dirty.record.observed.code, { repository: basename(p.root), commit: head, dirty: true, patch: `runs/${dirty.record.id}.patch`, patch_sha256: checks.hashFile(patch) });
    // A file git ignores, made by the run, is not listed as unexpected; one it does not ignore is.
    p.file(".gitignore", "__pycache__/\n");
    git("add", ".gitignore");
    git("commit", "-q", "-m", "ignore caches");
    git("checkout", "-q", "--", "eval.py");
    const cached = await wrap(p, { exec: fakeExec({ git: "real", onRun: () => {
      p.file("out/c.json", "{}\n");
      p.file("__pycache__/eval.cpython-312.pyc", "x");
      p.file("stray.txt", "x");
    } }) });
    assert.deepEqual(cached.unexpected, ["stray.txt"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a command that cannot start writes nothing", async () => {
  const p = project();
  try {
    const exec = async (cmd, args, options = {}) => {
      if (options.stdio === "inherit") throw failed(`spawn ${cmd} ENOENT`, "ENOENT");
      return fakeExec()(cmd, args, options);
    };
    await assert.rejects(wrap(p, { id: "treat-01", exec }), (err) => err instanceof RecordError && /could not be started/.test(err.message));
    assert.equal(existsSync(join(p.workDir, "evidence", "runs", "treat-01.yaml")), false);
    assert.deepEqual(readWork(p.workDir).runs, []);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("runExec spawns the real command with inherited output and resolves its exit code", async () => {
  const done = await runExec(process.execPath, ["-e", "process.exit(4)"], { stdio: "inherit", shell: false });
  assert.equal(done.code, 4);
  await assert.rejects(runExec("a4e-no-such-program-x", [], { stdio: "inherit", shell: false }), (err) => err.code === "ENOENT");
});

// ---- fix round 1 ---------------------------------------------------------------------------------------------

test("a run recorded by another a4e command while this one ran keeps both ids in a4e.yaml", async () => {
  const p = project();
  try {
    const inner = () => wrap(p, { id: "treat-01", watch: ["out/treat"], exec: fakeExec({ onRun: () => p.file("out/treat/s.json", "2\n") }) });
    let during;
    const { record, unexpected } = await wrap(p, { id: "base-01", role: "baseline", watch: ["out/base"], exec: fakeExec({ onRun: async () => {
      await inner();
      during = readWork(p.workDir).runs;
      p.file("out/base/s.json", "1\n");
    } }) });
    assert.deepEqual(during, ["treat-01"]);
    assert.equal(record.id, "base-01");
    assert.deepEqual(readWork(p.workDir).runs, ["treat-01", "base-01"], "the entry the other run wrote is kept");
    assert.ok(existsSync(join(p.workDir, "evidence", "runs", "treat-01.yaml")));
    assert.deepEqual(unexpected, ["out/treat/s.json"], "the other run's output is listed; a4e's own .a4e folder is not");
    assert.equal(existsSync(join(p.workDir, ".a4e-write.lock")), false, "the write lock is released");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("two same-role runs without --id never take one id: the one that finishes second takes the next free id", async () => {
  const p = project();
  try {
    let innerRecord;
    const { record } = await wrap(p, { role: "other", watch: ["out/a"], exec: fakeExec({ onRun: async () => {
      ({ record: innerRecord } = await wrap(p, { role: "other", watch: ["out/b"], exec: fakeExec({ onRun: () => p.file("out/b/s.json", "2\n") }) }));
      p.file("out/a/s.json", "1\n");
    } }) });
    assert.equal(innerRecord.id, "other-01");
    assert.equal(record.id, "other-02");
    assert.deepEqual(record.observed.outputs.map((o) => o.path), ["results/other-02/out/a/s.json"]);
    assert.equal(readFileSync(join(p.workDir, "evidence", "results", "other-02", "out", "a", "s.json"), "utf8"), "1\n");
    assert.equal(yamlOf(p.workDir, "other-01").observed.outputs[0].path, "results/other-01/out/b/s.json");
    assert.deepEqual(readWork(p.workDir).runs, ["other-01", "other-02"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("an --id another run recorded while this one ran is refused after the run, saying its outputs were not copied", async () => {
  const p = project();
  try {
    await assert.rejects(wrap(p, { id: "treat-05", watch: ["out/a"], exec: fakeExec({ onRun: async () => {
      await wrap(p, { id: "treat-05", watch: ["out/b"], exec: fakeExec({ onRun: () => p.file("out/b/s.json", "2\n") }) });
      p.file("out/a/s.json", "1\n");
    } }) }), (err) => err instanceof RunExistsError && err.refusal === true
      && /another a4e command while this one ran/.test(err.message) && /out\/a/.test(err.message) && /nothing was copied/.test(err.message));
    assert.equal(readFileSync(join(p.root, "out", "a", "s.json"), "utf8"), "1\n", "the output stays where the command wrote it");
    assert.deepEqual(listing(join(p.workDir, "evidence", "results", "treat-05", "out")), ["b"]);
    assert.deepEqual(readWork(p.workDir).runs, ["treat-05"]);
    assert.deepEqual(listing(join(p.workDir, "evidence", "results")).filter((n) => n.startsWith(".")), [], "no staging folder is left");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("the lock files U3 accepts are recorded too, in LOCK_FILES order", async () => {
  const p = project();
  try {
    assert.deepEqual(LOCK_FILES.slice(0, 4), ["package-lock.json", "uv.lock", "poetry.lock", "requirements.txt"]);
    let n = 0;
    const exec = fakeExec({ onRun: () => p.file(`out/s${n++}.json`, "{}\n") });
    const lockOf = async () => (await wrap(p, { exec, setupCommand: "install", environmentPath: ".venv" })).record.observed.environment?.lockfile.path;
    p.file("environment.yml", "name: t\n");
    assert.equal(await lockOf(), "environment.yml");
    p.file("pylock.dev.toml", "lock-version = '1.0'\n");
    assert.equal(await lockOf(), "pylock.dev.toml");
    p.file("pylock.toml", "lock-version = '1.0'\n");
    assert.equal(await lockOf(), "pylock.toml");
    p.file("yarn.lock", "# yarn\n");
    assert.equal(await lockOf(), "yarn.lock");
    rmSync(join(p.root, "yarn.lock"));
    rmSync(join(p.root, "pylock.toml"));
    rmSync(join(p.root, "pylock.dev.toml"));
    rmSync(join(p.root, "environment.yml"));
    p.file("conda-lock.yml", "version: 1\n");
    assert.equal(await lockOf(), "conda-lock.yml");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("run from a subfolder, watch paths and output paths are relative to the project, the folder holding .a4e", async () => {
  const p = project();
  try {
    const sub = join(p.root, "sub");
    mkdirSync(sub);
    p.file("sub/uv.lock", "version = 1\n");
    const exec = fakeExec({ onRun: () => {
      p.file("sub/out/s.json", "1\n");
      p.file("shared/t.json", "2\n");
    } });
    const { record } = await wrap(p, { id: "treat-01", cwd: sub, exec, watch: ["out", "../shared"], setupCommand: "uv sync", environmentPath: ".venv" });
    assert.deepEqual(record.observed.outputs.map((o) => o.path), ["results/treat-01/shared/t.json", "results/treat-01/sub/out/s.json"]);
    assert.equal(record.observed.environment.lockfile.path, "sub/uv.lock");
    assert.equal(record.observed.environment.path, "sub/.venv");
    await assert.rejects(wrap(p, { cwd: sub, exec: fakeExec(), watch: ["../.."] }), (err) => err instanceof RecordError && /outside the project/.test(err.message));
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a record names no absolute local path: no remote gives the project folder's name, a local remote its last part, an environment inside the project its relative path", async () => {
  const p = project();
  try {
    p.file("uv.lock", "version = 1\n");
    const exec = fakeExec({ git: REPO(p.root, { origin: null }), onRun: () => p.file("out/s.json", "{}\n") });
    const { record } = await wrap(p, { id: "treat-01", exec, setupCommand: "uv sync", environmentPath: join(p.root, ".venv") });
    assert.equal(record.observed.environment.path, ".venv");
    assert.equal(record.observed.code.repository, basename(p.root));
    const text = readFileSync(join(p.workDir, "evidence", "runs", "treat-01.yaml"), "utf8");
    for (const local of [p.root, p.root.replaceAll("\\", "/"), tmpdir(), tmpdir().replaceAll("\\", "/")]) assert.ok(!text.includes(local), local);
    assert.equal(repositoryName("/home/ada/repos/proj.git"), "proj.git");
    assert.equal(repositoryName("C:\\Users\\ada\\repos\\proj.git"), "proj.git");
    assert.equal(repositoryName("file:///home/ada/repos/proj.git/"), "proj.git");
    assert.equal(repositoryName("../proj.git"), "proj.git");
    assert.equal(repositoryName("git@github.com:team/proj.git"), "git@github.com:team/proj.git");
    assert.equal(repositoryName("ada@github.com:team/proj.git"), "github.com:team/proj.git");
    assert.equal(repositoryName("ssh://git@github.com/team/proj.git"), "ssh://git@github.com/team/proj.git");
    assert.equal(repositoryName("ssh://ada@github.com/team/proj.git"), "ssh://github.com/team/proj.git");
    assert.equal(repositoryName("https://git:pw@example.org/team/proj.git"), "https://git@example.org/team/proj.git");
    assert.equal(repositoryName("https://ada:pw@example.org/team/proj.git"), "https://example.org/team/proj.git");
    const none = fakeExec();
    const elsewhere = realpathSync(mkdtempSync(join(tmpdir(), "a4e-env-")));
    try {
      await assert.rejects(wrap(p, { exec: none, setupCommand: "conda create", environmentPath: elsewhere }), (err) => err instanceof RecordError && /absolute local path/.test(err.message));
    } finally {
      rmSync(elsewhere, { recursive: true, force: true });
    }
    assert.equal(none.ran().length, 0);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("the no-run-input and no-lock-file notes are given before the command starts", async () => {
  const p = project();
  try {
    const events = [];
    const exec = fakeExec({ onRun: () => {
      events.push("run");
      p.file("out/s.json", "{}\n");
    } });
    const { notes } = await wrap(p, { exec, setupCommand: "pip install x", environmentPath: ".venv", onNote: (n) => events.push(/a4e-run\.yaml/.test(n) ? "input" : /lock file/.test(n) ? "lock" : n) });
    assert.deepEqual(events, ["input", "lock", "run"]);
    assert.equal(notes.length, 2);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a bare program name that would start a file in the folder is not asked its version (PATHEXT on Windows)", async () => {
  const p = project();
  try {
    let n = 0;
    const versions = { mytool: "mytool 1.0", othertool: "othertool 2.0", python: "Python 3.12.4" };
    const exec = fakeExec({ versions, onRun: () => p.file(`out/s${n++}.json`, "{}\n") });
    p.file("mytool", "#!/bin/sh\n");
    p.file("othertool.exe", "MZ");
    assert.equal((await wrap(p, { exec, command: ["mytool", "x"] })).record.observed.runtime, "unknown");
    assert.equal((await wrap(p, { exec, command: ["othertool"], platform: "win32" })).record.observed.runtime, "unknown");
    assert.equal((await wrap(p, { exec, command: ["othertool"], platform: "linux" })).record.observed.runtime, "othertool 2.0", "outside Windows a bare name is looked up on the PATH only");
    const asked = exec.calls.filter((c) => c.args[0] === "--version").map((c) => c.cmd);
    assert.deepEqual(asked, ["othertool"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("caseCollision finds two paths that differ only in case, on any system", () => {
  assert.deepEqual(caseCollision(["out/a/Scores.json", "out/b/x.json", "out/A/scores.json"]), ["out/a/Scores.json", "out/A/scores.json"]);
  assert.equal(caseCollision(["out/a/scores.json", "out/b/scores.json"]), null);
  assert.equal(caseCollision([]), null);
});

test("the unexpected-change walk leaves out the environment folder and what git ignores", async () => {
  const p = project();
  try {
    p.file("uv.lock", "version = 1\n");
    p.file("cache/old.pyc", "x");
    const exec = fakeExec({ git: REPO(p.root, { ignored: ["cache/", "newcache/"] }), onRun: () => {
      p.file("out/s.json", "{}\n");
      p.file("cache/new.pyc", "x");
      p.file("newcache/y.pyc", "x");
      p.file(".venv/lib/site.py", "x");
      p.file("stray.txt", "x");
    } });
    const { unexpected } = await wrap(p, { exec, setupCommand: "uv sync", environmentPath: ".venv" });
    assert.deepEqual(unexpected, ["stray.txt"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

// ---- the a4e run command ------------------------------------------------------------------------

function capture() {
  let text = "";
  return { write: (s) => { text += s; }, get text() { return text; } };
}

test("a4e run: a missing --work-dir exits 2, a missing --role is an error naming role, and no command or watch path is a usage error", async () => {
  const p = project();
  try {
    const cases = [
      [["run", "--role", "baseline", "--watch", "out", "--", "node", "x.js"], /--work-dir/],
      [["run", "--work-dir", p.workDir, "--watch", "out", "--", "node", "x.js"], /--role/],
      [["run", "--work-dir", p.workDir, "--role", "control", "--watch", "out", "--", "node", "x.js"], /--role/],
      [["run", "--work-dir", p.workDir, "--role", "baseline", "--", "node", "x.js"], /--watch/],
      [["run", "--work-dir", p.workDir, "--role", "baseline", "--watch", "out"], /command/],
      [["run", "--work-dir", p.workDir, "--role", "baseline", "--watch", "out", "stray", "--", "node"], /usage/],
      [["run", "--work-dir", p.workDir, "--role", "baseline", "--watch", "out", "--setup", "npm ci", "--", "node"], /--env-path/]
    ];
    for (const [argv, pattern] of cases) {
      const exec = fakeExec();
      const stdout = capture();
      const stderr = capture();
      assert.equal(await run(argv, { stdout, stderr, exec }), 2, argv.join(" "));
      assert.match(stderr.text, pattern, argv.join(" "));
      assert.equal(exec.ran().length, 0);
    }
    assert.match(HELP, /a4e run --work-dir <dir> --role <baseline\|treatment\|other>/);
    // --help before "--" prints the help; after it, it belongs to the command.
    const out = capture();
    assert.equal(await run(["run", "--help"], { stdout: out, stderr: capture() }), 0);
    assert.match(out.text, /a4e run/);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a4e run end to end: a real node script writes a file, the record is written and listed, exit 0; a failing script exits 0 with its exit code recorded", () => {
  const p = project();
  try {
    p.file("a4e-run.yaml", "schema: a4e/run-input@1\nenvironment_clean: true\n");
    p.file("make.mjs", "import { mkdirSync, writeFileSync } from 'node:fs';\nmkdirSync('out', { recursive: true });\nwriteFileSync('out/scores.json', JSON.stringify({ f1: 0.72 }) + '\\n');\nconsole.log('wrote out/scores.json');\n");
    const a4e = (...args) => spawnSync(process.execPath, [BIN, "run", ...args], { cwd: p.root, encoding: "utf8" });
    const ok = a4e("--work-dir", p.workDir, "--role", "other", "--watch", "out", "--", "node", "make.mjs");
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /wrote out\/scores\.json/, "the command's own output is shown");
    assert.match(ok.stdout, /recorded run other-01 in evidence\/runs\/other-01\.yaml/);
    const record = yamlOf(p.workDir, "other-01");
    assert.equal(record.observed.exit_code, 0);
    assert.equal(record.supplied.environment_clean, true);
    assert.deepEqual(record.observed.outputs.map((o) => o.path), ["results/other-01/out/scores.json"]);
    assert.match(record.observed.runtime, /^node \d+\.\d+\.\d+$/);
    assert.equal(checks.getValidator("run-record")(record), true);

    const bad = a4e("--work-dir", p.workDir, "--role", "other", "--watch", "out", "--", "node", "-e", "process.exit(3)");
    assert.equal(bad.status, 0, bad.stderr);
    assert.match(bad.stdout, /the command exited with code 3/);
    assert.equal(yamlOf(p.workDir, "other-02").observed.exit_code, 3);

    const taken = a4e("--work-dir", p.workDir, "--role", "other", "--id", "other-01", "--watch", "out", "--", "node", "make.mjs");
    assert.equal(taken.status, 1);
    assert.match(taken.stderr, /already exists/);
    assert.deepEqual(readWork(p.workDir).runs, ["other-01", "other-02"]);

    rmSync(join(p.root, "a4e-run.yaml"));
    const bare = a4e("--work-dir", p.workDir, "--role", "other", "--watch", "out", "--", "node", "make.mjs");
    assert.equal(bare.status, 0, bare.stderr);
    assert.match(bare.stderr, /^a4e: note: no run input was read/m);
    assert.doesNotMatch(bare.stdout, /note:/, "the note is printed once, on stderr");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

// ---- fix rounds 2 and 3 --------------------------------------------------------------------------------------

test("holdsHome finds the home folder's path anywhere in a word or a command line, up to a separator or the word's end", () => {
  const home = "/home/ada";
  for (const text of [
    "/home/ada", "/home/ada/proj/train.py", "--config=/home/ada/c.yaml", "-o/home/ada/out", "file:///home/ada/x",
    "pip install -r /home/ada/proj/requirements.txt", "PYTHONPATH=/home/ada/lib:/opt/lib", "cd '/home/ada' && make"
  ]) assert.equal(holdsHome(text, home, "linux"), true, text);
  for (const text of ["/home/adam/x", "/home/ada.bak/x", "/home/ada-old", "train.py", "/HOME/ADA/x", "--config=configs/a.yaml"]) {
    assert.equal(holdsHome(text, home, "linux"), false, text);
  }
  assert.equal(holdsHome("/home/ada/x", "/home/ada/", "linux"), true, "a trailing separator on the home path");

  const win = "C:\\Users\\Ada";
  for (const text of ["c:/users/ada/x.py", "C:\\Users\\Ada\\proj\\run.py", "--out=C:\\Users\\Ada\\o", "file:///C:/Users/Ada/x", "C:\\USERS\\ADA"]) {
    assert.equal(holdsHome(text, win, "win32"), true, text);
  }
  for (const text of ["C:\\Users\\Adam\\x", "D:\\Users\\Ada\\x", "eval.py"]) assert.equal(holdsHome(text, win, "win32"), false, text);
  // I2: JSON, YAML in double quotes and many languages write each "\" doubled.
  for (const text of ['{"cwd": "C:\\\\Users\\\\Ada\\\\proj"}', '"C:\\\\Users\\\\Ada"', "C:\\\\Users\\\\Ada\\\\x"]) assert.equal(holdsHome(text, win, "win32"), true, text);
  assert.equal(holdsHome('{"cwd": "C:\\\\Users\\\\Adam\\\\proj"}', win, "win32"), false, "a doubled separator still needs the whole folder name");

  assert.equal(holdsHome("/home/ada/x", "/", "linux"), false, "a home folder that is the filesystem root is never looked for");
  assert.equal(holdsHome("C:\\x\\y", "C:\\", "win32"), false);
});

test("a command or setup command holding the home folder's path is refused before anything runs, never rewritten; relative paths and bare names run", async () => {
  const p = project();
  try {
    const home = p.root;
    const refused = [
      [{ command: [join(p.root, "tools", "run")] }, /word 1 of the command/],
      [{ command: ["python", join(p.root, "eval.py")] }, /word 2 of the command/],
      [{ command: ["python", "eval.py", `--config=${join(p.root, "c.yaml")}`] }, /word 3 of the command/],
      [{ command: ["python", "eval.py", `-o${join(p.root, "out")}`] }, /word 3 of the command/],
      [{ command: ["python", "eval.py", pathToFileURL(join(p.root, "data")).href] }, /word 3 of the command/],
      [{ setupCommand: `pip install -r ${join(p.root, "requirements.txt")}`, environmentPath: ".venv" }, /the setup command/]
    ];
    for (const [options, what] of refused) {
      const exec = fakeExec({ git: REPO(p.root) });
      await assert.rejects(wrap(p, { home, exec, ...options }), (err) => err instanceof RecordError && err.refusal === true
        && what.test(err.message) && /holds the path of your home folder/.test(err.message)
        && /relative to the folder the command runs in/.test(err.message) && /on the PATH/.test(err.message)
        && !err.message.includes(p.root), JSON.stringify(options));
      assert.equal(exec.calls.length, 0, "nothing runs, not even git");
    }
    assert.deepEqual(readWork(p.workDir).runs, []);
    assert.deepEqual(listing(join(p.workDir, "evidence", "runs")), []);

    const relative = await wrap(p, { home, command: ["./tools/run", "--config=configs/a.yaml"], exec: fakeExec({ git: REPO(p.root), onRun: () => p.file("out/a.json", "1\n") }) });
    assert.equal(relative.record.observed.command, "./tools/run --config=configs/a.yaml", "the command is recorded as typed");
    const bare = await wrap(p, { home, command: ["python", "eval.py"], setupCommand: "pip install -r requirements.txt", environmentPath: ".venv",
      exec: fakeExec({ git: REPO(p.root), onRun: () => p.file("out/b.json", "2\n") }) });
    assert.equal(bare.record.observed.command, "python eval.py");
    const sibling = await wrap(p, { home: join(p.root, "ada"), command: [join(p.root, "adam", "tool")], exec: fakeExec({ git: REPO(p.root), onRun: () => p.file("out/c.json", "3\n") }) });
    assert.equal(sibling.record.observed.exit_code, 0, "a folder whose name only starts with the home folder's is not the home folder");
    const rootHome = await wrap(p, { home: parse(p.root).root, command: [join(p.root, "tool")], exec: fakeExec({ git: REPO(p.root), onRun: () => p.file("out/d.json", "4\n") }) });
    assert.equal(rootHome.record.observed.exit_code, 0, "a home folder that is the filesystem root refuses nothing");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a4e run: a script path inside the home folder exits 1 and runs nothing", () => {
  const p = project();
  try {
    const script = p.file("make.mjs", "import { writeFileSync } from 'node:fs';\nwriteFileSync('ran.txt', 'yes');\n");
    const env = { ...process.env, HOME: p.root, USERPROFILE: p.root };
    const out = spawnSync(process.execPath, [BIN, "run", "--work-dir", p.workDir, "--role", "other", "--watch", "out", "--", "node", script], { cwd: p.root, encoding: "utf8", env });
    assert.equal(out.status, 1, out.stderr);
    assert.match(out.stderr, /word 2 of the command holds the path of your home folder/);
    assert.equal(existsSync(join(p.root, "ran.txt")), false, "the script did not run");
    assert.deepEqual(readWork(p.workDir).runs, []);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("I2: a run input value holding the home folder's path is refused before anything runs, by field, never the path", async () => {
  const p = project();
  try {
    const home = p.root;
    const generator = join(p.root, "scripts", "make.py");
    for (const [text, field] of [
      [`schema: a4e/run-input@1\nhardware: one GPU, drivers in ${join(p.root, "drivers").replaceAll("\\", "/")}\n`, "hardware"],
      // Written in double quotes, a Windows path has each separator doubled in the file; the value read has one.
      [`schema: a4e/run-input@1\nsynthetic:\n  generator: ${JSON.stringify(generator)}\n`, "synthetic"],
      [`schema: a4e/run-input@1\ndata:\n  - name: tickets\n    version: v1\n    classification: internal\n    access: ${join(p.root, "data").replaceAll("\\", "/")}\n`, "data"]
    ]) {
      p.file("a4e-run.yaml", text);
      const exec = fakeExec({ git: REPO(p.root), onRun: () => p.file("out/a.json", "1\n") });
      await assert.rejects(wrap(p, { home, exec }), (err) => err instanceof RecordError && err.refusal === true
        && err.message.includes(`holds the path of your home folder in ${field},`) && /nothing was run/.test(err.message)
        && !err.message.includes(p.root) && !err.message.includes(p.root.replaceAll("\\", "/")), text);
      assert.equal(exec.calls.length, 0, "nothing runs, not even git");
    }
    assert.deepEqual(readWork(p.workDir).runs, []);
    // A home folder elsewhere refuses nothing.
    const fine = await wrap(p, { home: join(p.root, "elsewhere"), exec: fakeExec({ git: REPO(p.root), onRun: () => p.file("out/b.json", "2\n") }) });
    assert.equal(fine.record.supplied.data[0].access, join(p.root, "data").replaceAll("\\", "/"));
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("I2: an output holding the home folder's path refuses the record like a scan finding: file and line named, never the path, nothing copied", async () => {
  const p = project();
  try {
    const home = p.root;
    const exec = fakeExec({ git: REPO(p.root), onRun: () => {
      p.file("out/fine.txt", "ok\n");
      p.file("out/trace.txt", `Traceback (most recent call last):\n  File "${join(p.root, ".venv", "lib", "x.py")}", line 3\nValueError: bad\n`);
      // JSON writes a Windows path with each separator doubled; on Linux and macOS it is unchanged.
      p.file("out/log.json", `${JSON.stringify({ cwd: join(p.root, "a4e-clean-runs") })}\n`);
    } });
    await assert.rejects(wrap(p, { home, exec, id: "treat-01" }), (err) => {
      assert.ok(err instanceof SafetyError && err.refusal === true, String(err));
      assert.deepEqual(err.hits.map((h) => [h.path, h.kind, h.line]), [["out/log.json", "the path of your home folder", 1], ["out/trace.txt", "the path of your home folder", 2]]);
      assert.ok(!err.message.includes(p.root) && !err.message.includes(p.root.replaceAll("\\", "\\\\")));
      assert.match(err.message, /have the command print paths relative to the folder it runs in/);
      return true;
    });
    assert.equal(exec.ran().length, 1, "the command ran");
    assert.deepEqual(listing(join(p.workDir, "evidence", "results")), []);
    assert.deepEqual(listing(join(p.workDir, "evidence", "runs")), []);
    assert.deepEqual(readWork(p.workDir).runs, []);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("I2: a4e run exits 1 when an output holds the home folder's path, naming the file and line only", () => {
  const p = project();
  try {
    const script = p.file("where.mjs", "import { mkdirSync, writeFileSync } from 'node:fs';\nmkdirSync('out', { recursive: true });\nwriteFileSync('out/where.txt', 'running in\\n' + process.cwd() + '\\n');\n");
    const env = { ...process.env, HOME: p.root, USERPROFILE: p.root };
    const out = spawnSync(process.execPath, [BIN, "run", "--work-dir", p.workDir, "--role", "other", "--watch", "out", "--", "node", "where.mjs"], { cwd: p.root, encoding: "utf8", env });
    assert.ok(existsSync(script));
    assert.equal(out.status, 1, out.stderr);
    assert.match(out.stderr, /out\/where\.txt: the path of your home folder on line 2/);
    assert.ok(!out.stderr.includes(p.root));
    assert.deepEqual(readWork(p.workDir).runs, []);
    assert.deepEqual(listing(join(p.workDir, "evidence", "results")), []);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("the write lock: a waiter waits past the stale limit, so a crashed writer's lock never refuses a finished run", () => {
  assert.ok(WRITE_LOCK_WAIT_MS > WRITE_LOCK_STALE_MS, "a lock left behind turns stale before a waiter gives up");
});

test("a lock older than the stale limit is removed, whoever made it, and the run is recorded", async () => {
  const p = project();
  try {
    const lock = join(p.workDir, WRITE_LOCK);
    writeFileSync(lock, "left-behind");
    const later = () => Date.now() + WRITE_LOCK_STALE_MS + 5_000; // the clock, moved past the stale limit
    const { record } = await wrap(p, { id: "treat-01", lock: { now: later }, exec: fakeExec({ onRun: () => p.file("out/a.json", "1\n") }) });
    assert.equal(record.id, "treat-01");
    assert.equal(existsSync(lock), false, "the stale lock is gone and this run's own lock is released");
    assert.deepEqual(readWork(p.workDir).runs, ["treat-01"]);
    assert.deepEqual(readdirSync(p.workDir).filter((n) => n.includes(".stale")), [], "no set-aside lock is left");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a lock younger than the stale limit refuses the write once the wait is over: the lock is left, nothing is written and the outputs stay", async () => {
  const p = project();
  try {
    const lock = join(p.workDir, WRITE_LOCK);
    writeFileSync(lock, "held");
    const frozen = Date.now();
    let calls = 0;
    const clock = () => frozen + (calls++ === 0 ? 0 : 1_000); // the lock is one second old; the wait of 500 ms is over
    await assert.rejects(wrap(p, { id: "treat-01", lock: { waitMs: 500, now: clock }, exec: fakeExec({ onRun: () => p.file("out/a.json", "1\n") }) }),
      (err) => err instanceof RecordError && err.refusal === true && /write lock/.test(err.message) && /nothing was written/.test(err.message));
    assert.equal(readFileSync(lock, "utf8"), "held", "the lock is left alone");
    assert.equal(readFileSync(join(p.root, "out", "a.json"), "utf8"), "1\n");
    assert.deepEqual(readWork(p.workDir).runs, []);
    assert.deepEqual(listing(join(p.workDir, "evidence", "runs")), []);
    assert.deepEqual(listing(join(p.workDir, "evidence", "results")), []);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("removeStaleLock removes a lock only while it holds the content judged stale, and never deletes a lock it cannot put back", () => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-lock-"));
  try {
    const lock = join(dir, WRITE_LOCK);
    const aside = () => readdirSync(dir).filter((n) => n.endsWith(".stale"));
    writeFileSync(lock, "stale");
    assert.equal(removeStaleLock(lock, "stale"), true, "the first waiter removes the stale lock");
    assert.equal(removeStaleLock(lock, "stale"), false, "the second finds it gone");
    writeFileSync(lock, "taken by the first waiter");
    assert.equal(removeStaleLock(lock, "stale"), false, "a late waiter judging the old lock puts the new one back");
    assert.equal(readFileSync(lock, "utf8"), "taken by the first waiter");
    assert.deepEqual(aside(), [], "nothing set aside is left");

    // A third waiter takes the free lock between the move and the put-back: neither lock is deleted.
    assert.equal(removeStaleLock(lock, "stale", { beforePutBack: () => writeFileSync(lock, "taken by a third waiter") }), false);
    assert.equal(readFileSync(lock, "utf8"), "taken by a third waiter");
    assert.equal(aside().length, 1);
    assert.equal(readFileSync(join(dir, aside()[0]), "utf8"), "taken by the first waiter", "the moved lock is left aside, not deleted");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- fix round 4 -------------------------------------------------------------------------------------------------

test("on Windows the home folder's path is found in its Git Bash, Cygwin and WSL forms too; on macOS without case", () => {
  const win = "C:\\Users\\Ada";
  for (const text of [
    "/c/Users/Ada/proj/eval.py", "pip install -r /c/Users/Ada/proj/requirements.txt", "file:///c/Users/Ada/data", "--config=/C/USERS/ADA/c.yaml",
    "/cygdrive/c/users/ada/x", "/mnt/c/Users/Ada", "PATH=/c/Users/Ada/bin:/usr/bin"
  ]) assert.equal(holdsHome(text, win, "win32"), true, text);
  for (const text of ["/c/Users/Adam/x", "/d/Users/Ada/x", "/mnt/d/users/ada", "/c/Users/Ada.bak"]) assert.equal(holdsHome(text, win, "win32"), false, text);
  assert.equal(holdsHome("/c/users/ada/x", "/home/ada", "linux"), false, "the drive forms are Windows' only");

  assert.equal(holdsHome("/users/ada/proj/x.py", "/Users/ada", "darwin"), true, "macOS ignores case");
  assert.equal(holdsHome("/users/adam/x", "/Users/ada", "darwin"), false);
});

test("a command word, a setup command or a file: URL holding the Git Bash form of the home folder's path is refused before anything runs", async () => {
  const p = project();
  try {
    const home = "C:\\Users\\Ada";
    const refused = [
      [{ command: ["python", "/c/Users/Ada/proj/eval.py"] }, /word 2 of the command/],
      [{ command: ["python", "eval.py", "--data", "file:///c/Users/Ada/data"] }, /word 4 of the command/],
      [{ setupCommand: "pip install -r /c/Users/Ada/proj/requirements.txt", environmentPath: ".venv" }, /the setup command/]
    ];
    for (const [options, what] of refused) {
      const exec = fakeExec({ git: REPO(p.root) });
      await assert.rejects(wrap(p, { home, platform: "win32", exec, ...options }), (err) => err instanceof RecordError && err.refusal === true
        && what.test(err.message) && /holds the path of your home folder/.test(err.message) && !err.message.includes("Ada"), JSON.stringify(options));
      assert.equal(exec.calls.length, 0, "nothing runs, not even git");
    }
    assert.deepEqual(readWork(p.workDir).runs, []);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("a home folder reached through a link is found by its real path too", (t) => {
  const real = realpathSync(mkdtempSync(join(tmpdir(), "a4e-home-")));
  const link = `${real}-link`;
  try {
    try {
      symlinkSync(real, link, "junction");
    } catch {
      t.skip("this system cannot make a link to a folder");
      return;
    }
    if (realpathSync(link) !== real) {
      t.skip("realpath does not resolve the link on this system");
      return;
    }
    assert.equal(holdsHome(join(real, "proj", "eval.py"), link), true, "the real path");
    assert.equal(holdsHome(join(link, "proj", "eval.py"), link), true, "the link's own path");
    assert.equal(withoutHome(`tool 1.0 at ${join(real, "bin")}`, link), `tool 1.0 at ${join("~", "bin")}`);
  } finally {
    rmSync(link, { recursive: true, force: true });
    rmSync(real, { recursive: true, force: true });
  }
});

test("withoutHome writes the home folder's path, in any of its forms, as ~", () => {
  const win = "C:\\Users\\Ada";
  for (const [text, want] of [
    ["pip 24.0 from C:\\Users\\Ada\\.venv\\lib\\pip (python 3.12)", "pip 24.0 from ~\\.venv\\lib\\pip (python 3.12)"],
    ["at c:/users/ada/bin and /c/Users/Ada/lib", "at ~/bin and ~/lib"],
    ["at /cygdrive/c/users/ada/x", "at ~/x"],
    ["at /mnt/c/Users/ADA", "at ~"],
    ["at /c/Users/Adam/x", "at /c/Users/Adam/x"]
  ]) assert.equal(withoutHome(text, win, "win32"), want, text);
  assert.equal(withoutHome("pip 24.0 from /home/ada/.venv/lib/pip (python 3.12)", "/home/ada", "linux"), "pip 24.0 from ~/.venv/lib/pip (python 3.12)");
  assert.equal(withoutHome("from /home/adam/x", "/home/ada", "linux"), "from /home/adam/x");
  assert.equal(withoutHome("from /x/y", "/", "linux"), "from /x/y", "a root home is never looked for");
});

test("the recorded runtime names no home folder: a version line holding its path has it as ~", async () => {
  const p = project();
  try {
    let n = 0;
    const onRun = () => p.file(`out/v${n++}.json`, "1\n");
    const pip = await wrap(p, { home: p.root, command: ["pip", "list"],
      exec: fakeExec({ onRun, versions: { pip: `pip 24.0 from ${p.root}/.venv/lib/site-packages/pip (python 3.12)` } }) });
    assert.equal(pip.record.observed.runtime, "pip 24.0 from ~/.venv/lib/site-packages/pip (python 3.12)");
    const bash = await wrap(p, { home: "C:\\Users\\Ada", platform: "win32", command: ["tool", "run"],
      exec: fakeExec({ onRun, versions: { tool: "tool 1.0 at /c/Users/Ada/bin" } }) });
    assert.equal(bash.record.observed.runtime, "tool 1.0 at ~/bin");
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("set-aside locks older than the stale limit are swept when the lock is taken; younger ones and other names stay", async () => {
  const p = project();
  try {
    const frozen = Date.now();
    const made = (name, ms) => {
      writeFileSync(join(p.workDir, name), "x");
      utimesSync(join(p.workDir, name), ms / 1000, ms / 1000);
      return name;
    };
    made(`${WRITE_LOCK}.0123456789ab.stale`, frozen);
    const young = made(`${WRITE_LOCK}.ba9876543210.stale`, frozen + WRITE_LOCK_STALE_MS);
    const other = made(`${WRITE_LOCK}.my-notes.stale`, frozen);
    const folder = `${WRITE_LOCK}.abcdefabcdef.stale`;
    mkdirSync(join(p.workDir, folder));
    const later = () => frozen + WRITE_LOCK_STALE_MS + 5_000; // the first is 25 s old, the second 5 s
    await wrap(p, { id: "treat-01", lock: { now: later }, exec: fakeExec({ onRun: () => p.file("out/a.json", "1\n") }) });
    assert.deepEqual(readdirSync(p.workDir).filter((n) => n.endsWith(".stale")).sort(), [folder, other, young].sort());
    assert.deepEqual(readWork(p.workDir).runs, ["treat-01"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("removeStaleLock puts nothing back when the set-aside lock is gone before it is read", () => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-lock-"));
  try {
    const lock = join(dir, WRITE_LOCK);
    writeFileSync(lock, "stale");
    // swept between the move and the read (one still there but unreadable is run-state.test.js's T6 test)
    const gone = () => {
      throw Object.assign(new Error("ENOENT: no such file or directory"), { code: "ENOENT" });
    };
    assert.equal(removeStaleLock(lock, "stale", { read: gone }), false);
    assert.equal(existsSync(lock), false, "no empty lock is put back to hold up the writers");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
