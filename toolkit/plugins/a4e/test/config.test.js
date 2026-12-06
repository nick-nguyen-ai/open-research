// The plugin's configuration and helpers (lib/config.mjs). Every test injects `home` (a temp folder) and
// `exec` (a fake): nothing here reads the real home folder or runs the real git, gh or claude.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ConfigError, HandleError, claudeCodeVersion, findHandle, loadChecks, loadPluginStandard, platformDir, readConfig, resolveHandle, writeConfig
} from "../lib/config.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const temp = () => mkdtempSync(join(tmpdir(), "a4e-config-"));

// A git call's arguments without the guards (lib/git.mjs): `-C <dir>` kept, then `--no-optional-locks` and each
// `-c name=value` dropped. `guarded` says whether they were there.
function plainGit(args) {
  const where = args[0] === "-C" ? args.slice(0, 2) : [];
  let i = where.length;
  while (args[i] === "--no-optional-locks" || args[i] === "-c") i += args[i] === "-c" ? 2 : 1;
  return { args: [...where, ...args.slice(i)], guarded: args[where.length] === "--no-optional-locks" };
}

// A fake exec: `answers` maps "cmd arg arg" (git without its guards) to stdout, or to an Error to reject with. Records
// every call; `exec.unguarded` lists git calls made without the guards or with a transport allowed.
function fakeExec(answers) {
  const calls = [];
  const unguarded = [];
  const exec = async (cmd, args = [], options = {}) => {
    const plain = cmd === "git" ? plainGit(args) : { args, guarded: true };
    if (cmd === "git" && (!plain.guarded || options.env?.GIT_ALLOW_PROTOCOL !== "none")) unguarded.push(args.join(" "));
    const key = [cmd, ...plain.args].join(" ");
    calls.push(key);
    if (!(key in answers)) throw Object.assign(new Error(`unexpected command: ${key}`), { code: "ENOENT" });
    const answer = answers[key];
    if (answer instanceof Error) throw answer;
    return { stdout: answer };
  };
  exec.calls = calls;
  exec.unguarded = unguarded;
  return exec;
}

test("readConfig is empty when the file is absent and writeConfig merges patches", async () => {
  const home = temp();
  try {
    assert.deepEqual(await readConfig({ home }), {});
    await writeConfig({ home }, { platform: "C:/work/platform" });
    assert.deepEqual(await readConfig({ home }), { platform: "C:/work/platform" });
    await writeConfig({ home }, { other: 1 });
    assert.deepEqual(JSON.parse(readFileSync(join(home, ".a4e", "config.json"), "utf8")), { platform: "C:/work/platform", other: 1 });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a config file that is not JSON is a ConfigError naming the file", async () => {
  const home = temp();
  try {
    await writeConfig({ home }, { platform: "x" });
    const { writeFileSync } = await import("node:fs");
    writeFileSync(join(home, ".a4e", "config.json"), "{ not json");
    await assert.rejects(() => readConfig({ home }), (err) => err instanceof ConfigError && err.message.includes("config.json"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("platformDir asks once, stores the answer and reuses it", async () => {
  const home = temp();
  const repo = join(home, "platform");
  const exec = fakeExec({ [`git -C ${repo} rev-parse --show-toplevel`]: `${repo}\n`, [`git -C ${repo} remote get-url origin`]: "https://example.test/platform.git\n" });
  let asked = 0;
  const ask = async () => { asked += 1; return repo; };
  try {
    assert.equal(await platformDir({ home, ask, exec }), repo);
    assert.equal(await platformDir({ home, ask, exec }), repo);
    assert.equal(asked, 1);
    assert.equal((await readConfig({ home })).platform, repo);
    assert.equal(exec.calls.length, 4);
    assert.deepEqual(exec.unguarded, [], "the clone is checked through the guarded git (no hook, no transport)");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a path that is not a git repository with an origin remote is refused, named, and not stored", async () => {
  const home = temp();
  const repo = join(home, "no-origin");
  const exec = fakeExec({ [`git -C ${repo} rev-parse --show-toplevel`]: `${repo}\n`, [`git -C ${repo} remote get-url origin`]: Object.assign(new Error("fatal: No such remote origin"), { code: 2 }) });
  try {
    await assert.rejects(
      () => platformDir({ home, ask: async () => repo, exec }),
      (err) => err instanceof ConfigError && err.message.includes(repo) && /origin/.test(err.message)
    );
    assert.equal(existsSync(join(home, ".a4e", "config.json")), false);
    await assert.rejects(() => platformDir({ home, ask: async () => "  ", exec }), ConfigError);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a stored path that stopped being a repository is refused when used", async () => {
  const home = temp();
  const repo = join(home, "gone");
  try {
    await writeConfig({ home }, { platform: repo });
    const exec = fakeExec({ [`git -C ${repo} rev-parse --show-toplevel`]: Object.assign(new Error("not a repository"), { code: 128 }) });
    await assert.rejects(() => platformDir({ home, ask: async () => repo, exec }), (err) => err.message.includes(repo));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("resolveHandle prefers the flag, then git config, then gh, then throws HandleError", async () => {
  const gitOnly = fakeExec({ "git config --get a4e.handle": "git-handle\n", "gh api user --jq .login": "gh-handle\n" });
  assert.equal(await resolveHandle({ flag: "flag-handle", exec: gitOnly }), "flag-handle");
  assert.deepEqual(gitOnly.calls, []);
  assert.equal(await resolveHandle({ exec: gitOnly }), "git-handle");
  assert.deepEqual(gitOnly.unguarded, [], "git config a4e.handle runs through the guarded git");
  const ghOnly = fakeExec({
    "git config --get a4e.handle": Object.assign(new Error("exit 1"), { code: 1 }),
    "gh api user --jq .login": "gh-handle\n"
  });
  assert.equal(await resolveHandle({ exec: ghOnly }), "gh-handle");
  const blankGit = fakeExec({ "git config --get a4e.handle": "  \n", "gh api user --jq .login": "gh-handle\n" });
  assert.equal(await resolveHandle({ exec: blankGit }), "gh-handle");
  const nothing = fakeExec({});
  await assert.rejects(
    () => resolveHandle({ exec: nothing }),
    (err) => err instanceof HandleError && err.message === "set your handle with --handle or git config a4e.handle"
  );
  // Without the network (a dry run), gh is never asked and no handle is null, not an error.
  const offline = fakeExec({ "git config --get a4e.handle": Object.assign(new Error("exit 1"), { code: 1 }), "gh api user --jq .login": "gh-handle\n" });
  assert.equal(await resolveHandle({ exec: offline, network: false }), null);
  assert.deepEqual(offline.calls, ["git config --get a4e.handle"]);
  assert.equal(await resolveHandle({ exec: gitOnly, network: false }), "git-handle");
});

test("findHandle names where the handle came from, as the a4e command prints it", async () => {
  const both = fakeExec({ "git config --get a4e.handle": "git-handle\n", "gh api user --jq .login": "gh-handle\n" });
  assert.deepEqual(await findHandle({ flag: "flag-handle", exec: both }), { handle: "flag-handle", from: "--handle" });
  assert.deepEqual(await findHandle({ exec: both }), { handle: "git-handle", from: "git config a4e.handle" });
  const ghOnly = fakeExec({ "git config --get a4e.handle": Object.assign(new Error("exit 1"), { code: 1 }), "gh api user --jq .login": "gh-handle\n" });
  assert.deepEqual(await findHandle({ exec: ghOnly }), { handle: "gh-handle", from: "the signed-in gh user" });
  assert.deepEqual(await findHandle({ exec: ghOnly, network: false }), { handle: null, from: null });
});

test("claudeCodeVersion compares claude --version with compat.json", async () => {
  const supported = JSON.parse(readFileSync(join(PLUGIN, "compat.json"), "utf8")).claude_code;
  const same = await claudeCodeVersion({ exec: fakeExec({ "claude --version": `${supported} (Claude Code)\n` }), pluginDir: PLUGIN });
  assert.deepEqual(same, { running: supported, supported, matches: true });
  const other = await claudeCodeVersion({ exec: fakeExec({ "claude --version": "1.0.1 (Claude Code)\n" }), pluginDir: PLUGIN });
  assert.deepEqual(other, { running: "1.0.1", supported, matches: false });
  const missing = await claudeCodeVersion({ exec: fakeExec({}), pluginDir: PLUGIN });
  assert.deepEqual(missing, { running: "unknown", supported, matches: false });
});

test("loadChecks and loadPluginStandard use only files inside the plugin folder", async () => {
  const checks = await loadChecks(PLUGIN);
  for (const name of ["runValidation", "loadStandard", "unavailableTypeMessage", "scanFiles", "fingerprint", "main"]) {
    assert.equal(typeof checks[name], "function", name);
  }
  const standard = await loadPluginStandard(PLUGIN);
  assert.ok(standard.types.note);
  assert.match(standard.version.criteria_version, /^\d{4}\.\d+\.\d+$/);
});
