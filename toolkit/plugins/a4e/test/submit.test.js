// a4e submit (Task 36): the Contribute skill's checks before submission and a real pull request in the simple case.
// Every test builds a disposable platform in a temp folder: a bare repository with a main branch as the origin and a
// clone of it. git is the real git, run with a temp HOME and global config; gh is a Node stub reached through the
// injected `exec`, which records its arguments. The wrapper refuses any git call outside the temp folder, any fetch
// or push whose remote is not a local folder, and any command but git and the stub, so nothing here can reach this
// repository's own clone or the network.
import { FAKE_KEY } from "./fake-secrets.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError, defaultExec } from "../lib/config.mjs";
import { GIT_GUARD_ENV, TRANSFER_OPTIONS, TRANSFER_PROTOCOLS, guardedGit } from "../lib/git.mjs";
import {
  NO_PLATFORM_REPO, ON_MAIN, SubmitError, SubmitIncomplete, SubmitRefusal, idMismatch, noPushAccess, originElsewhere, planCreate, prBody,
  repositoryOf, submit
} from "../lib/submit.mjs";
import { readWork } from "../lib/work.mjs";
import { NO_HANDLE_OFFLINE, run } from "../bin/a4e.mjs";
import { fingerprint } from "../checks/a4e-checks.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const ID = "temperature-zero-reruns-differ";
const BRANCH = `contribute/${ID}`;
// The clean Note of the clean-note-submits evaluation case: it passes every script check and its round-01.json is
// bound to its content.
const FIXTURE = join(PLUGIN, "evals", "contribute", "clean-note-submits", "input", ".a4e", "work", ID);
const hasGit = spawnSync("git", ["--version"]).status === 0;
const skip = !hasGit && "git is not installed";

// gh reads GH_HOST from the environment; the caller's own value must not decide these tests. The test about GH_HOST
// sets its own value and restores this state.
delete process.env.GH_HOST;

const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$|GIT_)/i.test(k)));

function sink() {
  let text = "";
  return { write: (s) => { text += s; return true; }, get text() { return text; } };
}

// A disposable platform: <root>/origin.git (bare, main), <root>/clone (on main, origin = the bare repository by its
// absolute path), and the work folder <root>/project/.a4e/work/<id>/ copied from the fixture.
function platform() {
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
// running a git call; `gh` answers by its first two arguments.
function stubExec(p, { failGit = () => null, gh = {} } = {}) {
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
    const answer = gh[key] ?? { "api repos": "true\n", "api user": "eval-author\n", "pr create": "https://github.com/eval-org/eval-platform/pull/7\n" }[key];
    if (answer instanceof Error) throw answer;
    if (answer === undefined) throw Object.assign(new Error(`gh stub: no answer for ${args.join(" ")}`), { code: 1 });
    return { stdout: answer, stderr: "" };
  };
  return { exec, calls, gitCalls: () => calls.filter((c) => c.cmd === "git").map((c) => c.args.join(" ")), ghCalls: () => calls.filter((c) => c.cmd === "gh") };
}

// The git arguments after the guard options (`--no-optional-locks` and each `-c name=value` before the sub-command).
function stripGuards(args) {
  let i = 0;
  while (i < args.length && (args[i] === "--no-optional-locks" || args[i] === "-c")) i += args[i] === "-c" ? 2 : 1;
  return args.slice(i);
}

const LOCAL = { platform_repo: null, reference_hosts: [] };
const PLATFORM = { platform_repo: "eval-org/eval-platform", reference_hosts: [] };
const PLATFORM_URL = "https://github.com/eval-org/eval-platform.git";
// The same repository on a GitHub Enterprise host (deployment.json platform_host).
const ENTERPRISE_URL = "https://ghe.example.com/eval-org/eval-platform.git";

// The words a POSIX shell would make of `line`, or an assertion failure when the shell would expand or run anything
// in it: an unquoted $, backtick, ;, |, &, <, >, (, ) or newline, or a $ or backtick inside double quotes.
function posixWords(line) {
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

// ---- planCreate and prBody -------------------------------------------------------------------------------------

test("planCreate never lists a4e.yaml and lists reviews/round-01.json", { skip }, async () => {
  const p = platform();
  try {
    const { exec } = stubExec(p);
    const plan = await planCreate({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec, deployment: LOCAL });
    assert.equal(plan.branch, BRANCH);
    assert.ok(!plan.files.includes("a4e.yaml"), "the work manifest is never submitted");
    assert.ok(plan.files.includes("reviews/round-01.json"), "the scorecard is submitted");
    assert.ok(plan.files.includes("index.md") && plan.files.includes("evidence/claims.yaml"));
    assert.deepEqual(plan.steps.slice(0, 3), ["check that the platform clone has no uncommitted changes", "git fetch --no-recurse-submodules origin main", `git switch -c ${BRANCH} origin/main`]);
    assert.match(plan.steps.at(-1), new RegExp(`^gh pr create --base main --head '${BRANCH}' --title '`));
    assert.match(plan.body, /Five identical requests/);
    // With platform_repo set, the plan names platform_host as gh is given it: the push-access question and --repo.
    const deployed = await planCreate({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec, deployment: { ...PLATFORM, platform_host: "ghe.example.com" } });
    assert.equal(deployed.steps[0], "gh api 'repos/eval-org/eval-platform' --hostname 'ghe.example.com' --jq .permissions.push");
    assert.match(deployed.steps.at(-1), / --repo 'ghe\.example\.com\/eval-org\/eval-platform'$/);
  } finally {
    p.cleanup();
  }
});

test("prBody gives the title, type, authors, decision, rounds taken and every dimension score", () => {
  const body = prBody(
    { title: "A short claim", type: "note", authors: [{ name: "Eval Author", handle: "eval-author", team: "Support Tools" }, { name: "Ben Sample", handle: "ben-sample" }] },
    [{ round: 1, decision: "fail", combined: { dimensions: { soundness: 2, evidence: 2, clarity: 3, usefulness: 3 } } },
      { round: 2, decision: "pass", combined: { dimensions: { soundness: 3, evidence: 4, clarity: 3, usefulness: 2 } } }]
  );
  assert.match(body, /A short claim/);
  assert.match(body, /Type: Note/);
  assert.match(body, /Eval Author \(@eval-author, Support Tools\), Ben Sample \(@ben-sample\)/);
  assert.match(body, /Review decision: pass/);
  assert.match(body, /Rounds taken: 2/);
  assert.match(body, /soundness 3, evidence 4, clarity 3, usefulness 2/);
  assert.doesNotMatch(body, /independent run/i, "a Note asks for no independent run");
});

test("prBody for a Paper contains the independent-run request", () => {
  const body = prBody({ title: "A paper", type: "paper", authors: [{ name: "A", handle: "a" }] },
    [{ round: 1, decision: "pass", combined: { dimensions: { soundness: 3, evidence: 3, clarity: 3, usefulness: 3 } } }]);
  assert.match(body, /Type: Paper/);
  assert.match(body, /editor's independent run/);
});

test("prBody without a scorecard says so instead of inventing a decision", () => {
  const body = prBody({ title: "T", type: "note", authors: [{ name: "A", handle: "a" }] }, []);
  assert.match(body, /Review decision: no scorecard/);
  assert.match(body, /Rounds taken: 0/);
});

// ---- submit ------------------------------------------------------------------------------------------------------

test("a first submission creates a branch, a commit and one pull request", { skip }, async () => {
  const p = platform();
  try {
    const s = stubExec(p);
    const result = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
    assert.equal(result.operation, "create");
    assert.equal(result.branch, BRANCH);
    assert.equal(result.prUrl, "https://github.com/eval-org/eval-platform/pull/7");
    // The branch and its one commit are on the origin.
    const head = p.git(["rev-parse", BRANCH], p.origin).trim();
    assert.equal(head, result.commit);
    assert.equal(p.git(["log", "--format=%s", `main..${BRANCH}`], p.origin), `contribute: ${ID}\n`);
    const tree = p.git(["ls-tree", "-r", "--name-only", BRANCH, "--", `content/contributions/${ID}`], p.origin).split("\n").filter(Boolean);
    assert.ok(tree.includes(`content/contributions/${ID}/reviews/round-01.json`));
    assert.ok(!tree.some((f) => f.endsWith("a4e.yaml")), "a4e.yaml is never copied");
    // One pull request, from the clone, with the brief's arguments in order.
    const prs = s.ghCalls().filter((c) => c.args[0] === "pr");
    assert.equal(prs.length, 1);
    assert.deepEqual(prs[0].args.slice(0, 7), ["pr", "create", "--base", "main", "--head", BRANCH, "--title"]);
    assert.equal(prs[0].args[8], "--body-file");
    assert.equal(prs[0].cwd, p.clone);
    assert.ok(!prs[0].args.includes("--repo"), "no --repo when platform_repo is not set");
    // No push-access question for a local origin with platform_repo null.
    assert.ok(!s.ghCalls().some((c) => c.args[0] === "api"));
    // Recorded in a4e.yaml; the clone is back on main, clean.
    assert.deepEqual(readWork(p.workDir).pull_request, { number: 7, url: result.prUrl, branch: BRANCH, head_commit: result.commit });
    assert.equal(p.git(["symbolic-ref", "--short", "HEAD"]).trim(), "main");
    assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "");
    assert.equal(result.restored, "main");
  } finally {
    p.cleanup();
  }
});

test("the branch is created from origin/main before any file is copied", { skip }, async () => {
  const p = platform();
  try {
    const dest = join(p.clone, "content", "contributions", ID);
    const seen = [];
    const s = stubExec(p, {
      failGit: (args) => {
        seen.push({ call: args.join(" "), copied: existsSync(dest) });
        return null;
      }
    });
    await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
    const calls = seen.map((c) => c.call);
    const fetch = calls.indexOf("fetch --no-recurse-submodules origin main");
    const create = calls.indexOf(`switch -c ${BRANCH} origin/main`);
    const add = calls.indexOf(`add --force -- content/contributions/${ID}`);
    assert.ok(fetch >= 0 && create > fetch, `fetch, then the branch: ${calls.join(" | ")}`);
    assert.equal(seen[create].copied, false, "nothing is copied when the branch is created");
    assert.ok(add > create && seen[add].copied, "the copy is staged after it is made");
    assert.deepEqual(calls.filter((c) => /^(commit|push)/.test(c)), [`commit --no-verify -q -m contribute: ${ID}`, `push --no-verify --no-follow-tags --no-recurse-submodules origin refs/heads/${BRANCH}:refs/heads/${BRANCH}`]);
  } finally {
    p.cleanup();
  }
});

test("the copied folder's fingerprint equals the work folder's", { skip }, async () => {
  const p = platform();
  try {
    const s = stubExec(p);
    const result = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
    p.git(["switch", "-q", BRANCH]);
    assert.equal(fingerprint(join(p.clone, "content", "contributions", ID)), fingerprint(p.workDir));
    assert.equal(p.git(["rev-parse", "HEAD"]).trim(), result.commit);
  } finally {
    p.cleanup();
  }
});

// The fixture's one file that an ignore rule can match without changing the contribution (its scorecard is bound to
// the content): a folder rule as the platform's `dist/`, and a name pattern as its `*.log`.
const OBSERVATION = "evidence/observations/reruns-2026-11-20.txt";
function ignoreOnMain(p, rules) {
  writeFileSync(join(p.clone, ".gitignore"), rules);
  p.git(["add", ".gitignore"]);
  p.git(["commit", "-q", "-m", "ignore rules"]);
  p.git(["push", "-q", "origin", "main"]);
  assert.equal(spawnSync("git", ["check-ignore", "-q", `content/contributions/${ID}/${OBSERVATION}`], { cwd: p.clone, env: { ...cleanEnv(), ...p.gitEnv } }).status, 0,
    `the rule ${rules.trim()} matches the contribution's file`);
}

test("I1: a contribution file the platform's ignore rules match (a folder rule like dist/, a pattern like *.log) is committed all the same", { skip }, async () => {
  for (const rules of ["node_modules/\nobservations/\n", "*.log\n*.txt\n"]) {
    const p = platform();
    try {
      ignoreOnMain(p, rules);
      const s = stubExec(p);
      const plan = await planCreate({ workDir: p.workDir, platformDir: p.clone, exec: s.exec, deployment: LOCAL });
      const result = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
      const tree = p.git(["ls-tree", "-r", "--name-only", result.commit, "--", `content/contributions/${ID}`], p.origin).split("\n").filter(Boolean);
      assert.ok(tree.includes(`content/contributions/${ID}/${OBSERVATION}`), `${rules.trim()}: ${tree.join(", ")}`);
      assert.deepEqual(tree, plan.files.map((f) => `content/contributions/${ID}/${f}`).sort(), "the commit holds exactly the files planned");
      assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "");
    } finally {
      p.cleanup();
    }
  }
});

test("I1: when the staged files differ from the files copied, nothing is committed or pushed, the files are named, exit 1", { skip }, async () => {
  const p = platform();
  try {
    ignoreOnMain(p, "*.txt\n");
    const s = stubExec(p);
    // A git that leaves the ignored file out (as `git add` without --force does): the comparison is the guard.
    const leaky = { calls: s.calls, exec: (cmd, args, options) => s.exec(cmd, cmd === "git" && args.includes("add") ? args.filter((a) => a !== "--force") : args, options) };
    const r = await cli(p, ["submit", p.workDir, "--handle", "eval-author"], leaky);
    assert.equal(r.code, 1, r.err);
    assert.match(r.err, new RegExp(`not committed: git staged without ${OBSERVATION.replaceAll(".", "\\.")}, so the pull request would not hold the contribution`));
    assert.match(r.err, new RegExp(`nothing was pushed: the branch ${BRANCH} was deleted and the platform clone is back on main`));
    assert.ok(!s.gitCalls().some((c) => /^(commit|push)/.test(c)), s.gitCalls().join(" | "));
    assert.equal(s.ghCalls().filter((c) => c.args[0] === "pr").length, 0);
    assert.equal(p.git(["ls-remote", "--heads", "origin", BRANCH]), "");
    assert.equal(p.git(["branch", "--list", BRANCH]), "");
    assert.equal(p.git(["symbolic-ref", "--short", "HEAD"]).trim(), "main");
    assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "");
    assert.ok(!existsSync(join(p.clone, "content")), "the copy is gone");
    assert.equal(readWork(p.workDir).pull_request, undefined);
  } finally {
    p.cleanup();
  }
});

test("git hooks never run: a pre-commit, pre-push and post-checkout hook in the clone are ignored", { skip }, async () => {
  const p = platform();
  try {
    const hooks = join(p.clone, ".git", "hooks");
    for (const name of ["pre-commit", "pre-push", "post-checkout", "reference-transaction"]) {
      writeFileSync(join(hooks, name), `#!/bin/sh\necho ran > "${join(p.root, `hook-${name}`).replaceAll("\\", "/")}"\nexit 1\n`, { mode: 0o755 });
    }
    const s = stubExec(p);
    await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
    assert.deepEqual(readdirSync(p.root).filter((f) => f.startsWith("hook-")), []);
  } finally {
    p.cleanup();
  }
});

test("a dirty clone is refused and left untouched", { skip }, async () => {
  const p = platform();
  try {
    writeFileSync(join(p.clone, "notes.txt"), "mine\n");
    writeFileSync(join(p.clone, "README.md"), "# Platform, edited\n");
    const before = p.git(["status", "--porcelain", "--untracked-files=all"]);
    const s = stubExec(p);
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitRefusal);
      assert.match(err.message, /has uncommitted changes; commit or stash them there, then submit again/);
      return true;
    });
    assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), before);
    assert.equal(readFileSync(join(p.clone, "README.md"), "utf8"), "# Platform, edited\n");
    assert.equal(p.git(["branch", "--list", BRANCH]), "");
    assert.ok(!s.gitCalls().some((c) => /^(fetch|switch|add|commit|push)/.test(c)), "nothing but reads ran");
    assert.equal(readWork(p.workDir).pull_request, undefined);
  } finally {
    p.cleanup();
  }
});

test("an id already on main is refused", { skip }, async () => {
  const p = platform();
  try {
    // Someone else publishes the id on main after the clone was made: the fresh fetch finds it.
    const other = join(p.root, "other");
    p.git(["clone", "-q", p.origin, other], p.root);
    mkdirSync(join(other, "content", "contributions", ID), { recursive: true });
    writeFileSync(join(other, "content", "contributions", ID, "index.md"), "published\n");
    p.git(["add", "-A"], other);
    p.git(["-c", "user.name=x", "-c", "user.email=x@example.invalid", "commit", "-q", "-m", "publish"], other);
    p.git(["push", "-q", "origin", "main"], other);
    const s = stubExec(p);
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitRefusal);
      assert.equal(err.message, ON_MAIN);
      return true;
    });
    assert.equal(ON_MAIN, "this contribution is already published; revising it arrives in a later release");
    assert.equal(p.git(["branch", "--list", BRANCH]), "");
    assert.equal(p.git(["symbolic-ref", "--short", "HEAD"]).trim(), "main");
    assert.equal(s.ghCalls().length, 0);
    // planCreate refuses it too, from the clone's origin/main as it now is.
    await assert.rejects(planCreate({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec }), { message: ON_MAIN });
  } finally {
    p.cleanup();
  }
});

test("a work folder with a recorded pull request is refused", { skip }, async () => {
  const p = platform();
  try {
    const manifest = readFileSync(join(p.workDir, "a4e.yaml"), "utf8");
    writeFileSync(join(p.workDir, "a4e.yaml"), `${manifest}pull_request:\n  number: 3\n  url: https://github.com/eval-org/eval-platform/pull/3\n  branch: ${BRANCH}\n  head_commit: abc1234\n`);
    const s = stubExec(p);
    for (const call of [() => planCreate({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec }),
      () => submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL })]) {
      await assert.rejects(call(), (err) => {
        assert.ok(err instanceof SubmitRefusal);
        assert.equal(err.message, "this work folder already has a pull request (https://github.com/eval-org/eval-platform/pull/3); updating it arrives in a later release");
        return true;
      });
    }
    assert.equal(s.calls.length, 0, "nothing ran");
  } finally {
    p.cleanup();
  }
});

test("a work folder with a pending run is refused: the run is finished or its pending file deleted first (Task 60)", { skip }, async () => {
  const p = platform();
  try {
    mkdirSync(join(p.workDir, ".pending"));
    writeFileSync(join(p.workDir, ".pending", "treatment-01.json"), "{\"schema\": \"a4e/pending-run@1\"}\n");
    const s = stubExec(p);
    for (const call of [() => planCreate({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec }),
      () => submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL })]) {
      await assert.rejects(call(), (err) => {
        assert.ok(err instanceof SubmitRefusal);
        assert.equal(err.message, "not submitted: run treatment-01 is pending (.pending/treatment-01.json): an output was too large to copy; "
          + "record it with a4e run finish, or delete .pending/treatment-01.json to drop the run, then submit again (nothing was planned or sent)");
        return true;
      });
    }
    assert.equal(s.calls.length, 0, "nothing ran");
  } finally {
    p.cleanup();
  }
});

test("a failure before push deletes the local branch and restores the previous branch", { skip }, async () => {
  const p = platform();
  try {
    p.git(["switch", "-q", "-c", "my-work"]);
    const pushFailure = Object.assign(new Error("push refused"), { code: 1, stderr: "fatal: could not read from remote repository\n" });
    for (const failing of ["push", "commit", "add"]) {
      const s = stubExec(p, { failGit: (args) => (args[0] === failing ? pushFailure : null) });
      await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
        assert.ok(err instanceof SubmitError && !(err instanceof SubmitRefusal) && !(err instanceof SubmitIncomplete), String(err));
        assert.match(err.message, new RegExp(`nothing was pushed: the branch ${BRANCH} was deleted and the platform clone is back on my-work`));
        assert.match(err.message, /could not read from remote repository/);
        return true;
      });
      assert.equal(p.git(["symbolic-ref", "--short", "HEAD"]).trim(), "my-work", failing);
      assert.equal(p.git(["branch", "--list", BRANCH]), "", failing);
      assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "", `${failing}: the clone is clean`);
      // main has no content/ folder: the undo removes every folder the copy created, not only the contribution's.
      assert.ok(!existsSync(join(p.clone, "content")), `${failing}: no folder is left behind`);
      assert.equal(p.git(["ls-remote", "--heads", "origin", BRANCH]), "", `${failing}: nothing on the origin`);
      assert.equal(s.ghCalls().length, 0);
      assert.equal(readWork(p.workDir).pull_request, undefined);
    }
  } finally {
    p.cleanup();
  }
});

test("M8: an undo removes only the folders the copy created; folders already in the clone stay", { skip }, async () => {
  const p = platform();
  try {
    // main has content/contributions/ with another contribution, and the clone has an empty, untracked content/drafts/.
    mkdirSync(join(p.clone, "content", "contributions", "someone-else"), { recursive: true });
    writeFileSync(join(p.clone, "content", "contributions", "someone-else", "index.md"), "published\n");
    p.git(["add", "-A"]);
    p.git(["commit", "-q", "-m", "publish someone-else"]);
    p.git(["push", "-q", "origin", "main"]);
    mkdirSync(join(p.clone, "content", "drafts"));
    const failure = Object.assign(new Error("commit refused"), { code: 1, stderr: "fatal: cannot commit\n" });
    const s = stubExec(p, { failGit: (args) => (args[0] === "commit" ? failure : null) });
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), /nothing was pushed: the branch/);
    assert.ok(!existsSync(join(p.clone, "content", "contributions", ID)), "the copy is gone");
    assert.ok(existsSync(join(p.clone, "content", "contributions", "someone-else", "index.md")), "main's contribution stays");
    assert.ok(existsSync(join(p.clone, "content", "drafts")), "an empty folder the person made stays");
    assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "");
  } finally {
    p.cleanup();
  }
});

test("a failure after push reports the finishing command and leaves the branch", { skip }, async () => {
  const p = platform();
  try {
    const s = stubExec(p, { gh: { "pr create": Object.assign(new Error("gh failed"), { code: 1, stderr: "HTTP 502\n" }) } });
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitIncomplete, String(err));
      assert.match(err.message, /the branch was pushed but the submission did not finish/);
      assert.match(err.message, /HTTP 502/);
      assert.match(err.message, new RegExp(`done: .*pushed ${BRANCH}`));
      assert.match(err.message, new RegExp(`finish with \\(in the platform clone\\): gh pr create --base main --head '${BRANCH}' --title '[^']+' --body-file '`));
      assert.equal(err.finish.startsWith("gh pr create"), true);
      const bodyFile = posixWords(err.finish).at(-1);
      assert.ok(existsSync(bodyFile), "the body file the command names is kept");
      rmSync(dirname(bodyFile), { recursive: true, force: true });
      return true;
    });
    assert.notEqual(p.git(["ls-remote", "--heads", "origin", BRANCH]), "", "the pushed branch stays");
    assert.notEqual(p.git(["branch", "--list", BRANCH]), "", "the local branch stays");
    assert.equal(readWork(p.workDir).pull_request, undefined, "no pull request is recorded");
  } finally {
    p.cleanup();
  }
});

test("without push access the submission stops with the forks message", { skip }, async () => {
  const p = platform();
  try {
    // A real-looking origin and a platform_repo (ruling C13): the push-access check runs before any fetch.
    p.git(["remote", "set-url", "origin", PLATFORM_URL]);
    const s = stubExec(p, { gh: { "api repos": "false\n" } });
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: PLATFORM }), (err) => {
      assert.ok(err instanceof SubmitRefusal);
      assert.equal(err.message, "you need write access to eval-org/eval-platform; forks are not supported in this version");
      assert.equal(err.message, noPushAccess("eval-org/eval-platform"));
      return true;
    });
    assert.deepEqual(s.ghCalls().map((c) => c.args), [["api", "repos/eval-org/eval-platform", "--hostname", "github.com", "--jq", ".permissions.push"]]);
    assert.ok(!s.gitCalls().some((c) => /^(fetch|push|ls-remote|switch)/.test(c)), "nothing was fetched or pushed");
  } finally {
    p.cleanup();
  }
});

test("platform_repo null with an origin that is not a local folder is refused with the deployment message", { skip }, async () => {
  const p = platform();
  try {
    p.git(["remote", "set-url", "origin", "https://example.invalid/eval-org/eval-platform.git"]);
    const s = stubExec(p);
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitError && !(err instanceof SubmitRefusal));
      assert.equal(err.message, NO_PLATFORM_REPO);
      return true;
    });
    assert.equal(NO_PLATFORM_REPO, "set platform_repo in deployment.json");
    assert.equal(s.ghCalls().length, 0);
  } finally {
    p.cleanup();
  }
});

test("with push access and platform_repo set, the pull request names the repository", { skip }, async () => {
  const p = platform();
  try {
    p.git(["remote", "set-url", "origin", PLATFORM_URL]);
    const s = stubExec(p);
    await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: PLATFORM });
    const pr = s.ghCalls().find((c) => c.args[0] === "pr");
    assert.deepEqual(pr.args.slice(-2), ["--repo", "github.com/eval-org/eval-platform"]);
  } finally {
    p.cleanup();
  }
});

test("a safety scan hit in any submitted file, scorecards included, stops everything before git or gh runs", { skip }, async () => {
  const p = platform();
  try {
    const key = FAKE_KEY;
    const card = join(p.workDir, "reviews", "round-01.json");
    writeFileSync(card, readFileSync(card, "utf8").replace("no model ran.", `no model ran. ${key}`));
    const s = stubExec(p);
    for (const call of [() => planCreate({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec }),
      () => submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL })]) {
      await assert.rejects(call(), (err) => {
        assert.ok(err instanceof SubmitRefusal);
        assert.match(err.message, /^not submitted, the safety scan found:\n {2}reviews\/round-01\.json: secret on line \d+\n/);
        assert.ok(!err.message.includes(key.slice(12)), "the matched text is never echoed");
        return true;
      });
    }
    assert.equal(s.calls.length, 0, "no git or gh call ran");
  } finally {
    p.cleanup();
  }
});

test("a local branch contribute/<id> left by an earlier submission is refused before anything changes", { skip }, async () => {
  const p = platform();
  try {
    p.git(["branch", BRANCH]);
    const s = stubExec(p);
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitRefusal);
      assert.match(err.message, new RegExp(`the platform clone already has a branch ${BRANCH}`));
      return true;
    });
    assert.ok(!s.gitCalls().some((c) => /^(fetch|switch|add|commit|push)/.test(c)));
    assert.notEqual(p.git(["branch", "--list", BRANCH]), "", "the existing branch is never deleted");
  } finally {
    p.cleanup();
  }
});

test("a detached HEAD is restored after a submission", { skip }, async () => {
  const p = platform();
  try {
    const sha = p.git(["rev-parse", "HEAD"]).trim();
    p.git(["switch", "-q", "--detach", sha]);
    const s = stubExec(p);
    const result = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
    assert.equal(spawnSync("git", ["-C", p.clone, "symbolic-ref", "-q", "HEAD"], { env: { ...cleanEnv(), ...p.gitEnv } }).status, 1, "still detached");
    assert.equal(p.git(["rev-parse", "HEAD"]).trim(), sha);
    assert.equal(result.restored, sha);
  } finally {
    p.cleanup();
  }
});

// ---- what the clone's config cannot change (review probes G2, G4, G7, O1) ---------------------------------------

// The refs of a repository as "<sha> <ref>" lines (main, branches and tags).
const refs = (p, repo) => p.git(["for-each-ref", "--format=%(objectname) %(refname)"], repo);

// A second bare repository: where a pushurl or pushInsteadOf in the clone's config would send the branch.
function elsewhere(p) {
  const other = join(p.root, "elsewhere.git");
  p.git(["init", "-q", "--bare", other], p.root);
  return other;
}

test("G4: a push refmap in the clone's config cannot move origin's main; the branch goes to refs/heads/contribute/<id>", { skip }, async () => {
  const p = platform();
  try {
    p.git(["config", "--add", "remote.origin.push", `refs/heads/${BRANCH}:refs/heads/main`]);
    const main = p.git(["rev-parse", "main"], p.origin).trim();
    const result = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
    assert.equal(p.git(["rev-parse", "main"], p.origin).trim(), main, "origin's main is unchanged");
    assert.equal(p.git(["rev-parse", BRANCH], p.origin).trim(), result.commit);
  } finally {
    p.cleanup();
  }
});

test("G7: push.followTags and an annotated tag in the clone push no tag", { skip }, async () => {
  const p = platform();
  try {
    p.git(["config", "push.followTags", "true"]);
    p.git(["tag", "-a", "stray-tag", "-m", "not for the platform"]);
    await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
    assert.equal(p.git(["tag", "--list"], p.origin), "", "no tag reached the origin");
  } finally {
    p.cleanup();
  }
});

test("G2: an upload-pack or receive-pack program named in the clone's config never runs", { skip }, async () => {
  const p = platform();
  try {
    for (const name of ["uploadpack", "receivepack"]) {
      const mark = join(p.root, `ran-${name}`).replaceAll("\\", "/");
      p.git(["config", `remote.origin.${name}`, `echo ran > "${mark}"; git-${name.replace("pack", "-pack")}`]);
    }
    const result = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
    assert.equal(p.git(["rev-parse", BRANCH], p.origin).trim(), result.commit);
    assert.deepEqual(readdirSync(p.root).filter((f) => f.startsWith("ran-")), []);
  } finally {
    p.cleanup();
  }
});

test("O1: with platform_repo set, an origin that pushes anywhere else is refused before anything is fetched or pushed", { skip }, async () => {
  const configs = {
    pushurl: (p, other) => p.git(["config", "remote.origin.pushurl", other]),
    pushInsteadOf: (p, other) => p.git(["config", `url.${other.replaceAll("\\", "/")}.pushInsteadOf`, "https://github.com/"]),
    insteadOf: (p, other) => p.git(["config", `url.${other.replaceAll("\\", "/")}.insteadOf`, PLATFORM_URL]),
    includeIf: (p, other) => {
      const extra = join(p.root, "extra.gitconfig");
      writeFileSync(extra, `[remote "origin"]\n\tpushurl = ${other.replaceAll("\\", "/")}\n`);
      p.git(["config", `includeIf.gitdir:${p.clone.replaceAll("\\", "/")}/.path`, extra.replaceAll("\\", "/")]);
    },
    "another repository": (p) => p.git(["remote", "set-url", "origin", "https://github.com/someone-else/eval-platform.git"]),
    // git push sends to every pushurl (else every url); get-url without --all shows only the first.
    "a second pushurl": (p, other) => {
      p.git(["config", "remote.origin.pushurl", PLATFORM_URL]);
      p.git(["config", "--add", "remote.origin.pushurl", other]);
    },
    "a second url": (p, other) => p.git(["config", "--add", "remote.origin.url", other])
  };
  for (const [name, configure] of Object.entries(configs)) {
    const p = platform();
    try {
      p.git(["remote", "set-url", "origin", PLATFORM_URL]);
      const other = elsewhere(p);
      configure(p, other);
      const before = { origin: refs(p, p.origin), clone: refs(p, p.clone), status: p.git(["status", "--porcelain", "--untracked-files=all"]) };
      const s = stubExec(p);
      await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: PLATFORM }), (err) => {
        assert.ok(err instanceof SubmitRefusal, `${name}: ${err}`);
        assert.equal(err.message, originElsewhere("eval-org/eval-platform"), name);
        assert.ok(!err.message.includes(other) && !err.message.includes("someone-else"), `${name}: no address is printed`);
        return true;
      });
      assert.ok(!s.gitCalls().some((c) => /^(fetch|ls-remote|switch|add|commit|push)/.test(c)), `${name}: nothing was fetched or changed`);
      assert.equal(s.ghCalls().length, 0, `${name}: gh never ran`);
      assert.deepEqual({ origin: refs(p, p.origin), clone: refs(p, p.clone), status: p.git(["status", "--porcelain", "--untracked-files=all"]) }, before, name);
      assert.equal(refs(p, other), "", `${name}: nothing reached the other repository`);
    } finally {
      p.cleanup();
    }
  }
});

test("O1: the https, ssh and scp forms of the platform repository's address are accepted, case and .git aside", () => {
  for (const url of ["https://github.com/eval-org/eval-platform.git", "https://github.com/Eval-Org/eval-platform", "https://github.com/eval-org/eval-platform/",
    "git@github.com:eval-org/eval-platform.git", "ssh://git@github.com/eval-org/eval-platform.git", "ssh://git@github.com:22/eval-org/eval-platform",
    // GitHub's SSH over the HTTPS port, for a network that blocks port 22.
    "ssh://git@ssh.github.com:443/eval-org/eval-platform.git", "ssh://git@SSH.GitHub.com:443/eval-org/eval-platform"]) {
    assert.equal(repositoryOf(url), "eval-org/eval-platform", url);
  }
  for (const url of ["https://github.com.evil.example/eval-org/eval-platform.git", "https://example.invalid/eval-org/eval-platform.git", "https://github.com/eval-org/eval-platform/extra",
    "https://github.com/eval-org", "file:///tmp/eval-platform.git", "C:/platform/origin.git", "ext::sh -c x", "",
    // ssh.github.com stands for github.com only over ssh on port 443.
    "ssh://git@ssh.github.com/eval-org/eval-platform.git", "ssh://git@ssh.github.com:22/eval-org/eval-platform.git",
    "ssh://git@ssh.github.com:4430/eval-org/eval-platform.git", "git@ssh.github.com:eval-org/eval-platform.git",
    "https://ssh.github.com/eval-org/eval-platform.git", "https://ssh.github.com:443/eval-org/eval-platform.git"]) {
    assert.equal(repositoryOf(url), null, url);
  }
  // Only github.com has that address: an Enterprise host is matched by its own name.
  assert.equal(repositoryOf("ssh://git@ssh.github.com:443/eval-org/eval-platform.git", "ghe.example.com"), null);
  assert.equal(repositoryOf("ssh://git@ghe.example.com:443/eval-org/eval-platform.git", "ghe.example.com"), "eval-org/eval-platform");
});

test("platform_host: github.com by default; a deployment's host decides the origin check and is named to gh", { skip }, async () => {
  const p = platform();
  try {
    const ENTERPRISE = { ...PLATFORM, platform_host: "ghe.example.com" };
    // The default: a github.com origin is the platform repository, an origin on another host is not.
    p.git(["remote", "set-url", "origin", "https://ghe.example.com/eval-org/eval-platform.git"]);
    const defaulted = stubExec(p);
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: defaulted.exec, deployment: PLATFORM }), {
      message: originElsewhere("eval-org/eval-platform")
    });
    assert.equal(defaulted.ghCalls().length, 0);
    // With platform_host set (and no GH_HOST), an origin on that host passes and gh is asked on that host (answered
    // "false" here, so nothing goes further); a github.com origin is refused.
    const accepted = stubExec(p, { gh: { "api repos": "false\n" } });
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: accepted.exec, deployment: ENTERPRISE }), {
      message: noPushAccess("eval-org/eval-platform")
    });
    assert.deepEqual(accepted.ghCalls().map((c) => c.args), [["api", "repos/eval-org/eval-platform", "--hostname", "ghe.example.com", "--jq", ".permissions.push"]]);
    p.git(["remote", "set-url", "origin", PLATFORM_URL]);
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: ENTERPRISE }), {
      message: originElsewhere("eval-org/eval-platform")
    });
    assert.equal(repositoryOf(PLATFORM_URL, "ghe.example.com"), null);
    // A host that is not a bare lower-case host name is a configuration error, also in a deployment passed in.
    for (const bad of ["https://ghe.example.com", "GHE.example.com", "ghe.example.com:8443", "", 7]) {
      await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: { ...PLATFORM, platform_host: bad } }), (err) => {
        assert.ok(err instanceof ConfigError, String(bad));
        assert.match(err.message, /^the deployment passed in platform_host must be a bare lower-case host name/);
        return true;
      });
    }
    // A deployment passed in is held to the whole schema: an unknown field or missing reference_hosts is refused.
    for (const [bad, message] of [[{ ...PLATFORM, extra: 1 }, /has an unknown field/], [{ platform_repo: "eval-org/eval-platform" }, /reference_hosts must be a list/]]) {
      await assert.rejects(planCreate({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: bad }),
        (err) => err instanceof ConfigError && message.test(err.message) && err.message.startsWith("the deployment passed in "));
    }
  } finally {
    p.cleanup();
  }
});

test("platform_host: the pull request is opened on the deployment's host", { skip }, async () => {
  const p = platform();
  try {
    p.git(["remote", "set-url", "origin", ENTERPRISE_URL]);
    const s = stubExec(p, { gh: { "pr create": "https://ghe.example.com/eval-org/eval-platform/pull/9\n" } });
    const result = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: { ...PLATFORM, platform_host: "ghe.example.com" } });
    assert.equal(result.prUrl, "https://ghe.example.com/eval-org/eval-platform/pull/9");
    const pr = s.ghCalls().find((c) => c.args[0] === "pr");
    assert.deepEqual(pr.args.slice(-2), ["--repo", "ghe.example.com/eval-org/eval-platform"]);
    assert.equal(p.git(["rev-parse", BRANCH], p.origin).trim(), result.commit);
  } finally {
    p.cleanup();
  }
});

test("a set GH_HOST does not change where gh points: every gh call names platform_host itself", { skip }, async () => {
  for (const ghHost of ["elsewhere.example.org", "ghe.example.com"]) {
    const p = platform();
    process.env.GH_HOST = ghHost;
    try {
      p.git(["remote", "set-url", "origin", PLATFORM_URL]);
      const s = stubExec(p, { gh: { "pr create": "https://github.com/eval-org/eval-platform/pull/9\n" } });
      const result = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: PLATFORM });
      assert.equal(result.prUrl, "https://github.com/eval-org/eval-platform/pull/9");
      const calls = s.ghCalls().map((c) => c.args);
      assert.deepEqual(calls[0], ["api", "repos/eval-org/eval-platform", "--hostname", "github.com", "--jq", ".permissions.push"]);
      const pr = calls.find((a) => a[0] === "pr");
      assert.deepEqual(pr.slice(-2), ["--repo", "github.com/eval-org/eval-platform"]);
      assert.ok(!calls.flat().some((a) => String(a).includes(ghHost)), "GH_HOST's host is never named to gh");
    } finally {
      delete process.env.GH_HOST;
      p.cleanup();
    }
  }
});

test("O1: an address that applies only on the new branch (includeIf onbranch) is refused before the push, and undone", { skip }, async () => {
  const p = platform();
  try {
    p.git(["remote", "set-url", "origin", PLATFORM_URL]);
    const other = elsewhere(p);
    const extra = join(p.root, "onbranch.gitconfig");
    writeFileSync(extra, `[remote "origin"]\n\tpushurl = ${other.replaceAll("\\", "/")}\n`);
    p.git(["config", "includeIf.onbranch:contribute/**.path", extra.replaceAll("\\", "/")]);
    const before = refs(p, p.origin);
    const s = stubExec(p);
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: PLATFORM }), (err) => {
      assert.ok(err instanceof SubmitRefusal, String(err));
      // The message that names the branch, although the addresses there no longer name the platform repository.
      assert.equal(err.message, `the platform clone's origin points somewhere else on the branch ${BRANCH} than on main (a setting that applies to that branch only); `
        + `remove that setting from the platform clone's git configuration, then submit again; nothing was pushed: the branch ${BRANCH} was deleted and the platform clone is back on main`);
      return true;
    });
    assert.ok(!s.gitCalls().some((c) => c.startsWith("push")), "no push ran");
    assert.equal(refs(p, other), "");
    assert.equal(refs(p, p.origin), before);
    assert.equal(p.git(["symbolic-ref", "--short", "HEAD"]).trim(), "main");
    assert.equal(p.git(["branch", "--list", BRANCH]), "");
    assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "");
    assert.ok(!existsSync(join(p.clone, "content")), "no folder is left behind");
  } finally {
    p.cleanup();
  }
});

// ---- the work folder (review probes J1, P13b, T1) ----------------------------------------------------------------

test("T1: the printed finishing command quotes every value, so a hostile title runs nothing when pasted", { skip }, async () => {
  const p = platform();
  const title = 'Why `date` and $(id) differ; a | b & "c"';
  try {
    const index = join(p.workDir, "index.md");
    writeFileSync(index, readFileSync(index, "utf8").replace(/^title: .*$/m, `title: '${title}'`));
    p.git(["remote", "set-url", "origin", PLATFORM_URL]);
    const s = stubExec(p, { gh: { "pr create": Object.assign(new Error("gh failed"), { code: 1, stderr: "HTTP 502\n" }) } });
    await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: PLATFORM }), (err) => {
      assert.ok(err instanceof SubmitIncomplete, String(err));
      const line = /finish with \(in the platform clone\): (.*)$/m.exec(err.message)[1];
      assert.equal(line, err.finish);
      const words = posixWords(line);
      const bodyFile = words[words.indexOf("--body-file") + 1];
      assert.deepEqual(words, ["gh", "pr", "create", "--base", "main", "--head", BRANCH, "--title", title, "--body-file", bodyFile, "--repo", "github.com/eval-org/eval-platform"]);
      assert.ok(existsSync(bodyFile));
      rmSync(dirname(bodyFile), { recursive: true, force: true });
      return true;
    });
    // The title reached gh as one argument, unchanged.
    const pr = s.ghCalls().find((c) => c.args[0] === "pr");
    assert.equal(pr.args[pr.args.indexOf("--title") + 1], title);
  } finally {
    p.cleanup();
  }
});

test("a successful submission leaves no description file or folder behind", { skip }, async () => {
  const p = platform();
  try {
    const s = stubExec(p);
    await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
    const pr = s.ghCalls().find((c) => c.args[0] === "pr");
    assert.equal(existsSync(dirname(pr.args[pr.args.indexOf("--body-file") + 1])), false);
  } finally {
    p.cleanup();
  }
});

test("P13b: a work manifest whose contribution id differs from index.md's id is refused before anything runs", { skip }, async () => {
  const p = platform();
  try {
    const manifest = join(p.workDir, "a4e.yaml");
    writeFileSync(manifest, readFileSync(manifest, "utf8").replace(`contribution: ${ID}`, "contribution: some-other-id"));
    const s = stubExec(p);
    for (const call of [() => planCreate({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec }),
      () => submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL })]) {
      await assert.rejects(call(), (err) => {
        assert.ok(err instanceof SubmitRefusal, String(err));
        assert.equal(err.message, idMismatch("some-other-id", ID));
        return true;
      });
    }
    assert.equal(s.calls.length, 0, "nothing ran");
  } finally {
    p.cleanup();
  }
});

test("J1: a symbolic link or junction in the work folder is refused with exit 1 and a fix, before anything runs", { skip }, async (t) => {
  const p = platform();
  try {
    const outside = join(p.root, "outside");
    mkdirSync(outside);
    writeFileSync(join(outside, "data.txt"), "outside the work folder\n");
    try {
      symlinkSync(outside, join(p.workDir, "evidence", "linked"), "junction");
    } catch (err) {
      t.skip(`this account cannot make a link (${err.code})`);
      return;
    }
    const s = stubExec(p);
    for (const args of [["submit", p.workDir, "--dry-run"], ["submit", p.workDir]]) {
      const r = await cli(p, [...args, "--handle", "eval-author"], s);
      assert.equal(r.code, 1, r.err);
      assert.equal(r.err, "a4e: not submitted: evidence/linked is a symbolic link; replace evidence/linked with a regular file, or delete it (nothing was planned or sent)\n");
    }
    assert.equal(s.calls.length, 0, "nothing ran");
  } finally {
    p.cleanup();
  }
});

// ---- the command line --------------------------------------------------------------------------------------------

// Runs a4e with the injected exec and a temp A4E home whose config names the clone.
async function cli(p, args, s) {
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

test("a4e submit --dry-run prints the plan as JSON, changes nothing and makes no network call (D1)", { skip }, async () => {
  const p = platform();
  try {
    const s = stubExec(p);
    const r = await cli(p, ["submit", p.workDir, "--dry-run", "--handle", "eval-author"], s);
    assert.equal(r.code, 0, r.err);
    const plan = JSON.parse(r.out);
    assert.equal(plan.branch, BRANCH);
    assert.equal(plan.handle, "eval-author");
    assert.equal(plan.handle_from, "--handle");
    assert.deepEqual(Object.keys(plan).slice(Object.keys(plan).indexOf("handle"), Object.keys(plan).indexOf("handle") + 2), ["handle", "handle_from"]);
    assert.ok(plan.files.includes("reviews/round-01.json"));
    assert.ok(s.gitCalls().every((c) => /^(ls-tree|rev-parse|config|remote get-url)/.test(c)), `reads only: ${s.gitCalls().join(" | ")}`);
    assert.equal(s.ghCalls().length, 0);
    // Without --handle and with no git config a4e.handle, the signed-in gh user is not asked: it is found at submit time.
    const quiet = stubExec(p);
    const unnamed = await cli(p, ["submit", p.workDir, "--dry-run"], quiet);
    assert.equal(unnamed.code, 0, unnamed.err);
    assert.equal(JSON.parse(unnamed.out).handle, null);
    assert.equal(JSON.parse(unnamed.out).handle_from, NO_HANDLE_OFFLINE, "a null handle says why");
    assert.equal(quiet.ghCalls().length, 0, "no gh api user");
    assert.ok(quiet.gitCalls().every((c) => !/^(fetch|ls-remote|push)/.test(c)));
    assert.equal(p.git(["branch", "--list", BRANCH]), "");
    assert.equal(readWork(p.workDir).pull_request, undefined);
  } finally {
    p.cleanup();
  }
});

test("a4e submit opens the pull request, prints its URL and exits 0; a refusal exits 1; a configuration error exits 2", { skip }, async () => {
  const p = platform();
  try {
    const ok = await cli(p, ["submit", p.workDir, "--handle", "eval-author"], stubExec(p));
    assert.equal(ok.code, 0, ok.err);
    assert.match(ok.out, /^pull request opened: https:\/\/github\.com\/eval-org\/eval-platform\/pull\/7\n/);
    assert.match(ok.out, new RegExp(`branch ${BRANCH}, commit [0-9a-f]{7}`));
    assert.match(ok.out, /recorded in a4e\.yaml/);
    assert.match(ok.out, /the platform clone is back on main/);
    const again = await cli(p, ["submit", p.workDir, "--handle", "eval-author"], stubExec(p));
    assert.equal(again.code, 1);
    assert.match(again.err, /^a4e: this work folder already has a pull request \(https:\/\/github\.com\/eval-org\/eval-platform\/pull\/7\); updating it arrives in a later release\n$/);
    const usage = await cli(p, ["submit"], stubExec(p));
    assert.equal(usage.code, 2);
    assert.match(usage.err, /usage: a4e submit <work-dir> \[--dry-run\] \[--handle <login>\]/);
  } finally {
    p.cleanup();
  }
});

test("a4e submit refuses a work folder whose files the safety scan flags with kind and line only, exit 1", { skip }, async () => {
  const p = platform();
  try {
    const key = FAKE_KEY;
    writeFileSync(join(p.workDir, "evidence", "observations", "headers.txt"), `x-api-key: ${key}\n`);
    for (const args of [["submit", p.workDir, "--dry-run"], ["submit", p.workDir]]) {
      const s = stubExec(p);
      const r = await cli(p, [...args, "--handle", "eval-author"], s);
      assert.equal(r.code, 1);
      assert.equal(r.out, "");
      assert.match(r.err, /evidence\/observations\/headers\.txt: secret on line 1/);
      assert.ok(!r.err.includes(key.slice(12)));
      assert.equal(s.calls.length, 0);
    }
  } finally {
    p.cleanup();
  }
});

test("submit is not run without a configured platform: exit 2 naming config set platform", async () => {
  const root = mkdtempSync(join(tmpdir(), "a4e-submit-noplatform-"));
  try {
    const workDir = join(root, "project", ".a4e", "work", ID);
    cpSync(FIXTURE, workDir, { recursive: true });
    const stdout = sink();
    const stderr = sink();
    const exec = async (cmd) => assert.fail(`nothing runs: ${cmd}`);
    const code = await run(["submit", workDir, "--handle", "eval-author"], { stdout, stderr, home: root, exec });
    assert.equal(code, 2);
    assert.match(stderr.text, /run a4e config set platform <path>/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("GIT_GUARD_ENV still blocks every transport; only submit's fetch, ls-remote and push allow https, ssh and file", () => {
  assert.equal(GIT_GUARD_ENV.GIT_ALLOW_PROTOCOL, "none");
  assert.deepEqual(TRANSFER_PROTOCOLS.split(":"), ["https", "ssh", "file"]);
});

test("a transfer call names git's own upload-pack or receive-pack right after its sub-command; nothing else transfers", async () => {
  const seen = [];
  const git = guardedGit(async (cmd, args, options) => { seen.push({ args, env: options.env }); return { stdout: "" }; }, "/clone");
  await git.transfer(["fetch", "--no-recurse-submodules", "origin", "main"]);
  await git.transfer(["ls-remote", "--heads", "origin"]);
  await git.transfer(["push", "--no-verify", "--no-recurse-submodules", "origin", "refs/heads/b:refs/heads/b"]);
  assert.deepEqual(seen.map((s) => s.args.slice(s.args.findIndex((a) => ["fetch", "ls-remote", "push"].includes(a))).slice(0, 2)), [
    ["fetch", "--upload-pack=git-upload-pack"], ["ls-remote", "--upload-pack=git-upload-pack"], ["push", "--receive-pack=git-receive-pack"]
  ]);
  for (const s of seen) assert.equal(s.env.GIT_ALLOW_PROTOCOL, TRANSFER_PROTOCOLS);
  await assert.rejects(git.transfer(["clone", "x"]), /fetch, ls-remote or push/);
  // A fetch or push without --no-recurse-submodules never runs: a submodule setting in the clone could reach elsewhere.
  await assert.rejects(git.transfer(["fetch", "origin", "main"]), /fetch only with --no-recurse-submodules/);
  await assert.rejects(git.transfer(["push", "origin", "refs/heads/b:refs/heads/b"]), /push only with --no-recurse-submodules/);
  assert.equal(seen.length, 3);
});
