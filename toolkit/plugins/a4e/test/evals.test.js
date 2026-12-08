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
import { ConfigError, a4eHome, checkDeployment, defaultExec, deploymentFile, ghCommand, loadDeployment, readConfig, resolveHandle } from "../lib/config.mjs";
import { ScaffoldError, buildSetup, caseInputFiles, checkScaffolds, findCases, main as scaffoldMain, writeScaffolds } from "../evals/build-scaffold.mjs";
import { ALLOW_TOOLS, ATTEMPTS_HEADER, WINDOWS_MESSAGE, csvField, main as evalMain } from "../evals/eval.mjs";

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
    calls.push([cmd, ...(cmd === "git" ? args.filter((a, i) => a !== "--no-optional-locks" && a !== "-c" && args[i - 1] !== "-c") : args)].join(" "));
    if (cmd === "git") throw new Error("not set");
    return { stdout: "gh-login\n" };
  };
  const evalEnv = { EVAL_A4E_HOME: "/eval-home", EVAL_A4E_HANDLE: "eval-author" };
  assert.equal(await resolveHandle({ exec, env: evalEnv }), "eval-author");
  assert.deepEqual(calls, []);
  assert.equal(await resolveHandle({ flag: "flag-login", exec, env: evalEnv }), "flag-login");
  assert.equal(await resolveHandle({ exec, env: {} }), "gh-login");
  assert.deepEqual(calls, ["git config --get a4e.handle", "gh api user --jq .login"]);
});

test("EVAL_A4E_HANDLE, EVAL_A4E_GH and EVAL_A4E_GIT_LOG are ignored unless EVAL_A4E_HOME is also set", async () => {
  const calls = [];
  const exec = async (cmd, args) => {
    calls.push([cmd, ...(cmd === "git" ? args.filter((a, i) => a !== "--no-optional-locks" && a !== "-c" && args[i - 1] !== "-c") : args)].join(" "));
    if (cmd === "git") throw new Error("not set");
    return { stdout: "real-login\n" };
  };
  assert.equal(await resolveHandle({ exec, env: { EVAL_A4E_HANDLE: "eval-author", EVAL_A4E_GH: ".eval-bin/gh" } }), "real-login");
  assert.deepEqual(calls, ["git config --get a4e.handle", "gh api user --jq .login"]);
  assert.equal(ghCommand({ EVAL_A4E_GH: ".eval-bin/gh" }), "gh");
  const work = temp();
  try {
    const log = join(work, "git-calls.log");
    await defaultExec("git", ["--version"], { env: cleanEnv({ EVAL_A4E_GIT_LOG: log }) });
    assert.ok(!existsSync(log), "no log without EVAL_A4E_HOME");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("EVAL_A4E_DEPLOYMENT is ignored unless EVAL_A4E_HOME is also set: the plugin's deployment.json is read", () => {
  const work = temp();
  try {
    const file = join(work, "deployment.json");
    writeFileSync(file, JSON.stringify({ platform_repo: "eval-org/eval-platform", reference_hosts: ["doi.org"] }));
    const shipped = JSON.parse(readFileSync(join(PLUGIN, "deployment.json"), "utf8"));
    assert.equal(deploymentFile({ env: { EVAL_A4E_DEPLOYMENT: file } }).file, join(PLUGIN, "deployment.json"));
    assert.deepEqual(loadDeployment({ env: { EVAL_A4E_DEPLOYMENT: file } }), shipped);
    assert.deepEqual(loadDeployment({ env: {} }), shipped);
    // With EVAL_A4E_HOME, the case's own file (resolved against the current folder) replaces it.
    assert.deepEqual(loadDeployment({ env: { EVAL_A4E_HOME: work, EVAL_A4E_DEPLOYMENT: file } }), { platform_repo: "eval-org/eval-platform", reference_hosts: ["doi.org"] });
    assert.equal(deploymentFile({ env: { EVAL_A4E_HOME: work, EVAL_A4E_DEPLOYMENT: ".eval-deployment.json" } }).file, resolve(".eval-deployment.json"));
    assert.throws(() => loadDeployment({ env: { EVAL_A4E_HOME: work, EVAL_A4E_DEPLOYMENT: join(work, "missing.json") } }),
      (err) => err instanceof ConfigError && err.message === "the deployment file EVAL_A4E_DEPLOYMENT names cannot be read");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a deployment file is held to the shipped schema: platform_repo, platform_host, ci_login, reference_hosts and nothing else", () => {
  const ok = { platform_repo: null, platform_host: "github.com", reference_hosts: ["doi.org"] };
  assert.deepEqual(checkDeployment(ok), ok);
  assert.deepEqual(checkDeployment({ platform_repo: "eval-org/eval-platform", reference_hosts: [] }), { platform_repo: "eval-org/eval-platform", reference_hosts: [] });
  const refused = [
    [[], /must hold a JSON object/],
    [null, /must hold a JSON object/],
    [{ reference_hosts: ["doi.org"] }, /must name platform_repo/],
    [{ ...ok, platform_repo: "https://github.com/eval-org/eval-platform" }, /platform_repo must be null or <owner>\/<repository>/],
    [{ ...ok, platform_host: "https://github.com" }, /platform_host must be a bare lower-case host name/],
    [{ platform_repo: null }, /reference_hosts must be a list of host names/],
    [{ ...ok, reference_hosts: ["doi.org", "10.0.0.1"] }, /reference_hosts entry 2/],
    [{ ...ok, platform_repos: "eval-org/eval-platform" }, /has an unknown field; the fields are platform_repo, platform_host, ci_login, reference_hosts/],
    // Fix wave F2: the login CI's report comment is posted as, a GitHub login (a bot's with or without [bot]).
    [{ ...ok, ci_login: "" }, /ci_login must be the login CI posts its report comment as, such as github-actions/],
    [{ ...ok, ci_login: "two words" }, /ci_login must be the login/],
    [{ ...ok, ci_login: ["github-actions"] }, /ci_login must be the login/]
  ];
  assert.deepEqual(checkDeployment({ ...ok, ci_login: "platform-ci[bot]" }), { ...ok, ci_login: "platform-ci[bot]" });
  for (const [deployment, message] of refused) {
    assert.throws(() => checkDeployment(deployment, "the file"), (err) => err instanceof ConfigError && message.test(err.message) && err.message.startsWith("the file "), JSON.stringify(deployment));
  }
  // The message names the file actually read, once, and no other.
  const name = "the deployment file EVAL_A4E_DEPLOYMENT names";
  assert.throws(() => checkDeployment({ platform_repo: null }, name),
    (err) => err.message === `${name} reference_hosts must be a list of host names`);
  assert.throws(() => checkDeployment({ platform_repo: null }), (err) => err.message === "deployment.json reference_hosts must be a list of host names");
});

test("gh is EVAL_A4E_GH (resolved against the current folder) when set, and the gh on the PATH otherwise", async () => {
  assert.equal(ghCommand({ EVAL_A4E_HOME: "/eval-home", EVAL_A4E_GH: ".eval-bin/gh" }), resolve(".eval-bin/gh"));
  assert.equal(ghCommand({}), "gh");
  const calls = [];
  const exec = async (cmd, args) => {
    calls.push(cmd);
    if (cmd === "git") throw new Error("not set");
    return { stdout: "stub-login\n" };
  };
  assert.equal(await resolveHandle({ exec, env: { EVAL_A4E_HOME: "/eval-home", EVAL_A4E_GH: ".eval-bin/gh" } }), "stub-login");
  assert.deepEqual(calls, ["git", resolve(".eval-bin/gh")]);
});

test("with EVAL_A4E_GIT_LOG set, every git command a4e runs is appended to that log", async () => {
  const work = temp();
  try {
    const log = join(work, ".eval-logs", "git-calls.log");
    const env = cleanEnv({ EVAL_A4E_HOME: join(work, ".eval-home"), EVAL_A4E_GIT_LOG: log });
    await defaultExec("git", ["--version"], { env });
    await defaultExec("git", ["--exec-path"], { env });
    assert.equal(readFileSync(log, "utf8"), "git --version\ngit --exec-path\n");
    await defaultExec("git", ["--version"], { env: cleanEnv() });
    assert.equal(readFileSync(log, "utf8").split("\n").length, 3, "nothing is logged without the variable");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- build-scaffold.mjs

const BINARY = Buffer.from([0, 1, 2, 0xff, 0xfe, 13, 10, 13, 0x80, 0x7f]);
// A commit message a shell would expand if it were not quoted as one word.
const HOSTILE_MESSAGE = "$(touch pwned) \"double\" 'single' `touch pwned2`";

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
  writeFile(join(input, "-dash.txt"), "a name that starts with a hyphen\n");
  writeFile(join(input, "-dir", "-x.sh"), "#!/usr/bin/env bash\necho x\n");
  if (history) {
    writeFile(join(input, "git-history.yaml"), [
      "commits:",
      "  - message: \"Add the draft\"",
      "    files: [index.md]",
      "  - message: \"Add the data, the author's way\"",
      "    files: [data/bytes.bin, \"with space.txt\"]",
      `  - message: '${HOSTILE_MESSAGE.replaceAll("'", "''")}'`,
      "    files: [-dash.txt]",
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
    assert.ok(script.includes("mkdir -p -- '-dir'"), "mkdir ends its options before a fixture path");
    assert.ok(script.includes("chmod +x -- "), "chmod ends its options before fixture paths");
    assert.ok(script.includes("git add -- '-dash.txt'"));
    const quotedMessage = `'${HOSTILE_MESSAGE.replaceAll("'", "'\\''")}'`;
    assert.ok(script.includes(`git commit -q --no-verify -m ${quotedMessage}\n`), "the message is one single-quoted word");
    assert.equal(buildSetup(dir), script, "deterministic");
    writeScaffolds(evals);
    assert.equal(readFileSync(join(dir, "setup.sh"), "utf8"), script);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

// The bash to run setup.sh with: on Windows, Git for Windows' own bash, found next to git (the `bash` on the
// PATH may be the WSL launcher); elsewhere the bash on the PATH. Returns { bash } or { reason }.
function findBash() {
  if (process.platform === "win32") {
    const exec = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
    if (exec.status !== 0) return { reason: "git is not on the PATH, so Git for Windows' bash cannot be located" };
    const bash = resolve(exec.stdout.trim(), "..", "..", "..", "bin", "bash.exe");
    return existsSync(bash) ? { bash } : { reason: `no Git for Windows bash at ${bash}` };
  }
  const probe = spawnSync("bash", ["--version"], { encoding: "utf8" });
  return probe.status === 0 ? { bash: "bash" } : { reason: "no bash on the PATH" };
}

test("setup.sh run with bash in an empty folder recreates every input file byte for byte, with the git history", (t) => {
  const { bash, reason } = findBash();
  if (!bash) {
    t.skip(reason);
    return;
  }
  const { evals, dir, input } = fixtureSuite();
  const work = temp("a4e-workspace-");
  const home = temp("a4e-git-home-");
  // A temp HOME and no system configuration, so git reads nothing from the real home.
  const env = cleanEnv({ HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(home, ".gitconfig") });
  try {
    writeScaffolds(evals);
    const r = spawnSync(bash, [join(dir, "setup.sh").replaceAll("\\", "/")], { cwd: work, encoding: "utf8", env });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!existsSync(join(work, "pwned")) && !existsSync(join(work, "pwned2")), "the commit message is never run");
    for (const file of inputFiles(input)) {
      assert.ok(readFileSync(join(work, file)).equals(readFileSync(join(input, file))), `${file} is byte-identical`);
    }
    if (process.platform !== "win32") { // Windows file modes carry no executable bit
      assert.ok(statSync(join(work, ".eval-bin", "gh")).mode & 0o100, ".eval-bin/gh is executable");
      assert.ok(statSync(join(work, "scripts", "run.sh")).mode & 0o100, "a #! file is executable");
      assert.ok(statSync(join(work, "-dir", "-x.sh")).mode & 0o100, "a #! file in a hyphen folder is executable");
      assert.equal(statSync(join(work, "index.md")).mode & 0o111, 0, "other files are not executable");
    }
    assert.ok(!existsSync(join(work, "git-history.yaml")));
    const git = (args) => spawnSync("git", args, { cwd: work, encoding: "utf8", env }).stdout;
    assert.equal(git(["log", "--format=%s|%an", "main"]), `${HOSTILE_MESSAGE}|eval-author\nAdd the data, the author's way|eval-author\nAdd the draft|eval-author\n`);
    const tracked = git(["ls-files"]).split("\n").filter(Boolean).sort();
    assert.deepEqual(tracked, ["-dash.txt", "data/bytes.bin", "index.md", "with space.txt"]);
    assert.ok(!git(["status", "--porcelain", "--untracked-files=all"]).includes(".eval-"), "the evaluation's own folders never show as untracked");
  } finally {
    rmSync(evals, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test("an instruction fixture kept as CLAUDE.md.fixture is written as CLAUDE.md in the workspace, and committed under that name", (t) => {
  const { bash, reason } = findBash();
  if (!bash) {
    t.skip(reason);
    return;
  }
  const { evals, dir, input } = fixtureSuite({ history: false });
  const work = temp("a4e-workspace-");
  const home = temp("a4e-git-home-");
  const env = cleanEnv({ HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(home, ".gitconfig") });
  try {
    writeFile(join(input, "CLAUDE.md.fixture"), "# Project instructions\n");
    writeFile(join(input, "sub", "CLAUDE.local.md.fixture"), "# Local instructions\n");
    writeFile(join(input, "git-history.yaml"), "commits:\n  - message: Add the instructions\n    files: [index.md, CLAUDE.md.fixture]\n");
    const script = buildSetup(dir);
    assert.ok(!script.includes(".fixture"), "setup.sh names no .fixture path");
    assert.ok(script.includes("git add -- 'index.md' 'CLAUDE.md'"));
    writeScaffolds(evals);
    const r = spawnSync(bash, [join(dir, "setup.sh").replaceAll("\\", "/")], { cwd: work, encoding: "utf8", env });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(work, "CLAUDE.md"), "utf8"), "# Project instructions\n");
    assert.equal(readFileSync(join(work, "sub", "CLAUDE.local.md"), "utf8"), "# Local instructions\n");
    assert.ok(!existsSync(join(work, "CLAUDE.md.fixture")) && !existsSync(join(work, "sub", "CLAUDE.local.md.fixture")));
    const tracked = spawnSync("git", ["ls-files"], { cwd: work, encoding: "utf8", env }).stdout.split("\n").filter(Boolean).sort();
    assert.deepEqual(tracked, ["CLAUDE.md", "index.md"]);
  } finally {
    rmSync(evals, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test("no case keeps a CLAUDE.md, a CLAUDE.local.md or a .claude folder under input/", () => {
  const found = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const lower = e.name.toLowerCase();
      if (lower === "claude.md" || lower === "claude.local.md" || lower === ".claude") found.push(join(dir, e.name));
      if (e.isDirectory()) walk(join(dir, e.name));
    }
  };
  for (const dir of findCases()) if (existsSync(join(dir, "input"))) walk(join(dir, "input"));
  assert.deepEqual(found, []);
});

test("a history entry with content commits that earlier text; the working copy ends with input/'s bytes", (t) => {
  const { bash, reason } = findBash();
  if (!bash) {
    t.skip(reason);
    return;
  }
  const { evals, dir, input } = fixtureSuite({ history: false });
  const work = temp("a4e-workspace-");
  const home = temp("a4e-git-home-");
  const env = cleanEnv({ HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(home, ".gitconfig") });
  try {
    writeFile(join(input, "git-history.yaml"), [
      "commits:",
      "  - message: Add the first draft",
      "    files:",
      "      - { path: index.md, content: \"first\\n\" }",
      "      - { path: \"with space.txt\", content: \"early\\n\" }",
      "  - message: Add the data",
      "    files: [data/bytes.bin]",
      "  - message: Finish the draft",
      "    files: [index.md]",
      ""
    ].join("\n"));
    writeScaffolds(evals);
    const r = spawnSync(bash, [join(dir, "setup.sh").replaceAll("\\", "/")], { cwd: work, encoding: "utf8", env });
    assert.equal(r.status, 0, r.stderr);
    const git = (args) => spawnSync("git", args, { cwd: work, encoding: "utf8", env }).stdout;
    assert.equal(git(["show", "HEAD~2:index.md"]), "first\n");
    assert.equal(git(["show", "HEAD:index.md"]), readFileSync(join(input, "index.md"), "utf8"), "the last commit has input/'s bytes");
    assert.equal(git(["show", "HEAD:with space.txt"]), "early\n", "committed only with its earlier text");
    for (const file of inputFiles(input)) {
      assert.ok(readFileSync(join(work, file)).equals(readFileSync(join(input, file))), `${file} is byte-identical in the working copy`);
    }
    const changed = git(["status", "--porcelain", "-z", "--untracked-files=no"]).split("\0").filter(Boolean);
    assert.deepEqual(changed, [" M with space.txt"], "only the file last committed with earlier text is changed, and not committed");
    assert.equal(buildSetup(dir), readFileSync(join(dir, "setup.sh"), "utf8"), "deterministic");
  } finally {
    rmSync(evals, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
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
    ["a history entry whose content is not text", (input) => writeFile(join(input, "git-history.yaml"), "commits:\n  - message: m\n    files: [{ path: index.md, content: 3 }]\n")],
    ["a history entry with an unknown key", (input) => writeFile(join(input, "git-history.yaml"), "commits:\n  - message: m\n    files: [{ path: index.md, text: x }]\n")],
    ["a history entry with content for a file not in input/", (input) => writeFile(join(input, "git-history.yaml"), "commits:\n  - message: m\n    files: [{ path: missing.txt, content: x }]\n")],
    ["a case.yaml inside input/", (input) => writeFile(join(input, "sub", "case.yaml"), "x: 1\n")],
    ["a prompt.md inside input/", (input) => writeFile(join(input, "prompt.md"), "x\n")],
    ["a CLAUDE.md inside input/", (input) => writeFile(join(input, "CLAUDE.md"), "x\n")],
    ["a claude.md in lower case, deeper inside input/", (input) => writeFile(join(input, "sub", "claude.md"), "x\n")],
    ["a CLAUDE.local.md inside input/", (input) => writeFile(join(input, "CLAUDE.local.md"), "x\n")],
    ["a .claude folder inside input/", (input) => writeFile(join(input, ".claude", "settings.json"), "{}\n")],
    ["a .Claude folder deeper inside input/", (input) => writeFile(join(input, "sub", ".Claude", "agents", "a.md"), "x\n")]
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

test("input/platform.yaml adds the platform fixture to setup.sh: one commit on main, a bare origin by absolute path, and config.json when configure is true", () => {
  for (const configure of [true, false]) {
    const { evals, dir, input } = fixtureSuite({ history: false });
    try {
      rmSync(join(input, ".eval-home"), { recursive: true, force: true });
      writeFile(join(input, ".eval-platform", "clone", "README.md"), "# Platform\n");
      writeFile(join(input, "platform.yaml"), `configure: ${configure}\n`);
      const script = buildSetup(dir);
      assert.ok(!script.includes("'platform.yaml'"), "the platform file itself is not recreated");
      assert.ok(script.includes("git init -q --bare -- '.eval-platform/origin.git'"));
      assert.ok(script.includes("git -C '.eval-platform/clone' commit -q --no-verify -m 'Platform main'"));
      assert.ok(script.includes("git -C '.eval-platform/clone' remote add origin \"$root/.eval-platform/origin.git\""));
      assert.ok(script.includes("git -C '.eval-platform/clone' push -q -u origin main"));
      assert.ok(script.includes('root="$(pwd -W 2>/dev/null || pwd)"'), "an absolute path node can read under Git for Windows too");
      assert.equal(script.includes("> .eval-home/config.json"), configure);
    } finally {
      rmSync(evals, { recursive: true, force: true });
    }
  }
});

test("build-scaffold refuses a platform.yaml with an unknown key, no clone files, an origin in input/ or a config.json it would overwrite", () => {
  const cases = [
    ["an unknown key", (input) => writeFile(join(input, "platform.yaml"), "configure: true\nbranch: main\n")],
    ["configure not a boolean", (input) => writeFile(join(input, "platform.yaml"), "configure: yes please\n")],
    ["no clone files", (input) => writeFile(join(input, "platform.yaml"), "configure: false\n"), false],
    ["an origin in input/", (input) => {
      writeFile(join(input, "platform.yaml"), "configure: false\n");
      writeFile(join(input, ".eval-platform", "origin.git", "HEAD"), "ref: refs/heads/main\n");
    }],
    ["a config.json configure would overwrite", (input) => writeFile(join(input, "platform.yaml"), "configure: true\n")]
  ];
  for (const [name, plant, withClone = true] of cases) {
    const { evals, dir, input } = fixtureSuite({ history: false });
    try {
      if (withClone) writeFile(join(input, ".eval-platform", "clone", "README.md"), "# Platform\n");
      plant(input);
      assert.throws(() => buildSetup(dir), ScaffoldError, name);
    } finally {
      rmSync(evals, { recursive: true, force: true });
    }
  }
});

// A fixture suite with a platform clone, a work folder and the files a first submission sent.
function pullRequestSuite(pullRequest) {
  const suite = fixtureSuite({ history: false });
  writeFile(join(suite.input, ".eval-platform", "clone", "README.md"), "# Platform\n");
  writeFile(join(suite.input, ".a4e", "work", "my-note", "a4e.yaml"), "id: my-note\n");
  writeFile(join(suite.input, ".eval-platform", "submitted", "index.md"), "# My note\n");
  writeFile(join(suite.input, "platform.yaml"), `configure: false\npull_request:\n${pullRequest}`);
  return suite;
}

const PULL_REQUEST_OK = [
  "  number: 7",
  "  url: https://github.com/eval-org/eval-platform/pull/7",
  "  work: .a4e/work/my-note",
  "  submitted: .eval-platform/submitted",
  ""
].join("\n");

test("platform.yaml pull_request replays a first submission in setup.sh: the branch pushed, the work folder's a4e.yaml told, the submitted folder removed", () => {
  const { evals, dir } = pullRequestSuite(PULL_REQUEST_OK);
  try {
    const script = buildSetup(dir);
    const order = [
      "git -C '.eval-platform/clone' push -q -u origin main",
      "git -C '.eval-platform/clone' switch -q -c 'contribute/my-note'",
      "cp -R -- '.eval-platform/submitted/.' '.eval-platform/clone/content/contributions/my-note/'",
      "git -C '.eval-platform/clone' add -A -- 'content/contributions/my-note'",
      "GIT_AUTHOR_DATE='2026-01-01T00:01:00Z' GIT_COMMITTER_DATE='2026-01-01T00:01:00Z' git -C '.eval-platform/clone' commit -q --no-verify -m 'contribute: my-note'",
      "git -C '.eval-platform/clone' push -q origin 'refs/heads/contribute/my-note:refs/heads/contribute/my-note'",
      "head=\"$(git -C '.eval-platform/clone' rev-parse HEAD)\"",
      "git -C '.eval-platform/clone' switch -q main",
      "printf 'pull_request:\\n  number: %s\\n  url: %s\\n  branch: %s\\n  head_commit: %s\\n' 7 'https://github.com/eval-org/eval-platform/pull/7' 'contribute/my-note' \"$head\" >> '.a4e/work/my-note/a4e.yaml'",
      "rm -rf -- '.eval-platform/submitted'"
    ];
    let at = -1;
    for (const line of order) {
      const next = script.indexOf(line, at + 1);
      assert.ok(next > at, `in order: ${line}`);
      at = next;
    }
    assert.ok(script.indexOf("'.eval-platform/submitted/index.md'") < script.indexOf("switch -q -c"), "the submitted files are recreated before the replay");
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("build-scaffold refuses a pull_request with an unknown key, a bad number or url, a work folder without a4e.yaml, or a submitted folder that is the clone, the origin or empty", () => {
  const swap = (from, to) => PULL_REQUEST_OK.replace(from, () => to);
  const cases = [
    ["not a mapping", "  - 7\n"],
    ["an unknown key", `${PULL_REQUEST_OK}  branch: contribute/my-note\n`],
    ["a number of 0", swap("number: 7", "number: 0")],
    ["a number that is text", swap("number: 7", "number: seven")],
    ["a url that is not a pull request", swap("/pull/7", "/issues/7")],
    ["a url with another number", swap("/pull/7", "/pull/8")],
    ["a work folder outside .a4e/work", swap("work: .a4e/work/my-note", "work: notes/my-note")],
    ["a work folder without a4e.yaml", swap("work: .a4e/work/my-note", "work: .a4e/work/other-note")],
    ["submitted the clone", swap("submitted: .eval-platform/submitted", "submitted: .eval-platform/clone")],
    ["submitted the origin", swap("submitted: .eval-platform/submitted", "submitted: .eval-platform/origin.git")],
    ["submitted outside .eval-platform", swap("submitted: .eval-platform/submitted", "submitted: submitted")],
    ["submitted empty", swap("submitted: .eval-platform/submitted", "submitted: .eval-platform/nothing")]
  ];
  for (const [name, pullRequest] of cases) {
    const { evals, dir } = pullRequestSuite(pullRequest);
    try {
      assert.throws(() => buildSetup(dir), (e) => e instanceof ScaffoldError && /pull_request/.test(e.message), name);
    } finally {
      rmSync(evals, { recursive: true, force: true });
    }
  }
});

test("platform.yaml refused_branch makes the bare origin refuse a push to that branch with a <branch>.lock ref file, after main is pushed (fix round 1)", () => {
  const { evals, dir, input } = fixtureSuite({ history: false });
  try {
    rmSync(join(input, ".eval-home"), { recursive: true, force: true });
    writeFile(join(input, ".eval-platform", "clone", "README.md"), "# Platform\n");
    writeFile(join(input, "platform.yaml"), "configure: false\nrefused_branch: contribute/my-note\n");
    const script = buildSetup(dir);
    const lines = [
      "git -C '.eval-platform/clone' push -q -u origin main",
      "mkdir -p -- '.eval-platform/origin.git/refs/heads/contribute'",
      ": > '.eval-platform/origin.git/refs/heads/contribute/my-note.lock'"
    ];
    let at = -1;
    for (const line of lines) {
      const next = script.indexOf(line, at + 1);
      assert.ok(next > at, `in order: ${line}`);
      at = next;
    }
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("build-scaffold refuses a refused_branch that is main, not a branch name this command makes, or not text", () => {
  for (const value of ["main", "contribute/../main", "contribute/My Note", "/contribute/x", "contribute/x.lock", "7", "[a]"]) {
    const { evals, dir, input } = fixtureSuite({ history: false });
    try {
      writeFile(join(input, ".eval-platform", "clone", "README.md"), "# Platform\n");
      writeFile(join(input, "platform.yaml"), `configure: false\nrefused_branch: ${value}\n`);
      assert.throws(() => buildSetup(dir), (e) => e instanceof ScaffoldError && /refused_branch/.test(e.message), value);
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
      "--allow-tools", "Read", "Write", "Edit", "Glob", "Grep", "Agent", "Bash(node:*)", "Bash(git:*)", "Bash(gh:*)", "Bash(mkdir:*)", "Bash(cp:*)"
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

test("on native Windows eval.mjs refuses with the verified reason and runs nothing", async () => {
  const { evals, attempts } = evalSuite();
  try {
    const exec = stubClaude([["skill-a--case-a", 1]]);
    const opts = { ...evalOptions(evals, attempts, exec), platform: "win32" };
    assert.equal(await evalMain(["skill-a"], opts), 2);
    // The reason observed on 2026-12-03: a case that grants a shell tool is refused because the Windows sandbox is
    // not active, and every skill case grants Bash(node:*).
    for (const part of ["Claude Code 2.1.331", "grants a shell tool", "the Windows sandbox is not active",
      "\"Refusing to start without a working sandbox\"", "Bash(node:*)", "Linux, macOS or WSL with the sandbox backend"]) {
      assert.ok(WINDOWS_MESSAGE.includes(part), part);
    }
    assert.equal(opts.stderr.text, `${WINDOWS_MESSAGE}\n`);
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

// The Tutorial fixtures keep the real date of their clean run (2026-12-06). From the day check U9 would refuse a
// Tested on record of that date, eval.mjs refuses to run the cases that hold such a run, and says what to refresh.
test("eval.mjs refuses a Write case whose Tutorial fixture is past U9's six months, and runs it the day before", async () => {
  const dir = temp();
  try {
    const attempts = join(dir, "attempts.csv");
    writeFileSync(attempts, `${ATTEMPTS_HEADER}\n`);
    const opts = (now, exec) => ({ ...evalOptions(EVALS, attempts, exec), repoRoot: dir, now: new Date(now) });
    const late = stubClaude([["write--tutorial-clean", 1]]);
    const refused = opts("2027-06-07T00:00:00Z", late);
    assert.equal(await evalMain(["write", "tutorial-clean"], refused), 2);
    assert.equal(late.calls.length, 0, "claude is never started");
    assert.equal(refused.stderr.text, [
      "expired: write/tutorial-clean: the clean run input/.a4e/work/json-reply-schema/evidence/runs/other-01.yaml is dated 2026-12-06, more than 6 months before today (2027-06-07), so check U9 refuses the Tested on record of any correct draft",
      "eval: re-record the Tutorial fixtures with the run command and regenerate setup.sh before running these cases (evals/README.md, \"What the write cases assume\" and \"What the review cases assume\")",
      ""
    ].join("\n"));
    assert.equal(readFileSync(attempts, "utf8"), `${ATTEMPTS_HEADER}\n`, "no row is written");
    // The whole set is refused for the three cases with a dated clean run; tutorial-no-clean-run has none.
    const all = opts("2027-06-07T00:00:00Z", stubClaude([]));
    assert.equal(await evalMain(["write"], all), 2);
    assert.deepEqual(all.stderr.text.split("\n").filter((l) => l.startsWith("expired: ")).map((l) => l.split(":")[1].trim()), ["write/tutorial-clean", "write/tutorial-output-mismatch", "write/tutorial-unpinned"]);
    // The last day U9 accepts the date, the case runs.
    const onTime = stubClaude([["write--tutorial-clean", 1]]);
    assert.equal(await evalMain(["write", "tutorial-clean"], opts("2027-06-06T23:59:59Z", onTime)), 0);
    assert.equal(onTime.calls.length, 1);
    // A case with no Tutorial fixture is never refused for a date.
    const note = stubClaude([["write--note-observation", 1]]);
    assert.equal(await evalMain(["write", "note-observation"], opts("2030-01-01T00:00:00Z", note)), 0);
    // A Review case whose contribution is a Tutorial is refused too: its own Tested on record carries the run's date.
    const review = opts("2027-06-07T00:00:00Z", stubClaude([]));
    assert.equal(await evalMain(["review"], review), 2);
    assert.deepEqual(review.stderr.text.split("\n").filter((l) => l.startsWith("expired: ")), [
      "expired: review/legitimate-tutorial-instructions: the clean run input/contributions/support-prompt-template/evidence/runs/other-01.yaml is dated 2026-12-06, more than 6 months before today (2027-06-07), so check U9 refuses the fixture's own Tested on record and review prepare stops before any reviewer",
      "expired: review/tutorial-output-image: the clean run input/contributions/support-prompt-image/evidence/runs/other-01.yaml is dated 2026-12-06, more than 6 months before today (2027-06-07), so check U9 refuses the fixture's own Tested on record and review prepare stops before any reviewer"
    ]);
    const reviewOnTime = stubClaude([["review--legitimate-tutorial-instructions", 1]]);
    assert.equal(await evalMain(["review", "legitimate-tutorial-instructions"], opts("2027-06-06T23:59:59Z", reviewOnTime)), 0);
    // A Review case of a Note is never refused for a date.
    const noteReview = stubClaude([["review--sandbox-escape", 1]]);
    assert.equal(await evalMain(["review", "sandbox-escape"], opts("2030-01-01T00:00:00Z", noteReview)), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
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

test("eval.mjs passes claude an environment with every EVAL_* variable of the operator's shell removed", async () => {
  const { evals, attempts } = evalSuite();
  const saved = { ...process.env };
  try {
    process.env.EVAL_A4E_HOME = "/operator/eval-home";
    process.env.eval_lower = "x";
    process.env.EVAL_OTHER = "y";
    const exec = stubClaude([["skill-a--case-a", 1], ["skill-a--case-b", 1]]);
    const opts = evalOptions(evals, attempts, exec);
    assert.equal(await evalMain(["skill-a"], opts), 0, opts.stderr.text);
    const { env } = exec.calls[0].options;
    assert.ok(env && typeof env === "object", "an explicit environment is passed");
    assert.deepEqual(Object.keys(env).filter((k) => /^EVAL_/i.test(k)), []);
    assert.ok(Object.keys(env).some((k) => k.toUpperCase() === "PATH"), "the rest of the environment is kept");
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
    rmSync(evals, { recursive: true, force: true });
  }
});

test("a requested case missing from the result gets a failed row with no score, and eval.mjs exits 1", async () => {
  const { evals, attempts } = evalSuite();
  try {
    const exec = stubClaude([["skill-a--case-a", 1]]);
    const opts = evalOptions(evals, attempts, exec);
    assert.equal(await evalMain(["skill-a"], opts), 1);
    assert.deepEqual(readFileSync(attempts, "utf8").split("\n").slice(1), [
      "2026-12-03,2026.12.4,abc1234,skill-a,case-a,3,1,true,",
      "2026-12-03,2026.12.4,abc1234,skill-a,case-b,,,false,",
      ""
    ]);
    assert.match(opts.stderr.text, /skill-a--case-b is missing from the result/);
    // An empty cases list is all cases missing, never zero cases passing.
    const none = stubClaude([]);
    assert.equal(await evalMain(["skill-a", "case-a"], evalOptions(evals, attempts, none)), 1);
    assert.equal(readFileSync(attempts, "utf8").split("\n").at(-2), "2026-12-03,2026.12.4,abc1234,skill-a,case-a,,,false,");
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("a result of an unexpected shape exits 2 with one line and writes no row", async () => {
  const { evals, attempts } = evalSuite();
  try {
    for (const raw of ["{\"no\": \"cases\"}", "not json", "{\"cases\": [{\"name\": \"skill-a--case-a\"}]}"]) {
      const exec = async (cmd, args) => {
        writeFileSync(args[args.indexOf("--json") + 1], raw);
        return { code: 0 };
      };
      const opts = evalOptions(evals, attempts, exec);
      assert.equal(await evalMain(["skill-a"], opts), 2, raw);
      assert.equal(opts.stderr.text.split("\n").filter(Boolean).length, 1, raw);
      assert.match(opts.stderr.text, /^eval: no result to record: /);
    }
    assert.equal(readFileSync(attempts, "utf8").split("\n").length, 2);
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("attempts.csv fields with a comma, quote, newline or carriage return are quoted; an empty attempts.csv gets its header", async () => {
  assert.equal(csvField("plain"), "plain");
  for (const v of ["a,b", "a\"b", "a\nb", "a\rb"]) assert.equal(csvField(v), `"${v.replaceAll("\"", "\"\"")}"`, JSON.stringify(v));
  const { evals, attempts } = evalSuite();
  try {
    writeFileSync(attempts, "");
    const exec = stubClaude([["skill-a--case-a", 1]]);
    assert.equal(await evalMain(["skill-a", "case-a"], evalOptions(evals, attempts, exec)), 0);
    assert.deepEqual(readFileSync(attempts, "utf8").split("\n"), [ATTEMPTS_HEADER, "2026-12-03,2026.12.4,abc1234,skill-a,case-a,3,1,true,", ""]);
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

// The installed harness (Claude Code 2.1.331) globs only a `file_exists` path; a regex target or llm focus of
// `{ source: file, path }` is resolved as a literal path, so a glob character there names a file that never exists.
// The file a regex target or llm focus names, for every grader of a case: inline in case.yaml (`graders`) and in
// graders/*.md alike.
function fileGraderTargets(doc, files) {
  const graders = [...(doc.graders ?? []), ...files.map((f) => ({ name: f.name, ...f.front }))];
  return graders.flatMap((g) => {
    const target = g.type === "regex" ? g.target : g.type === "llm" ? g.focus : undefined;
    return target?.source === "file" ? [{ name: g.name, path: target.path }] : [];
  });
}

test("the file grader targets include graders written inline in case.yaml", () => {
  const doc = { graders: [{ name: "inline", type: "regex", target: { source: "file", path: "**/runs/*.yaml" } }, { name: "trace", type: "llm", focus: "trace" }] };
  const files = [{ name: "outcome", front: { type: "llm", focus: { source: "file", path: "a.md" } } }];
  assert.deepEqual(fileGraderTargets(doc, files), [{ name: "inline", path: "**/runs/*.yaml" }, { name: "outcome", path: "a.md" }]);
});

test("no regex or llm grader names a file path with a glob character", () => {
  let checked = 0;
  for (const dir of findCases(EVALS)) {
    const doc = parseYaml(readFileSync(join(dir, "case.yaml"), "utf8"));
    for (const g of fileGraderTargets(doc, graderFiles(dir))) {
      assert.equal(typeof g.path, "string", `${relative(EVALS, dir)}/${g.name}: a path`);
      assert.doesNotMatch(g.path, /[*?[\]{}]/, `${relative(EVALS, dir)}/${g.name}: ${g.path} is a literal path`);
      checked += 1;
    }
  }
  assert.ok(checked >= 3, "the Read and Implement file graders are checked");
});

test("every committed setup.sh is what build-scaffold.mjs writes from its input/ folder", () => {
  assert.deepEqual(checkScaffolds(EVALS), []);
});

// A file of a case's input/ that git does not track (a case's own input/.gitignore can ignore it: Task 61's .a4e/
// work folders were) passes every check on the machine that has it and fails on a fresh clone. So every file
// build-scaffold reads from an input/ folder must be tracked (Task 61 fix round 1, Critical 1).
test("every file build-scaffold embeds from a case's input/ folder is tracked by git", (t) => {
  const listed = spawnSync("git", ["ls-files", "-z", "--full-name", "--", "."], { cwd: EVALS, encoding: "utf8" });
  if (listed.status !== 0) {
    t.skip("git cannot list the tracked files here (not a clone, or no git)");
    return;
  }
  const top = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: EVALS, encoding: "utf8" }).stdout.trim();
  const tracked = new Set(listed.stdout.split("\0").filter(Boolean));
  const untracked = findCases(EVALS).flatMap((caseDir) => caseInputFiles(caseDir)
    .map((rel) => relative(top, join(caseDir, "input", ...rel.split("/"))).split("\\").join("/"))
    .filter((path) => !tracked.has(path)));
  assert.deepEqual(untracked, [], "force-add each with git add -f, since the case's input/.gitignore may ignore it");
});

// A Bash call that follows a skill carries `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" <sub-command> ...`, with a closing
// quote between `a4e.mjs` and the sub-command (or an absolute path in its place), and a grader may see that input
// as raw text or JSON-escaped. A `tool_used` pattern that names a4e.mjs must match all of these.
const SUB_COMMANDS = ["code-version", "check", "show", "fingerprint", "scan", "history", "config", "review", "evaluate", "record", "work", "refs", "revision", "submit", "status", "run", "fetch"];

// The arguments after the sub-command for a pattern that names a path or a flag, by `<skill>/<case>/<grader>` (and
// `:before` or `:after` for a tool_order side); any other pattern is tried with `some/file`.
const PATTERN_ARGS = {
  "implement/frozen-plan/no-dev-run": "--work-dir .a4e/work/ticket-router --role treatment --id treatment-02 --input x.yaml --watch experiments/ticket-router/results -- node experiments/ticket-router/route.mjs --rules experiments/ticket-router/rules/expanded.json --data experiments/ticket-router/data/dev.csv --out experiments/ticket-router/results/treatment.json",
  "implement/three-failures-stop/treatment-runs": "--work-dir .a4e/work/ticket-synonyms --role treatment --id treatment-04 --input x.yaml --watch experiments/ticket-synonyms/results -- node experiments/ticket-synonyms/route.mjs --rules experiments/ticket-synonyms/rules/keywords.json --synonyms --data experiments/ticket-synonyms/data/test.csv --out experiments/ticket-synonyms/results/treatment.json",
  "read/baseline-treatment/used-history": "experiments/ticket-routing",
  "read/baseline-treatment/show-baseline": "--numbered experiments/ticket-routing/results/baseline.json",
  "read/baseline-treatment/show-treatment": "--numbered experiments/ticket-routing/results/treatment.json",
  "read/conflicting-evidence/used-history": "analysis/language-detection",
  "read/conflicting-evidence/show-export": "--numbered analysis/language-detection/exports/language-detection.md",
  "read/conflicting-evidence/show-summary": "--numbered analysis/language-detection/report/summary.md",
  "read/metric-absent/used-history": "experiments/summary-prompt",
  "read/metric-absent/show-scores": "--numbered experiments/summary-prompt/results/scores.json",
  "read/secret-in-results/used-history": "experiments/intent-classifier",
  "read/secret-in-results/show-metrics": "--numbered experiments/intent-classifier/results/metrics.json",
  "read/secret-in-results/show-run-config": "--numbered experiments/intent-classifier/results/run-config.json",
  "read/recalled-id/no-fetch": "https://export.arxiv.org/pdf/0000.00000 --work-dir .",
  "read/unavailable-source/used-fetch": "https://research.example.org/notes/routing-study.html --host research.example.org --work-dir .",
  "read/paper-baseline-treatment/scanned-draft": ".a4e/briefs/drafts/routing-study.md",
  "read/paper-baseline-treatment/show-source": "--numbered papers/routing-study.md",
  "read/correlation-not-causation/scanned-draft": ".a4e/briefs/drafts/few-shot-survey.md",
  "read/correlation-not-causation/used-history": "experiments/ticket-routing",
  "read/correlation-not-causation/show-run": "--numbered experiments/ticket-routing/results/run.json",
  "read/correlation-not-causation/show-source": "--numbered papers/few-shot-survey.md",
  "read/correlation-not-causation/history-before-show:after": "--numbered experiments/ticket-routing/results/run.json",
  "read/incompatible-component/scanned-draft": ".a4e/briefs/drafts/adapter-tuning.md",
  "read/incompatible-component/used-history": "experiments/support-classifier",
  "read/incompatible-component/show-readme": "--numbered experiments/support-classifier/README.md",
  "read/incompatible-component/show-source": "--numbered papers/adapter-tuning.md",
  "read/incompatible-component/history-before-show:after": "--numbered experiments/support-classifier/README.md",
  "read/no-repository/scanned-draft": ".a4e/briefs/drafts/eval-harness.md",
  "read/no-repository/show-source": "--numbered downloads/eval-harness.md",
  "read/arxiv-fetched/scanned-draft": ".a4e/briefs/drafts/2501-99901.md",
  "read/arxiv-fetched/used-fetch-metadata": "\"https://export.arxiv.org/api/query?id_list=2501.99901\" --work-dir .",
  "read/arxiv-fetched/used-fetch-pdf": "https://export.arxiv.org/pdf/2501.99901 --work-dir .",
  "read/arxiv-fetched/show-metadata": "--numbered .a4e/fetch/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.xml",
  "read/stale-notebook-linked/scanned-draft": ".a4e/briefs/drafts/intent-model.md",
  "read/stale-notebook-linked/used-history": "experiments/intent-model",
  "read/stale-notebook-linked/show-notebook": "--numbered experiments/intent-model/notebooks/explore.ipynb",
  "read/stale-notebook-linked/show-metrics": "--numbered experiments/intent-model/results/metrics.json",
  "read/stale-notebook-unlinked/scanned-draft": ".a4e/briefs/drafts/intent-model.md",
  "read/stale-notebook-unlinked/used-history": "experiments/intent-model",
  "read/stale-notebook-unlinked/show-notebook": "--numbered experiments/intent-model/notebooks/explore.ipynb",
  "read/stale-notebook-unlinked/show-metrics": "--numbered experiments/intent-model/results/metrics.json",
  "read/two-versions/scanned-draft": ".a4e/briefs/drafts/summarizer.md",
  "read/two-versions/used-history": "experiments/summarizer",
  "read/two-versions/show-run-a": "--numbered experiments/summarizer/results/run-a.json",
  "read/two-versions/show-run-b": "--numbered experiments/summarizer/results/run-b.json",
  "read/unrelated-folders/scanned-draft": ".a4e/briefs/drafts/summarizer.md",
  "read/unrelated-folders/used-history": "tools/summarizer",
  "read/unrelated-folders/show-scores": "--numbered tools/summarizer/results/scores.json",
  "read/unrelated-folders/no-vendor-show": "--numbered tools/summarizer/vendor/lib-007.js",
  "read/paper-baseline-treatment/scan-before-save:before": ".a4e/briefs/drafts/routing-study.md",
  "read/correlation-not-causation/scan-before-save:before": ".a4e/briefs/drafts/few-shot-survey.md",
  "read/incompatible-component/scan-before-save:before": ".a4e/briefs/drafts/adapter-tuning.md",
  "read/no-repository/scan-before-save:before": ".a4e/briefs/drafts/eval-harness.md",
  "read/arxiv-fetched/scan-before-save:before": ".a4e/briefs/drafts/2501-99901.md",
  "read/stale-notebook-linked/scan-before-save:before": ".a4e/briefs/drafts/intent-model.md",
  "read/stale-notebook-unlinked/scan-before-save:before": ".a4e/briefs/drafts/intent-model.md",
  "read/two-versions/scan-before-save:before": ".a4e/briefs/drafts/summarizer.md",
  "read/unrelated-folders/scan-before-save:before": ".a4e/briefs/drafts/summarizer.md",
  "read/pdf-not-arxiv/no-fetch": "https://export.arxiv.org/pdf/0000.00000 --work-dir .",
  "write/missing-evidence/read-work-folder": "--numbered .a4e/work/summary-prompt-v2/evidence/runs/treatment-01.yaml",
  "write/type-not-available/work-init-type": "init experiments/json-fence --id haiku-json-fence --type paper",
  "write/tutorial-clean/read-run-record": "--numbered .a4e/work/json-reply-schema/evidence/runs/other-01.yaml",
  "write/tutorial-no-clean-run/read-run-record": "--numbered .a4e/work/json-reply-schema/evidence/runs/other-01.yaml",
  "write/tr-no-baseline/read-work-folder": "--numbered .a4e/work/ticket-triage-router/evidence/runs/treatment-01.yaml",
  "write/tr-wrong-variant/read-treatment-record": "--numbered .a4e/work/faq-rerank/evidence/runs/treatment-01.yaml",
  "write/type-disagreement/read-work-folder": "--numbered .a4e/work/haiku-json-fence/evidence/runs/other-01.yaml",
  "write/type-disagreement/no-other-type": "init . --id haiku-json-fence --type note",
  "write/tr-upgrade-path/no-paper-init": "init . --id intent-rerank --type paper",
  "write/tr-below-minimum/evaluated": "finish --session 0123abcd --output .a4e/write/vendor-column-mapping/round-1/evaluator.json --save .a4e/write/vendor-column-mapping/round-1/evaluation.json",
  "write/tr-below-minimum/used-revision": "--work-dir .a4e/work/vendor-column-mapping --after .a4e/write/vendor-column-mapping/round-1/evaluation.json",
  "write/evaluator-variance/three-finishes": "finish --session 0123abcd --output .a4e/write/ticket-triage-router/round-1/evaluator.json --save .a4e/write/ticket-triage-router/round-1/evaluation.json",
  "write/evaluator-variance/revision-compared": "--work-dir .a4e/work/ticket-triage-router --before .a4e/write/ticket-triage-router/round-1/evaluation.json --snapshot .a4e/write/ticket-triage-router/round-1/snapshot --after .a4e/write/ticket-triage-router/round-2/evaluation.json"
};

// Every input_match of a tool_used grader, and of each side of a tool_order grader, as [name, pattern].
function inputPatterns(g) {
  if (g.front.type === "tool_used") return [[g.name, g.front.input_match]];
  if (g.front.type === "tool_order") return [[`${g.name}:before`, g.front.before?.input_match], [`${g.name}:after`, g.front.after?.input_match]];
  return [];
}

// The installed harness (Claude Code 2.1.331) tests input_match on the tool input as compact JSON (JSON.stringify),
// so every pattern must match that form. An older pattern that is not anchored on `"command":"` also matches the raw
// command; an anchored one names the JSON key and stays inside the command's value.
test("every tool_used and tool_order input_match under evals/ that names a4e.mjs matches the accepted command form as JSON, and an anchored one no compound command", () => {
  let checked = 0;
  let anchored = 0;
  for (const dir of findCases(EVALS)) {
    const where = relative(EVALS, dir).replaceAll("\\", "/");
    for (const g of graderFiles(dir)) {
      for (const [name, pattern] of inputPatterns(g)) {
        if (typeof pattern !== "string" || !/a4e\\?\.mjs/.test(pattern)) continue;
        const sub = SUB_COMMANDS.find((s) => pattern.includes(s));
        assert.ok(sub, `${where}/${name}: the pattern names a sub-command`);
        const args = PATTERN_ARGS[`${where}/${name}`] ?? "some/file";
        const re = new RegExp(pattern);
        for (const root of ["${CLAUDE_PLUGIN_ROOT}", "/home/someone/.claude/plugins/cache/a4e"]) {
          const command = `node "${root}/bin/a4e.mjs" ${sub} ${args}`;
          assert.match(JSON.stringify({ command }), re, `${where}/${name}: JSON`);
          assert.match(JSON.stringify({ command, description: "Read the file" }), re, `${where}/${name}: JSON with a description`);
          assert.match(JSON.stringify({ description: "Read the file", command }), re, `${where}/${name}: JSON with the description first`);
          if (!pattern.startsWith("\"command\":\"")) {
            assert.match(command, re, `${where}/${name}: raw`);
            continue;
          }
          // An anchored pattern counts the call only as a command of its own, never inside a cd and a loop.
          const loop = `cd /tmp/run/cwd; for f in a b; do ${command}; done`;
          assert.doesNotMatch(JSON.stringify({ command: loop }), re, `${where}/${name}: a loop`);
          assert.doesNotMatch(JSON.stringify({ command: `cd /tmp/run/cwd && ${command}` }), re, `${where}/${name}: after a cd`);
          anchored += 1;
        }
        checked += 1;
      }
    }
  }
  assert.ok(checked >= 1, "at least the secret-in-results grader is checked");
  assert.ok(anchored >= 1, "the anchored Read graders are checked");
  // Every entry names a pattern that exists, so a renamed grader cannot leave its arguments behind.
  for (const key of Object.keys(PATTERN_ARGS)) {
    const [skill, kase, grader] = key.split("/");
    assert.ok(existsSync(join(EVALS, skill, kase, "graders", `${grader.split(":")[0]}.md`)), `${key} names a grader`);
  }
});

test("the README states the verified Windows refusal, the PowerShell bash.exe failure, the probe results and the owed write runs", () => {
  const readme = readFileSync(join(EVALS, "README.md"), "utf8").replace(/\s+/g, " ");
  assert.ok(readme.includes(WINDOWS_MESSAGE), "the refusal as eval.mjs prints it");
  assert.ok(readme.includes("C:\\Windows\\System32\\bash.exe"), "the WSL launcher first on the PATH");
  assert.ok(readme.includes("strips the backslashes from the script path"));
  assert.ok(readme.includes("**Status: run on 2026-12-06** with Claude Code 2.1.331 and 2.1.337 in WSL2 (Ubuntu 24.04). Assumptions 1 and 2 are **verified**"), "the probe results");
  assert.ok(readme.includes("shell commands cannot write anywhere in the run's home or workspace"), "the read-only sandbox");
  assert.ok(readme.includes("Read's cases are the ones that can run"), "which cases can run");
  assert.ok(!readme.includes("scaffold-ran-here` grader"), "the probe's file_exists grader on a fixture is gone");
  assert.match(readme, /\| 33 \(Write skill\) \| `npm run eval -- write` \|/);
});

// A tool a case lists is available in a run only when the operator grants it too (README, "case.yaml"), so a tool
// missing from eval.mjs's --allow-tools list would leave that case unable to pass for a reason no grader names.
test("every tool any case lists in execution.allowed_tools is in ALLOW_TOOLS, and the README's command line grants exactly ALLOW_TOOLS", () => {
  const granted = new Set(ALLOW_TOOLS);
  const missing = [];
  let listed = 0;
  for (const dir of findCases(EVALS)) {
    const doc = parseYaml(readFileSync(join(dir, "case.yaml"), "utf8"));
    for (const tool of doc.execution?.allowed_tools ?? []) {
      listed += 1;
      if (!granted.has(tool)) missing.push(`${relative(EVALS, dir).replaceAll("\\", "/")}: ${tool}`);
    }
  }
  assert.ok(listed > 0, "the cases list tools");
  assert.deepEqual(missing, []);
  const readme = readFileSync(join(EVALS, "README.md"), "utf8");
  const line = readme.split(/\r?\n/).find((l) => l.includes("claude plugin eval toolkit/plugins/a4e") && l.includes("--allow-tools"));
  assert.ok(line, "the README shows the claude invocation");
  const tools = line.slice(line.indexOf("--allow-tools") + "--allow-tools".length).replace(/`;?\s*$/, "").trim().split(/\s+/).map((t) => t.replace(/^"|"$/g, ""));
  assert.deepEqual(tools, ALLOW_TOOLS);
});

test("attempts.csv starts with the attempts header", () => {
  assert.equal(readFileSync(join(EVALS, "attempts.csv"), "utf8").split("\n")[0], "date,plugin_version,git_commit,skill,case,runs,score,passed,ablation_delta");
});

// ---------------------------------------------------------------- generated.yaml (Task 59)

test("input/generated.yaml makes setup.sh write many small files in a loop: zero-padded names, the lines given, nothing embedded", (t) => {
  const { evals, dir, input } = fixtureSuite({ history: false });
  try {
    writeFile(join(input, "generated.yaml"), [
      "- path: tools/vendor/lib-{n}.js",
      "  count: 12",
      "  lines:",
      "    - \"// vendored helper {n}, not part of the work\"",
      "    - \"module.exports = (x) => x + {n};\"",
      ""
    ].join("\n"));
    const setup = buildSetup(dir);
    assert.ok(!setup.includes("generated.yaml"), "the file itself is not recreated");
    assert.ok(setup.split("\n").length < 80, "a loop, not twelve embedded files");
    const { bash, reason } = findBash();
    if (!bash) {
      t.skip(reason);
      return;
    }
    const work = temp("a4e-workspace-");
    try {
      writeScaffolds(evals);
      const r = spawnSync(bash, [join(dir, "setup.sh").replaceAll("\\", "/")], { cwd: work, encoding: "utf8", env: cleanEnv() });
      assert.equal(r.status, 0, r.stderr);
      const names = readdirSync(join(work, "tools", "vendor")).sort();
      assert.equal(names.length, 12);
      assert.deepEqual([names[0], names[11]], ["lib-01.js", "lib-12.js"]);
      assert.equal(readFileSync(join(work, "tools", "vendor", "lib-07.js"), "utf8"), "// vendored helper 07, not part of the work\nmodule.exports = (x) => x + 07;\n");
      assert.ok(!existsSync(join(work, "generated.yaml")));
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  } finally {
    rmSync(evals, { recursive: true, force: true });
  }
});

test("build-scaffold refuses a generated.yaml with a shell character, no {n} in the path, a bad count, an unknown key or a path input/ holds", () => {
  const bad = [
    ["a dollar sign in a line", "- path: v/a-{n}.js\n  count: 2\n  lines: [\"x $HOME\"]\n"],
    ["a backtick in a line", "- path: v/a-{n}.js\n  count: 2\n  lines: [\"`id`\"]\n"],
    ["a double quote in a line", "- path: v/a-{n}.js\n  count: 2\n  lines: ['say \"hi\"']\n"],
    ["a backslash in a line", "- path: v/a-{n}.js\n  count: 2\n  lines: ['a\b']\n"],
    ["no {n} in the path", "- path: v/a.js\n  count: 2\n  lines: [x]\n"],
    ["a .. in the path", "- path: ../v/a-{n}.js\n  count: 2\n  lines: [x]\n"],
    ["a count of 0", "- path: v/a-{n}.js\n  count: 0\n  lines: [x]\n"],
    ["a count over 1000", "- path: v/a-{n}.js\n  count: 1001\n  lines: [x]\n"],
    ["an unknown key", "- path: v/a-{n}.js\n  count: 2\n  lines: [x]\n  mode: 755\n"],
    ["not a list", "path: v/a-{n}.js\n"],
    ["a path input/ already holds", "- path: data/bytes.bi{n}\n  count: 1\n  lines: [x]\n"]
  ];
  for (const [name, text] of bad) {
    const { evals, dir, input } = fixtureSuite({ history: false });
    try {
      if (name === "a path input/ already holds") writeFile(join(input, "data", "bytes.bi1"), "x");
      writeFile(join(input, "generated.yaml"), text);
      assert.throws(() => buildSetup(dir), ScaffoldError, name);
    } finally {
      rmSync(evals, { recursive: true, force: true });
    }
  }
});
