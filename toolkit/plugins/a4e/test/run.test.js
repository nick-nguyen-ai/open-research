// The live run wrapper: runs a command, observes what it can (command, code version, runtime, environment, times,
// exit code, the files it wrote under the watched paths) and writes a live run record (spec 5.4, B04, M41, M42, N12,
// N13, N36, N51, N52, N55). Every test but the last builds its project in a temp folder and runs a fake command
// (`exec`); the last runs the real a4e command on a real node script.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as checks from "../checks/a4e-checks.mjs";
import { defaultExec, loadPluginStandard } from "../lib/config.mjs";
import { initWork, readWork } from "../lib/work.mjs";
import { RecordError, RunExistsError, SafetyError, TooLargeError } from "../lib/record.mjs";
import { DIRTY_UNREBUILDABLE, quoteCommand, runAndRecord, runExec } from "../lib/run.mjs";
import { HELP, run } from "../bin/a4e.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const BIN = join(PLUGIN, "bin", "a4e.mjs");
const standard = await loadPluginStandard(PLUGIN);
const safety = standard.safety;
const KEY = ["sk", "ant", "api03", "Zq7Lm2Vx9TpR4wYb8NcK1hGd5FsJ3aUe6OiXt0Bn"].join("-");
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

// The git a fake exec answers with: null is no repository at all; otherwise { top, head, origin, status }.
const REPO = (root, extra = {}) => ({ top: root, head: HEAD, origin: "https://example.org/team/proj.git", status: "", ...extra });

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

function fakeGit(state, args) {
  if (state === null) throw failed("fatal: not a git repository (or any of the parent directories): .git", 128);
  const [sub, ...rest] = gitCommand(args);
  const out = (text) => ({ stdout: `${text}\n`, stderr: "" });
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
  if (sub === "status") return { stdout: state.status, stderr: "" };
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
    if (cmd === "git") return git === "real" ? defaultExec(cmd, args, options) : fakeGit(git, args);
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

test("the environment is recorded only whole: setup and path go together, and without a lock file a note says so", async () => {
  const p = project();
  try {
    let n = 0;
    const exec = fakeExec({ onRun: () => p.file(`out/s${n++}.json`, "{}\n") });
    await assert.rejects(wrap(p, { exec, setupCommand: "uv sync" }), (err) => err instanceof RecordError && /environment/.test(err.message));
    await assert.rejects(wrap(p, { exec, environmentPath: ".venv" }), RecordError);
    const { record, notes } = await wrap(p, { exec, setupCommand: "pip install pandas", environmentPath: ".venv" });
    assert.equal(record.observed.environment, undefined);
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

test("names that differ only in case are a collision, refused before copying", async () => {
  const p = project();
  try {
    const exec = fakeExec({ onRun: () => {
      p.file("out/a/Scores.json", "1\n");
      p.file("out/A/scores.json", "2\n");
    } });
    // On a file system that ignores case the two writes are one file, and there is nothing to refuse.
    const caseFolds = existsSync(join(p.root, "A4E.YAML")) || existsSync(join(p.workDir, "A4E.YAML"));
    if (caseFolds) return;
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

test("an output over 5 MB, or a data file over 200 KB not declared synthetic, throws TooLargeError and writes nothing", async () => {
  const p = project();
  try {
    await assert.rejects(wrap(p, { id: "treat-01", exec: fakeExec({ onRun: () => p.file("out/big.bin.json", "x".repeat(checks.MAX_FILE_BYTES + 1)) }) }),
      (err) => err instanceof TooLargeError && err.files[0].path === "out/big.bin.json");
    const csv = `a,b\n${"1,2\n".repeat(60000)}`;
    await assert.rejects(wrap(p, { id: "treat-02", exec: fakeExec({ onRun: () => p.file("out/data.csv", csv) }) }), TooLargeError);
    assert.deepEqual(listing(join(p.workDir, "evidence", "results")), []);
    p.file("a4e-run.yaml", "schema: a4e/run-input@1\nsynthetic: { generator: make.py }\n");
    const { record } = await wrap(p, { id: "treat-03", exec: fakeExec({ onRun: () => p.file("out/data.csv", `${csv}3,4\n`) }) });
    assert.deepEqual(record.observed.outputs.map((o) => o.path), ["results/treat-03/out/data.csv"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("outside a git repository the code is recorded as unrebuildable at the working folder; credentials leave the remote address", async () => {
  const p = project();
  try {
    let n = 0;
    const exec = fakeExec({ git: null, onRun: () => p.file(`out/s${n++}.json`, "{}\n") });
    const { record } = await wrap(p, { exec });
    assert.equal(record.observed.code.repository, p.root);
    assert.equal(record.observed.code.dirty, true);
    assert.match(record.observed.code.unrebuildable, /git repository/);
    assert.equal(checks.getValidator("run-record")(record), true);

    const noCommit = await wrap(p, { exec: fakeExec({ git: REPO(p.root, { head: null }), onRun: () => p.file("out/c.json", "{}\n") }) });
    assert.match(noCommit.record.observed.code.unrebuildable, /no commit/);
    assert.equal(noCommit.record.observed.code.dirty, true);

    const secret = await wrap(p, { exec: fakeExec({ git: REPO(p.root, { origin: "https://ada:hunter2@example.org/team/proj.git" }), onRun: () => p.file("out/d.json", "{}\n") }) });
    assert.equal(secret.record.observed.code.repository, "https://example.org/team/proj.git");

    const noOrigin = await wrap(p, { exec: fakeExec({ git: REPO(p.root, { origin: null }), onRun: () => p.file("out/e.json", "{}\n") }) });
    assert.equal(noOrigin.record.observed.code.repository, p.root);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});

test("an ssh origin is recorded as given; an origin or a watch path the scan flags refuses the run before it starts", async () => {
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

test("a dirty tree records unrebuildable", async () => {
  const p = project();
  try {
    const exec = fakeExec({ git: REPO(p.root, { status: " M eval.py\0" }), onRun: () => p.file("out/s.json", "{}\n") });
    const { record } = await wrap(p, { exec });
    assert.deepEqual(record.observed.code, { repository: "https://example.org/team/proj.git", commit: HEAD, dirty: true, unrebuildable: DIRTY_UNREBUILDABLE });
    assert.equal(DIRTY_UNREBUILDABLE, "dirty-tree capture is not available in this version");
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
    assert.deepEqual(clean.record.observed.code, { repository: p.root, commit: head, dirty: false });
    p.file("eval.py", "print(2)\n");
    const dirty = await wrap(p, { exec });
    assert.deepEqual(dirty.record.observed.code, { repository: p.root, commit: head, dirty: true, unrebuildable: DIRTY_UNREBUILDABLE });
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
    const ok = a4e("--work-dir", p.workDir, "--role", "other", "--watch", "out", "--", process.execPath, "make.mjs");
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /wrote out\/scores\.json/, "the command's own output is shown");
    assert.match(ok.stdout, /recorded run other-01 in evidence\/runs\/other-01\.yaml/);
    const record = yamlOf(p.workDir, "other-01");
    assert.equal(record.observed.exit_code, 0);
    assert.equal(record.supplied.environment_clean, true);
    assert.deepEqual(record.observed.outputs.map((o) => o.path), ["results/other-01/out/scores.json"]);
    assert.match(record.observed.runtime, /^node \d+\.\d+\.\d+$/);
    assert.equal(checks.getValidator("run-record")(record), true);

    const bad = a4e("--work-dir", p.workDir, "--role", "other", "--watch", "out", "--", process.execPath, "-e", "process.exit(3)");
    assert.equal(bad.status, 0, bad.stderr);
    assert.match(bad.stdout, /exit code 3/);
    assert.equal(yamlOf(p.workDir, "other-02").observed.exit_code, 3);

    const taken = a4e("--work-dir", p.workDir, "--role", "other", "--id", "other-01", "--watch", "out", "--", process.execPath, "make.mjs");
    assert.equal(taken.status, 1);
    assert.match(taken.stderr, /already exists/);
    assert.deepEqual(readWork(p.workDir).runs, ["other-01", "other-02"]);
  } finally {
    rmSync(p.root, { recursive: true, force: true });
  }
});
