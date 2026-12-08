// Helpers the submit test files share (submit.test.js, submit-update.test.js, submit-revise.test.js): a disposable
// platform in a temp folder (a bare origin with main and a clone of it), an exec that runs the real git with a temp HOME
// and a recording gh stub, and the command line run with that exec. This file holds no test of its own.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultExec } from "../lib/config.mjs";
import { TRANSFER_OPTIONS, TRANSFER_PROTOCOLS } from "../lib/git.mjs";
import { run } from "../bin/a4e.mjs";

export const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
export const ID = "temperature-zero-reruns-differ";
export const BRANCH = `contribute/${ID}`;
// The clean Note of the clean-note-submits evaluation case: it passes every script check and its round-01.json is
// bound to its content.
export const FIXTURE = join(PLUGIN, "evals", "contribute", "clean-note-submits", "input", ".a4e", "work", ID);
export const hasGit = spawnSync("git", ["--version"]).status === 0;
export const skip = !hasGit && "git is not installed";

// gh reads GH_HOST from the environment; the caller's own value must not decide these tests. The test about GH_HOST
// sets its own value and restores this state.
delete process.env.GH_HOST;

export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$|GIT_)/i.test(k)));

export function sink() {
  let text = "";
  return { write: (s) => { text += s; return true; }, get text() { return text; } };
}

// A disposable platform: <root>/origin.git (bare, main), <root>/clone (on main, origin = the bare repository by its
// absolute path), and the work folder <root>/project/.a4e/work/<id>/ copied from the fixture.
export function platform() {
  const root = mkdtempSync(join(tmpdir(), "a4e-submit-"));
  const home = join(root, "home");
  mkdirSync(home);
  const gitEnv = {
    HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(home, ".gitconfig"), GIT_CEILING_DIRECTORIES: root
  };
  const origin = join(root, "origin.git");
  const clone = join(root, "clone");
  const git = (args, cwd = clone) => {
    const r = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...cleanEnv(), ...gitEnv } });
    assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout;
  };
  git(["init", "-q", "--bare", origin], root);
  git(["symbolic-ref", "HEAD", "refs/heads/main"], origin);
  mkdirSync(clone);
  git(["init", "-q"]);
  git(["symbolic-ref", "HEAD", "refs/heads/main"]);
  for (const [k, v] of [["user.name", "Eval Author"], ["user.email", "eval@example.invalid"], ["commit.gpgsign", "false"], ["core.autocrlf", "false"]]) git(["config", k, v]);
  writeFileSync(join(clone, "README.md"), "# Platform\n");
  git(["add", "-A"]);
  git(["commit", "-q", "-m", "Platform main"]);
  git(["remote", "add", "origin", origin]);
  git(["push", "-q", "-u", "origin", "main"]);
  const workDir = join(root, "project", ".a4e", "work", ID);
  cpSync(FIXTURE, workDir, { recursive: true });
  return { root, home, gitEnv, origin, clone, workDir, git, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

const inside = (root, path) => {
  const r = resolve(path);
  return r === root || r.startsWith(root + sep);
};

// The injected exec: real git with the temp HOME, a Node stub for gh. `calls` records each call as
// { cmd, args, cwd }, git calls without the guard options. `failGit(args)` may return an Error to throw instead of
// running a git call; `gh` answers by its first two arguments: a string, an Error to throw, or a function of the
// arguments returning either. `pr view` answers OPEN by default.
export function stubExec(p, { failGit = () => null, gh = {} } = {}) {
  const calls = [];
  const exec = async (cmd, args = [], options = {}) => {
    if (cmd === "git") {
      assert.equal(args[0], "-C", "every git call names its folder");
      assert.ok(inside(p.root, args[1]), `git runs inside the temp folder only: ${args[1]}`);
      let plain = stripGuards(args.slice(2));
      const transfer = plain[0] === "fetch" || plain[0] === "push" || plain[0] === "ls-remote";
      if (transfer) {
        // Recorded without the pack-program option, which every transfer call must carry right after its sub-command.
        assert.equal(plain[1], TRANSFER_OPTIONS[plain[0]], `${plain[0]} names git's own pack program`);
        plain = [plain[0], ...plain.slice(2)];
      }
      calls.push({ cmd, args: plain, dir: args[1] });
      let harness = [];
      if (transfer) {
        const urls = spawnSync("git", ["-C", args[1], "remote", "get-url", "--push", "--all", "origin"], { encoding: "utf8", env: { ...cleanEnv(), ...p.gitEnv } })
          .stdout.split(/\r?\n/).filter(Boolean);
        // The platform repository's address stands for the local origin: the harness (not the clone's config, which a4e
        // checks) sends the transfer there, so nothing reaches the network.
        for (const url of urls) {
          if (url === PLATFORM_URL || url === ENTERPRISE_URL) harness = ["-c", `url.${p.origin.replaceAll("\\", "/")}.insteadOf=${url}`];
          else assert.ok(inside(p.root, url), `${plain[0]} reaches a local folder only: ${url}`);
        }
        assert.equal(options.env?.GIT_ALLOW_PROTOCOL, TRANSFER_PROTOCOLS, `${plain[0]} is a transfer call`);
      } else {
        assert.equal(options.env?.GIT_ALLOW_PROTOCOL, "none", `${plain[0]} reaches no other repository`);
      }
      const failure = failGit(plain);
      if (failure) throw failure;
      return defaultExec(cmd, [args[0], args[1], ...harness, ...args.slice(2)], { ...options, env: { ...options.env, ...p.gitEnv } });
    }
    assert.equal(cmd, "gh", `only git and gh run: ${cmd}`);
    calls.push({ cmd, args, cwd: options.cwd });
    const key = `${args[0]} ${args[1]?.startsWith("repos/") ? "repos" : args[1]}`;
    const given = gh[key] ?? {
      "api repos": "true\n", "api user": "eval-author\n", "pr create": "https://github.com/eval-org/eval-platform/pull/7\n", "pr view": "{\"state\":\"OPEN\"}\n"
    }[key];
    const answer = typeof given === "function" ? given(args) : given;
    if (answer instanceof Error) throw answer;
    if (answer === undefined) throw Object.assign(new Error(`gh stub: no answer for ${args.join(" ")}`), { code: 1 });
    return { stdout: answer, stderr: "" };
  };
  return { exec, calls, gitCalls: () => calls.filter((c) => c.cmd === "git").map((c) => c.args.join(" ")), ghCalls: () => calls.filter((c) => c.cmd === "gh") };
}

// The git arguments after the guard options (`--no-optional-locks` and each `-c name=value` before the sub-command).
export function stripGuards(args) {
  let i = 0;
  while (i < args.length && (args[i] === "--no-optional-locks" || args[i] === "-c")) i += args[i] === "-c" ? 2 : 1;
  return args.slice(i);
}

export const LOCAL = { platform_repo: null, reference_hosts: [] };
export const PLATFORM = { platform_repo: "eval-org/eval-platform", reference_hosts: [] };
export const PLATFORM_URL = "https://github.com/eval-org/eval-platform.git";
// The same repository on a GitHub Enterprise host (deployment.json platform_host).
export const ENTERPRISE_URL = "https://ghe.example.com/eval-org/eval-platform.git";

// The words a POSIX shell would make of `line`, or an assertion failure when the shell would expand or run anything
// in it: an unquoted $, backtick, ;, |, &, <, >, (, ) or newline, or a $ or backtick inside double quotes.
export function posixWords(line) {
  const words = [];
  let word = null;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (c === " " || c === "\t") {
      if (word !== null) words.push(word);
      word = null;
    } else if (c === "'") {
      const end = line.indexOf("'", i + 1);
      assert.ok(end > i, `unterminated single quote in ${line}`);
      word = (word ?? "") + line.slice(i + 1, end);
      i = end;
    } else if (c === '"') {
      word ??= "";
      for (i += 1; line[i] !== '"'; i += 1) {
        assert.ok(i < line.length, `unterminated double quote in ${line}`);
        assert.ok(line[i] !== "$" && line[i] !== "`", `expansion inside double quotes: ${line}`);
        if (line[i] === "\\" && /["\\$`\n]/.test(line[i + 1])) i += 1;
        word += line[i];
      }
    } else if (c === "\\") {
      word = (word ?? "") + line[i + 1];
      i += 1;
    } else {
      assert.ok(!/[$`;|&<>()\n]/.test(c), `unquoted ${c} at ${i} in ${line}`);
      word = (word ?? "") + c;
    }
  }
  if (word !== null) words.push(word);
  return words;
}

// Runs a4e with the injected exec and a temp A4E home whose config names the clone.
export async function cli(p, args, s) {
  const home = join(p.root, "a4e-home");
  mkdirSync(join(home, ".a4e"), { recursive: true });
  writeFileSync(join(home, ".a4e", "config.json"), JSON.stringify({ platform: p.clone }));
  const stdout = sink();
  const stderr = sink();
  // The handle lookup (git config a4e.handle) runs guarded but in no folder; it reads the temp HOME's global config.
  const exec = async (cmd, a, options = {}) => {
    if (cmd === "git" && a[0] !== "-C") {
      assert.equal(a[0], "--no-optional-locks", "the handle lookup is guarded");
      assert.equal(options.env?.GIT_ALLOW_PROTOCOL, "none");
      s.calls.push({ cmd, args: stripGuards(a), dir: null });
      return defaultExec(cmd, a, { ...options, env: { ...options.env, ...p.gitEnv } });
    }
    return s.exec(cmd, a, options);
  };
  // The fixture's origin is a local folder: the command is given a deployment with platform_repo null, never the
  // shipped one.
  const code = await run(args, { stdout, stderr, home, exec, deployment: LOCAL });
  return { code, out: stdout.text, err: stderr.text };
}
