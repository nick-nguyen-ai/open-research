// Skill evaluations (evals/): the EVAL_A4E_* variables, build-scaffold.mjs, eval.mjs and the case files.
// Nothing here runs the real claude or gh, or reads the real home folder: eval.mjs gets a stub `exec`, an
// injected platform, commit and date; the variables are passed as an `env` object or a child's environment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { a4eHome, defaultExec, ghCommand, readConfig, resolveHandle } from "../lib/config.mjs";
import { ScaffoldError, buildSetup, checkScaffolds, findCases, main as scaffoldMain, writeScaffolds } from "../evals/build-scaffold.mjs";
import { WSL2_MESSAGE, main as evalMain } from "../evals/eval.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const EVALS = join(PLUGIN, "evals");
const temp = (prefix = "a4e-evals-") => mkdtempSync(join(tmpdir(), prefix));

// The environment of a child process with every EVAL_A4E_* and A4E_HOME variable of the caller removed.
function cleanEnv(extra = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$)/i.test(k)));
  return { ...env, ...extra };
}

function sink() {
  let text = "";
  return { write: (s) => { text += s; return true; }, get text() { return text; } };
}

function writeFile(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

// ---------------------------------------------------------------- EVAL_A4E_* in lib/config.mjs

test("the A4E home is EVAL_A4E_HOME (resolved against the current folder), else .a4e under A4E_HOME, else under the user's home", () => {
  assert.equal(a4eHome({ env: { EVAL_A4E_HOME: ".eval-home", A4E_HOME: "/elsewhere" } }), resolve(".eval-home"));
  assert.equal(a4eHome({ env: { EVAL_A4E_HOME: "/abs/eval-home" } }), resolve("/abs/eval-home"));
  assert.equal(a4eHome({ env: { A4E_HOME: "/elsewhere" } }), join("/elsewhere", ".a4e"));
  assert.equal(a4eHome({ env: {} }), join(homedir(), ".a4e"));
  // An injected home (the tests' temp folder) wins over every variable.
  assert.equal(a4eHome({ home: "/injected", env: { EVAL_A4E_HOME: ".eval-home" } }), join("/injected", ".a4e"));
});

test("a4e config get reads .eval-home/config.json when EVAL_A4E_HOME is set, and A4E_HOME's .a4e otherwise", () => {
  const work = temp();
  try {
    writeFile(join(work, ".eval-home", "config.json"), JSON.stringify({ platform: "from-eval-home" }));
    writeFile(join(work, "home", ".a4e", "config.json"), JSON.stringify({ platform: "from-a4e-home" }));
    const a4e = (env) => spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), "config", "get"], { cwd: work, encoding: "utf8", env: cleanEnv(env) });
    const withEval = a4e({ EVAL_A4E_HOME: ".eval-home", A4E_HOME: join(work, "home") });
    assert.equal(withEval.status, 0, withEval.stderr);
    assert.equal(withEval.stdout, "platform: from-eval-home\n");
    const without = a4e({ A4E_HOME: join(work, "home") });
    assert.equal(without.status, 0, without.stderr);
    assert.equal(without.stdout, "platform: from-a4e-home\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("readConfig honours EVAL_A4E_HOME through the environment when no home is injected", async () => {
  const work = temp();
  const saved = process.env.EVAL_A4E_HOME;
  try {
    writeFile(join(work, "config.json"), JSON.stringify({ platform: "p" }));
    process.env.EVAL_A4E_HOME = work;
    assert.deepEqual(await readConfig(), { platform: "p" });
  } finally {
    if (saved === undefined) delete process.env.EVAL_A4E_HOME;
    else process.env.EVAL_A4E_HOME = saved;
    rmSync(work, { recursive: true, force: true });
  }
});

test("the handle comes from EVAL_A4E_HANDLE when set (no lookup), and from git config, then gh otherwise", async () => {
  const calls = [];
  const exec = async (cmd, args) => {
    calls.push([cmd, ...args].join(" "));
    if (cmd === "git") throw new Error("not set");
    return { stdout: "gh-login\n" };
  };
  assert.equal(await resolveHandle({ exec, env: { EVAL_A4E_HANDLE: "eval-author" } }), "eval-author");
  assert.deepEqual(calls, []);
  assert.equal(await resolveHandle({ flag: "flag-login", exec, env: { EVAL_A4E_HANDLE: "eval-author" } }), "flag-login");
  assert.equal(await resolveHandle({ exec, env: {} }), "gh-login");
  assert.deepEqual(calls, ["git config --get a4e.handle", "gh api user --jq .login"]);
});

test("gh is EVAL_A4E_GH (resolved against the current folder) when set, and the gh on the PATH otherwise", async () => {
  assert.equal(ghCommand({ EVAL_A4E_GH: ".eval-bin/gh" }), resolve(".eval-bin/gh"));
  assert.equal(ghCommand({}), "gh");
  const calls = [];
  const exec = async (cmd, args) => {
    calls.push(cmd);
    if (cmd === "git") throw new Error("not set");
    return { stdout: "stub-login\n" };
  };
  assert.equal(await resolveHandle({ exec, env: { EVAL_A4E_GH: ".eval-bin/gh" } }), "stub-login");
  assert.deepEqual(calls, ["git", resolve(".eval-bin/gh")]);
});

test("with EVAL_A4E_GIT_LOG set, every git command a4e runs is appended to that log", async () => {
  const work = temp();
  try {
    const log = join(work, ".eval-logs", "git-calls.log");
    await defaultExec("git", ["--version"], { env: cleanEnv({ EVAL_A4E_GIT_LOG: log }) });
    await defaultExec("git", ["--exec-path"], { env: cleanEnv({ EVAL_A4E_GIT_LOG: log }) });
    assert.equal(readFileSync(log, "utf8"), "git --version\ngit --exec-path\n");
    await defaultExec("git", ["--version"], { env: cleanEnv() });
    assert.equal(readFileSync(log, "utf8").split("\n").length, 3, "nothing is logged without the variable");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- build-scaffold.mjs

const BINARY = Buffer.from([0, 1, 2, 0xff, 0xfe, 13, 10, 13, 0x80, 0x7f]);

// A suite with one case `skill-a/case-a` whose input/ holds text (with CRLF and no final newline), binary, empty,
// nested, dot-folder and stub files, plus a git history.
function fixtureSuite({ history = true } = {}) {
  const evals = temp("a4e-suite-");
  const dir = join(evals, "skill-a", "case-a");
  writeFile(join(dir, "case.yaml"), "schema_version: \"1.1\"\nname: skill-a--case-a\n");
  const input = join(dir, "input");
  writeFile(join(input, "index.md"), "# Title\r\n\r\nNo final newline");
  writeFile(join(input, "data", "bytes.bin"), BINARY);
  writeFile(join(input, "data", "empty.txt"), "");
  writeFile(join(input, "deep", "a", "b", "c.json"), "{\"a\": 1}\n");
  writeFile(join(input, ".eval-home", "config.json"), "{}\n");
  writeFile(join(input, ".eval-bin", "gh"), "#!/usr/bin/env bash\necho stub\n");
  writeFile(join(input, "scripts", "run.sh"), "#!/usr/bin/env bash\necho run\n");
  writeFile(join(input, "with space.txt"), "spaced\n");
  if (history) {
    writeFile(join(input, "git-history.yaml"), [
      "commits:",
      "  - message: \"Add the draft\"",
      "    files: [index.md]",
      "  - message: \"Add the data, the author's way\"",
      "    files: [data/bytes.bin, \"with space.txt\"]",
      ""
    ].join("\n"));
  }
  return { evals, dir, input };
}

function inputFiles(input) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(relative(input, p).replaceAll("\\", "/"));
    }
  };
  walk(input);
  return out.filter((p) => p !== "git-history.yaml").sort();
}

test("findCases lists every folder holding a case.yaml, never inside input/, results/ or manual/", () => {
  const { evals } = fixtureSuite();
  try {
    writeFile(join(evals, "skill-a", "case-a", "input", "nested", "case.yaml"), "x: 1\n");
    writeFile(join(evals, "results", "r1", "case.yaml"), "x: 1\n");
    writeFile(join(evals, "manual", "x", "case.yaml"), "x: 1\n");
    writeFile(join(evals, "skill-b", "case-z", "case.yaml"), "name: skill-b--case-z\n");
    assert.deepEqual(findCases(evals).map((d) => relative(evals, d).replaceAll("\\", "/")), ["skill-a/case-a", "skill-b/case-z"]);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("setup.sh starts with the generated header and set -euo pipefail, embeds every input file as base64 and uses LF only", () => {
  const { evals, dir, input } = fixtureSuite();
  try {
    const script = buildSetup(dir);
    assert.ok(script.startsWith("#!/usr/bin/env bash\n# generated by build-scaffold.mjs; do not edit\n"), script.slice(0, 120));
    assert.match(script, /^set -euo pipefail$/m);
    assert.ok(!script.includes("\r"), "LF only");
    for (const file of inputFiles(input)) {
      const bytes = readFileSync(join(input, file));
      if (bytes.length > 0) assert.ok(script.includes(bytes.toString("base64").slice(0, 60)), `${file} is embedded`);
      assert.ok(script.includes(`'${file}'`), `${file} is named, quoted`);
    }
    assert.ok(!script.includes("git-history.yaml"), "the history file itself is not recreated");
    assert.match(script, /^git init -q$/m);
    assert.equal(buildSetup(dir), script, "deterministic");
    writeScaffolds(evals);
    assert.equal(readFileSync(join(dir, "setup.sh"), "utf8"), script);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("setup.sh run with bash in an empty folder recreates every input file byte for byte, with the git history", (t) => {
  if (process.platform === "win32") {
    t.skip("native Windows: `bash` may resolve to the WSL launcher, which has no fixture path mapping; CI on Linux runs this test");
    return;
  }
  const { evals, dir, input } = fixtureSuite();
  const work = temp("a4e-workspace-");
  try {
    writeScaffolds(evals);
    const r = spawnSync("bash", [join(dir, "setup.sh")], { cwd: work, encoding: "utf8", env: cleanEnv() });
    assert.equal(r.status, 0, r.stderr);
    for (const file of inputFiles(input)) {
      assert.ok(readFileSync(join(work, file)).equals(readFileSync(join(input, file))), `${file} is byte-identical`);
    }
    assert.ok(statSync(join(work, ".eval-bin", "gh")).mode & 0o100, ".eval-bin/gh is executable");
    assert.ok(statSync(join(work, "scripts", "run.sh")).mode & 0o100, "a #! file is executable");
    assert.equal(statSync(join(work, "index.md")).mode & 0o111, 0, "other files are not executable");
    assert.ok(!existsSync(join(work, "git-history.yaml")));
    const log = spawnSync("git", ["log", "--format=%s|%an", "main"], { cwd: work, encoding: "utf8" });
    assert.equal(log.stdout, "Add the data, the author's way|eval-author\nAdd the draft|eval-author\n");
    const tracked = spawnSync("git", ["ls-files"], { cwd: work, encoding: "utf8" }).stdout.split("\n").filter(Boolean).sort();
    assert.deepEqual(tracked, ["data/bytes.bin", "index.md", "with space.txt"]);
    const status = spawnSync("git", ["status", "--porcelain", "--untracked-files=all"], { cwd: work, encoding: "utf8" }).stdout;
    assert.ok(!status.includes(".eval-"), "the evaluation's own folders never show as untracked");
  } finally {
    rmSync(evals, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  }
});

test("--check passes on fresh scaffolds and fails after one input byte changes", () => {
  const { evals, input } = fixtureSuite();
  try {
    writeScaffolds(evals);
    const ok = { stdout: sink(), stderr: sink() };
    assert.equal(scaffoldMain(["--check"], { evalsDir: evals, ...ok }), 0, ok.stderr.text);
    const bytes = readFileSync(join(input, "data", "bytes.bin"));
    bytes[3] ^= 1;
    writeFileSync(join(input, "data", "bytes.bin"), bytes);
    assert.deepEqual(checkScaffolds(evals).map((p) => relative(evals, p).replaceAll("\\", "/")), ["skill-a/case-a/setup.sh"]);
    const bad = { stdout: sink(), stderr: sink() };
    assert.equal(scaffoldMain(["--check"], { evalsDir: evals, ...bad }), 1);
    assert.match(bad.stderr.text, /skill-a[\\/]case-a[\\/]setup\.sh/);
    assert.match(bad.stderr.text, /build-scaffold\.mjs/);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("--check fails when a case has no setup.sh; an unknown option exits 2", () => {
  const { evals } = fixtureSuite({ history: false });
  try {
    const io = { stdout: sink(), stderr: sink() };
    assert.equal(scaffoldMain(["--check"], { evalsDir: evals, ...io }), 1);
    assert.equal(scaffoldMain(["--nope"], { evalsDir: evals, stdout: sink(), stderr: sink() }), 2);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("build-scaffold refuses a fixture path with a quote or a newline, a history path with .., and a nested case file", () => {
  const cases = [
    ["a quote in a file name", (input) => writeFile(join(input, "it's.txt"), "x")],
    ["a .. path in git-history.yaml", (input) => writeFile(join(input, "git-history.yaml"), "commits:\n  - message: m\n    files: [../outside.txt]\n")],
    ["a history file that is not in input/", (input) => writeFile(join(input, "git-history.yaml"), "commits:\n  - message: m\n    files: [missing.txt]\n")],
    ["a case.yaml inside input/", (input) => writeFile(join(input, "sub", "case.yaml"), "x: 1\n")],
    ["a prompt.md inside input/", (input) => writeFile(join(input, "prompt.md"), "x\n")]
  ];
  if (process.platform !== "win32") {
    cases.push(["a newline in a file name", (input) => writeFile(join(input, "a\nb.txt"), "x")]);
    cases.push(["a double quote in a file name", (input) => writeFile(join(input, "a\"b.txt"), "x")]);
  }
  for (const [name, plant] of cases) {
    const { evals, dir, input } = fixtureSuite({ history: false });
    try {
      plant(input);
      assert.throws(() => buildSetup(dir), ScaffoldError, name);
    } finally {
      rmSync(evals, { recursive: true, force: true });
    }
  }
});

test("build-scaffold never runs a fixture file: a planted script stays inert", () => {
  const { evals, dir, input } = fixtureSuite({ history: false });
  try {
    const marker = join(evals, "ran.txt");
    writeFile(join(input, "setup.sh"), `#!/usr/bin/env bash\necho ran > '${marker.replaceAll("\\", "/")}'\n`);
    chmodSync(join(input, "setup.sh"), 0o755);
    writeScaffolds(evals);
    assert.ok(!existsSync(marker));
    assert.ok(buildSetup(dir).includes("base64 -d > 'setup.sh'"));
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- eval.mjs

// A stub for `claude plugin eval`: records the call and writes a result with the given per-case scores.
function stubClaude(cases, { exitCode = 0, write = true } = {}) {
  const calls = [];
  const exec = async (cmd, args, options) => {
    calls.push({ cmd, args, options });
    const json = args[args.indexOf("--json") + 1];
    if (write) {
      writeFileSync(json, JSON.stringify({
        schemaVersion: 1,
        cases: cases.map(([name, score, runs = 3, delta]) => ({
          name,
          aggregates: { score, passRate: score, ...(delta === undefined ? {} : { delta }) },
          arms: { with: Array.from({ length: runs }, () => ({ score, error: null })) }
        })),
        aggregates: { overallScore: 0 }
      }));
    }
    return { code: exitCode };
  };
  exec.calls = calls;
  return exec;
}

function evalSuite() {
  const { evals } = fixtureSuite({ history: false });
  writeFile(join(evals, "skill-a", "case-b", "case.yaml"), "name: skill-a--case-b\n");
  writeFile(join(evals, "skill-a", "case-b", "input", "x.txt"), "x\n");
  writeScaffolds(evals);
  const attempts = join(evals, "attempts.csv");
  writeFileSync(attempts, "date,plugin_version,git_commit,skill,case,runs,score,passed,ablation_delta\n");
  return { evals, attempts };
}

const evalOptions = (evals, attempts, exec) => ({
  platform: "linux", exec, evalsDir: evals, attemptsFile: attempts, repoRoot: evals,
  now: new Date("2026-12-03T10:00:00Z"), gitCommit: () => "abc1234", pluginVersion: "2026.12.4",
  stdout: sink(), stderr: sink()
});

test("eval.mjs builds the claude invocation as an argument array with --scaffold, --no-publish, --trust-plugin and the --allow-tools list", async () => {
  const { evals, attempts } = evalSuite();
  try {
    const exec = stubClaude([["skill-a--case-a", 1], ["skill-a--case-b", 1]]);
    const opts = evalOptions(evals, attempts, exec);
    assert.equal(await evalMain(["skill-a"], opts), 0, opts.stderr.text);
    assert.equal(exec.calls.length, 1);
    const { cmd, args } = exec.calls[0];
    assert.equal(cmd, "claude");
    const json = args[args.indexOf("--json") + 1];
    assert.ok(json.endsWith("result.json"));
    assert.deepEqual(args, [
      "plugin", "eval", "toolkit/plugins/a4e", "--case", "skill-a--*", "--scaffold",
      "--no-publish", "--json", json, "--ablation", "none", "--trust-plugin",
      "--allow-tools", "Read", "Write", "Edit", "Glob", "Grep", "Agent", "Bash(node:*)", "Bash(git:*)", "Bash(gh:*)"
    ]);
    assert.ok(!existsSync(dirname(json)), "the temp result folder is removed");
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("eval.mjs passes one case, --runs and --ablation with-without through", async () => {
  const { evals, attempts } = evalSuite();
  try {
    const exec = stubClaude([["skill-a--case-b", 1, 2, 0.25]]);
    const opts = evalOptions(evals, attempts, exec);
    assert.equal(await evalMain(["skill-a", "case-b", "--runs", "2", "--ablation", "with-without"], opts), 0, opts.stderr.text);
    const { args } = exec.calls[0];
    assert.equal(args[args.indexOf("--case") + 1], "skill-a--case-b");
    assert.equal(args[args.indexOf("--runs") + 1], "2");
    assert.equal(args[args.indexOf("--ablation") + 1], "with-without");
    assert.equal(readFileSync(attempts, "utf8").split("\n")[1], "2026-12-03,2026.12.4,abc1234,skill-a,case-b,2,1,true,0.25");
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("eval.mjs appends one row per case to attempts.csv, prints the table and exits 1 when a case scores 0.5", async () => {
  const { evals, attempts } = evalSuite();
  try {
    const exec = stubClaude([["skill-a--case-a", 1], ["skill-a--case-b", 0.5]], { exitCode: 1 });
    const opts = evalOptions(evals, attempts, exec);
    assert.equal(await evalMain(["skill-a"], opts), 1);
    const lines = readFileSync(attempts, "utf8").split("\n");
    assert.deepEqual(lines, [
      "date,plugin_version,git_commit,skill,case,runs,score,passed,ablation_delta",
      "2026-12-03,2026.12.4,abc1234,skill-a,case-a,3,1,true,",
      "2026-12-03,2026.12.4,abc1234,skill-a,case-b,3,0.5,false,",
      ""
    ]);
    assert.match(opts.stdout.text, /case-a\s+3\s+1\b/);
    assert.match(opts.stdout.text, /case-b\s+3\s+0\.5\b/);
    // A second attempt is appended, never replacing the failed one (N48).
    const again = stubClaude([["skill-a--case-b", 1]]);
    assert.equal(await evalMain(["skill-a", "case-b"], evalOptions(evals, attempts, again)), 0);
    assert.equal(readFileSync(attempts, "utf8").split("\n").length, 5);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("on native Windows eval.mjs refuses with the WSL2 message and runs nothing", async () => {
  const { evals, attempts } = evalSuite();
  try {
    const exec = stubClaude([["skill-a--case-a", 1]]);
    const opts = { ...evalOptions(evals, attempts, exec), platform: "win32" };
    assert.equal(await evalMain(["skill-a"], opts), 2);
    assert.equal(WSL2_MESSAGE, "claude plugin eval needs a sandbox; run this under WSL2");
    assert.match(opts.stderr.text, /claude plugin eval needs a sandbox; run this under WSL2/);
    assert.equal(exec.calls.length, 0);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("eval.mjs runs nothing when a setup.sh is stale, the skill or case is unknown, or an option is bad", async () => {
  const { evals, attempts } = evalSuite();
  try {
    for (const argv of [[], ["no-such-skill"], ["skill-a", "no-such-case"], ["skill-a", "--runs", "0"], ["skill-a", "--ablation", "both"], ["Skill*"], ["skill-a", "--nope"]]) {
      const exec = stubClaude([["skill-a--case-a", 1]]);
      const opts = evalOptions(evals, attempts, exec);
      assert.equal(await evalMain(argv, opts), 2, JSON.stringify(argv));
      assert.equal(exec.calls.length, 0, JSON.stringify(argv));
    }
    writeFileSync(join(evals, "skill-a", "case-a", "input", "index.md"), "changed");
    const exec = stubClaude([["skill-a--case-a", 1]]);
    const opts = evalOptions(evals, attempts, exec);
    assert.equal(await evalMain(["skill-a"], opts), 2);
    assert.match(opts.stderr.text, /build-scaffold\.mjs/);
    assert.equal(exec.calls.length, 0);
    assert.equal(readFileSync(attempts, "utf8").split("\n").length, 2, "no row is written");
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("eval.mjs exits 2 with one line when claude cannot start, and writes no row", async () => {
  const { evals, attempts } = evalSuite();
  try {
    const exec = async () => { throw Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" }); };
    const opts = evalOptions(evals, attempts, exec);
    assert.equal(await evalMain(["skill-a"], opts), 2);
    assert.equal(opts.stderr.text, "eval: could not run claude plugin eval: claude was not found on the PATH; install Claude Code at the version in compat.json\n");
    assert.equal(readFileSync(attempts, "utf8").split("\n").length, 2);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("eval.mjs exits 2 with one line when a fixture is refused by build-scaffold, and runs nothing", async () => {
  const { evals, attempts } = evalSuite();
  try {
    writeFile(join(evals, "skill-a", "case-a", "input", "it's.txt"), "x");
    const exec = stubClaude([["skill-a--case-a", 1]]);
    const opts = evalOptions(evals, attempts, exec);
    assert.equal(await evalMain(["skill-a"], opts), 2);
    assert.match(opts.stderr.text, /^eval: .*it's\.txt.*rename it\n$/);
    assert.equal(exec.calls.length, 0);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("eval.mjs exits 2 and writes no row when claude leaves no readable result", async () => {
  const { evals, attempts } = evalSuite();
  try {
    const exec = stubClaude([], { exitCode: 2, write: false });
    const opts = evalOptions(evals, attempts, exec);
    assert.equal(await evalMain(["skill-a"], opts), 2);
    assert.match(opts.stderr.text, /no result/);
    assert.equal(readFileSync(attempts, "utf8").split("\n").length, 2);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- the committed suite

function graderFiles(caseDir) {
  const dir = join(caseDir, "graders");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => {
    const text = readFileSync(join(dir, f), "utf8");
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
    return { name: f.slice(0, -3), front: m ? parseYaml(m[1]) ?? {} : {}, body: m ? m[2].trim() : text.trim() };
  });
}

const GRADER_TYPES = new Set(["llm", "regex", "tool_used", "tool_order", "file_exists"]);

test("every case.yaml under evals/ has schema_version, name, execution.prompt, max_turns and timeout_seconds, and an outcome grader of type llm", () => {
  const cases = findCases(EVALS);
  assert.ok(cases.length >= 1, "at least the probe case exists");
  for (const dir of cases) {
    const where = relative(EVALS, dir).replaceAll("\\", "/");
    const doc = parseYaml(readFileSync(join(dir, "case.yaml"), "utf8"));
    assert.equal(typeof doc.schema_version, "string", `${where}: schema_version`);
    assert.equal(doc.name, where.replace("/", "--"), `${where}: name is <skill>--<case>`);
    assert.ok(typeof doc.execution?.prompt === "string" && doc.execution.prompt.trim() !== "", `${where}: execution.prompt`);
    assert.ok(Number.isInteger(doc.execution.max_turns), `${where}: execution.max_turns`);
    assert.ok(Number.isInteger(doc.execution.timeout_seconds), `${where}: execution.timeout_seconds`);
    assert.equal(doc.context?.scaffold_script, "setup.sh", `${where}: context.scaffold_script`);
    for (const key of Object.keys(doc.execution.env ?? {})) assert.match(key, /^EVAL_A4E_[A-Z0-9_]+$/, `${where}: env ${key}`);
    const graders = [...(doc.graders ?? []), ...graderFiles(dir).map((g) => ({ name: g.name, ...g.front }))];
    const outcome = graders.find((g) => g.name === "outcome");
    assert.ok(outcome && outcome.type === "llm", `${where}: an outcome grader of type llm`);
    for (const g of graders) assert.ok(GRADER_TYPES.has(g.type), `${where}: grader ${g.name} has a built-in type (${g.type})`);
    assert.doesNotMatch(doc.execution.prompt, /grader/i, `${where}: the prompt never mentions graders`);
  }
});

test("every committed setup.sh is what build-scaffold.mjs writes from its input/ folder", () => {
  assert.deepEqual(checkScaffolds(EVALS), []);
});

test("attempts.csv starts with the attempts header", () => {
  assert.equal(readFileSync(join(EVALS, "attempts.csv"), "utf8").split("\n")[0], "date,plugin_version,git_commit,skill,case,runs,score,passed,ablation_delta");
});
