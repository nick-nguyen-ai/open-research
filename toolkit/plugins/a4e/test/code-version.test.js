// a4e code-version (Task 30 fix round 4): the one place that decides whether a result's code version can be taken
// from the history. Each test builds a small repository in a temp folder with fixed commit times and a temp HOME,
// runs the command in a child process and checks its exact output.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decideCodeVersion } from "../lib/code-version.mjs";
import { defaultExec } from "../lib/config.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const hasGit = spawnSync("git", ["--version"]).status === 0;
const skip = !hasGit && "git is not installed";
const KEY = ["sk", "ant", "api03", "Zq7Lm2Vx9TpR4wYb8NcK1hGd5FsJ3aUe6OiXt0Bn"].join("-");

const cleanEnv = (extra = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$|GIT_)/i.test(k))), ...extra });

// A child environment for real git: a temp HOME and global config, no system config, and a ceiling so the temp
// folder is never taken for part of a repository above it.
const gitEnv = (home) => cleanEnv({
  A4E_HOME: home, HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(home, ".gitconfig"),
  GIT_CEILING_DIRECTORIES: tmpdir()
});

// A scratch repository at <home>/proj. commit() uses a fixed time a minute after the last one and returns the
// commit's short hash as git log prints it.
function scratch() {
  const home = mkdtempSync(join(tmpdir(), "a4e-cv-"));
  const repo = join(home, "proj");
  mkdirSync(repo);
  let minute = 0;
  const git = (args, { cwd = repo, env = {} } = {}) => {
    const r = spawnSync("git", ["-c", "user.name=Eval Author", "-c", "user.email=eval@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args],
      { cwd, encoding: "utf8", env: { ...gitEnv(home), ...env } });
    assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout;
  };
  git(["init", "-q", "-b", "main", repo], { cwd: home });
  const write = (path, text) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const commit = (message, add = ["-A"]) => {
    git(["add", ...add]);
    const at = `2026-01-01T00:${String(minute++).padStart(2, "0")}:00Z`;
    git(["commit", "-q", "--allow-empty", "-m", message], { env: { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } });
    return git(["log", "-1", "--format=%h"]).trim();
  };
  const cv = (args, { cwd = repo, env = {} } = {}) => {
    const r = spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), "code-version", ...args], { cwd, encoding: "utf8", env: { ...gitEnv(home), ...env } });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  // Stages a symbolic link at `path` pointing to `target` without creating one on disk (Windows needs a privilege for
  // that): the index entry has mode 120000, and with core.symlinks off the working copy is a plain file holding the
  // target, as git for Windows checks a link out.
  const link = (path, target) => {
    git(["config", "core.symlinks", "false"]);
    const hashed = spawnSync("git", ["hash-object", "-w", "--stdin"], { cwd: repo, input: target, encoding: "utf8", env: gitEnv(home) });
    assert.equal(hashed.status, 0, hashed.stderr);
    git(["update-index", "--add", "--cacheinfo", `120000,${hashed.stdout.trim()},${path}`]);
    write(path, target);
  };
  return { home, repo, git, write, commit, cv, link, cleanup: () => rmSync(home, { recursive: true, force: true }) };
}

// The line after an inferred commit, which says what was checked and what could not be.
const CHECKED = "checked: every code file has one committed version up to the result's commit, and git finds no move or copy into any code file and no exact move or copy into the result; not checked: a file moved in with edits from a file deleted in an earlier commit, a copy edited so much that git no longer sees the resemblance, and code brought in from outside the repository\n";
const inferred = (hash) => `inferred from the history (not observed): "${hash}"\n${CHECKED}`;
const notEstablished = (reason) => `not established: ${reason}\n`;
const olderThan = (name) => `older than the current code: ${name} changed after the result's commit; never attribute this result to the current code\n`;

// Runs a check over a fresh scratch repository and always removes it.
function withRepo(fn) {
  const s = scratch();
  try {
    fn(s);
  } finally {
    s.cleanup();
  }
}

const RESULT = "exp/results/out.json";
const CODE = "exp/run.py";
const args = (...code) => ["--result", RESULT, ...code.flatMap((c) => ["--code", c])];

test("1. code v1, result added, code v2, result changed: not established, the code has two versions up to the result's commit", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.commit("code v1");
  s.write(RESULT, "{\"a\": 1}\n");
  s.commit("result");
  s.write(CODE, "v2\n");
  s.commit("code v2");
  s.write(RESULT, "{\"a\": 2}\n");
  s.commit("result again");
  const r = s.cv(args(CODE));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, notEstablished("exp/run.py has 2 committed versions up to the result's commit, so the history cannot show which one produced the result"));
}));

test("2. one commit adds the code and the result together: that commit, inferred", { skip }, () => withRepo((s) => {
  s.write("README.md", "x\n");
  s.commit("start");
  s.write(CODE, "v1\n");
  s.write(RESULT, "{}\n");
  const both = s.commit("code and result");
  const r = s.cv(args(CODE));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, inferred(both));
}));

test("3. one commit modifies the code and adds the result: not established, two versions", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.commit("code v1");
  s.write(CODE, "v2\n");
  s.write(RESULT, "{}\n");
  s.commit("code v2 and result");
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/run.py has 2 committed versions up to the result's commit, so the history cannot show which one produced the result"));
}));

test("4. code v1, code v2, then the result: not established", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.commit("code v1");
  s.write(CODE, "v2\n");
  s.commit("code v2");
  s.write(RESULT, "{}\n");
  s.commit("result");
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/run.py has 2 committed versions up to the result's commit, so the history cannot show which one produced the result"));
}));

test("5. the result is added, the code changes later: the result's commit and the older-than notice, never the later commit", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.commit("code v1");
  s.write(RESULT, "{}\n");
  const result = s.commit("result");
  s.write(CODE, "v2\n");
  const later = s.commit("code v2");
  const r = s.cv(args(CODE));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, inferred(result) + olderThan("exp/run.py"));
  assert.ok(!r.out.includes(later));
  // An uncommitted change to the code is a change after the result's commit too.
  s.git(["reset", "-q", "--hard", result]);
  s.write(CODE, "v2, not committed\n");
  assert.equal(s.cv(args(CODE)).out, inferred(result) + olderThan("exp/run.py"));
}));

test("6. the result is not committed (untracked, ignored or only staged): not established", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.commit("code v1");
  s.write(RESULT, "{}\n");
  assert.equal(s.cv(args(CODE)).out, notEstablished("the result exp/results/out.json is not committed"));
  s.write(".gitignore", "results/\n*.json\n");
  s.commit("ignore results", [".gitignore"]);
  assert.equal(s.cv(args(CODE)).out, notEstablished("the result exp/results/out.json is not committed"), "ignored");
  s.git(["add", "-f", RESULT]);
  assert.equal(s.cv(args(CODE)).out, notEstablished("the result exp/results/out.json is not committed"), "staged only");
}));

test("7. the result is committed with uncommitted changes: not established", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.write(RESULT, "{}\n");
  s.commit("code and result");
  s.write(RESULT, "{\"edited\": true}\n");
  assert.equal(s.cv(args(CODE)).out, notEstablished("the result exp/results/out.json has changes that are not committed"));
  s.git(["add", RESULT]);
  assert.equal(s.cv(args(CODE)).out, notEstablished("the result exp/results/out.json has changes that are not committed"), "staged");
}));

test("7b. a result or code file the index marks assume-unchanged or skip-worktree hides its changes from status: not established", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.write(RESULT, "{}\n");
  s.commit("code and result");
  const hidden = (name) => notEstablished(`${name} is marked in git's index so that its changes are not shown (assume-unchanged or skip-worktree), so its state cannot be known`);
  for (const [flag, path] of [["--assume-unchanged", RESULT], ["--skip-worktree", RESULT], ["--assume-unchanged", CODE], ["--skip-worktree", CODE]]) {
    s.git(["update-index", flag, path]);
    s.write(path, "edited, and hidden from git status\n");
    assert.equal(s.cv(args(CODE)).out, hidden(path), `${flag} ${path}`);
    s.git(["update-index", flag.replace("--", "--no-"), path]);
    s.git(["checkout", "-q", "--", path]);
  }
}));

test("8. several code files, one with two versions: not established, naming that file", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.write("exp/config.yaml", "a: 1\n");
  s.commit("code");
  s.write("exp/config.yaml", "a: 2\n");
  s.commit("config v2");
  s.write(RESULT, "{}\n");
  s.commit("result");
  assert.equal(s.cv(args(CODE, "exp/config.yaml")).out,
    notEstablished("exp/config.yaml has 2 committed versions up to the result's commit, so the history cannot show which one produced the result"));
  assert.equal(s.cv(args(CODE)).out, inferred(s.git(["log", "-1", "--format=%h"]).trim()), "the single-version file alone is inferred");
}));

test("9. the code and the result moved into the folder in one commit: not established", { skip }, () => withRepo((s) => {
  s.write("old/run.py", "v1\n");
  s.write("old/results/out.json", "{}\n");
  s.commit("code and result in old");
  s.git(["mv", "old", "exp"]);
  s.commit("move old to exp");
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/results/out.json was renamed, moved, copied or deleted in its history"));
}));

test("10. a code file renamed, or renamed and edited: not established", { skip }, () => withRepo((s) => {
  s.write("exp/first.py", "a script\nwith lines\n");
  s.commit("first name");
  s.git(["mv", "exp/first.py", CODE]);
  s.commit("rename");
  s.write(RESULT, "{}\n");
  s.commit("result");
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/run.py was renamed, moved, copied or deleted in its history"));
}));

test("10b. a code file renamed and edited in one commit: not established, it may have been moved in", { skip }, () => withRepo((s) => {
  s.write("exp/first.py", "a script\nwith lines\n");
  s.commit("first name");
  s.git(["rm", "-q", "exp/first.py"]);
  s.write(CODE, "a script\nwith lines\nand one more\n");
  s.commit("rename and edit");
  s.write(RESULT, "{}\n");
  s.commit("result");
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/run.py was added in a commit that also deleted files, so it may have been moved in from elsewhere"));
}));

test("10c. a file moved in over two commits: same name deleted earlier, or the same content was there before", { skip }, () => withRepo((s) => {
  s.write("old/run.py", "a script\n");
  s.write("old/other.py", "another script\n");
  s.commit("old scripts");
  s.git(["rm", "-q", "old/run.py", "old/other.py"]);
  s.commit("remove old");
  s.write(CODE, "a script, edited\n");
  s.write("exp/helper.py", "another script\n");
  s.write(RESULT, "{}\n");
  s.commit("new folder");
  assert.equal(s.cv(args(CODE)).out, notEstablished("a file named run.py was deleted before exp/run.py was added, so it may have been moved in from elsewhere"));
  assert.equal(s.cv(args("exp/helper.py")).out,
    notEstablished("exp/helper.py has the same content as a file that was in the repository before it was added, so it may have been moved or copied in"));
}));

test("11. more than 50 commits between the code's first commit and the result's commit: decided on the whole history, nothing cut", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.write("exp/config.yaml", "a: 1\n");
  s.commit("code");
  s.write("exp/config.yaml", "a: 2\n");
  s.commit("config v2");
  // 55 commits that change exp/notes.md, made in one fast-import call, at fixed times.
  let stream = "";
  for (let i = 0; i < 55; i++) {
    const message = `note ${i}`;
    const content = `note ${i}\n`;
    stream += `commit refs/heads/main\ncommitter Eval Author <eval@example.invalid> ${1767229200 + i * 60} +0000\ndata ${message.length}\n${message}\n`
      + `${i === 0 ? "from refs/heads/main^0\n" : ""}M 100644 inline exp/notes.md\ndata ${content.length}\n${content}\n`;
  }
  const imported = spawnSync("git", ["fast-import", "--quiet"], { cwd: s.repo, input: stream, encoding: "utf8", env: gitEnv(s.home) });
  assert.equal(imported.status, 0, imported.stderr);
  s.git(["reset", "-q", "--hard"]);
  assert.equal(s.git(["rev-list", "--count", "HEAD", "--", "exp"]).trim(), "57");
  s.write(RESULT, "{}\n");
  const result = s.commit("result");
  assert.equal(s.cv(args(CODE)).out, inferred(result));
  assert.equal(s.cv(args(CODE, "exp/config.yaml")).out,
    notEstablished("exp/config.yaml has 2 committed versions up to the result's commit, so the history cannot show which one produced the result"));
}));

test("12. a result or code file under a filter attribute: not established", { skip }, () => withRepo((s) => {
  s.write(".gitattributes", "*.json filter=lfs\n");
  s.write(CODE, "v1\n");
  s.write(RESULT, "{}\n");
  s.commit("code and result");
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/results/out.json is stored through a filter such as Git LFS, so its state cannot be known"));
  s.write(".gitattributes", "*.py filter=up\n");
  s.commit("filter the code");
  s.git(["config", "filter.up.clean", "cat"]);
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/run.py is stored through a filter such as Git LFS, so its state cannot be known"));
  s.git(["config", "filter.a=b.clean", "cat"]);
  assert.equal(s.cv(args(CODE)).out, notEstablished("the repository's settings name a file filter that cannot be switched off safely"));
}));

test("13. no repository, or a repository with no commits: not established, exit 0", { skip }, () => withRepo((s) => {
  const plain = join(s.home, "plain");
  mkdirSync(join(plain, "exp", "results"), { recursive: true });
  writeFileSync(join(plain, RESULT), "{}\n");
  writeFileSync(join(plain, CODE), "v1\n");
  const outside = s.cv(args(CODE), { cwd: plain });
  assert.equal(outside.code, 0, outside.err);
  assert.equal(outside.out, notEstablished("the result file is not in a git repository"));
  s.write(CODE, "v1\n");
  s.write(RESULT, "{}\n");
  const fresh = s.cv(args(CODE));
  assert.equal(fresh.code, 0, fresh.err);
  assert.equal(fresh.out, notEstablished("the repository has no commits yet"));
}));

test("14. a secret-looking file name is withheld, never printed, and the answer still stands", { skip }, () => withRepo((s) => {
  const secretCode = `exp/${KEY}.py`;
  s.write(secretCode, "v1\n");
  s.write(RESULT, "{}\n");
  const result = s.commit("code and result");
  s.write(secretCode, "v2\n");
  const r = s.cv(args(secretCode));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, inferred(result) + olderThan("<name withheld: safety scan found secret>"));
  const secretResult = `exp/results/${KEY}.json`;
  s.write(secretResult, "{}\n");
  const u = s.cv(["--result", secretResult, "--code", secretCode]);
  assert.equal(u.out, notEstablished("the result <name withheld: safety scan found secret> is not committed"));
  for (const x of [r, u]) assert.ok(!x.out.includes(KEY) && !x.err.includes(KEY));
  const missing = s.cv(["--result", `exp/${KEY}.txt`, "--code", CODE]);
  assert.equal(missing.code, 2);
  assert.ok(!missing.err.includes(KEY) && missing.out === "", "a usage error never echoes the name");
}));

test("a merge that changes a named file: not established", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.commit("code");
  s.git(["checkout", "-q", "-b", "side"]);
  s.write("exp/side.txt", "side\n");
  s.commit("side work");
  s.git(["checkout", "-q", "main"]);
  s.write("exp/main.txt", "main\n");
  s.commit("main work");
  s.git(["merge", "-q", "--no-ff", "-m", "merge side", "side"], { env: { GIT_AUTHOR_DATE: "2026-01-02T00:00:00Z", GIT_COMMITTER_DATE: "2026-01-02T00:00:00Z" } });
  s.write(RESULT, "{}\n");
  const result = s.commit("result");
  assert.equal(s.cv(args(CODE)).out, inferred(result), "a merge that does not touch the named files does not matter");
  // A merge whose version of the code differs from both parents.
  s.git(["checkout", "-q", "-b", "side2"]);
  s.write("exp/y.txt", "y\n");
  s.commit("y on side");
  s.git(["checkout", "-q", "main"]);
  s.git(["merge", "-q", "--no-ff", "--no-commit", "-s", "ours", "side2"]);
  s.write(CODE, "v2, written in the merge\n");
  s.commit("merge side2, changing the code");
  s.write(RESULT, "{\"after\": true}\n");
  s.commit("result after the merge");
  assert.equal(s.cv(args(CODE)).out, notEstablished("a merge commit changes exp/run.py, so its history is not a single line"));
}));

test("a shallow clone, a partial clone, a repository another account owns, and no git: each not established with its own reason", { skip }, () => withRepo((s) => {
  s.git(["config", "uploadpack.allowFilter", "true"]);
  s.write(CODE, "v1\n");
  s.write(RESULT, "{}\n");
  s.commit("code and result");
  s.write("exp/notes.md", "n\n");
  s.commit("notes");
  const url = pathToFileURL(s.repo).href;
  const shallow = join(s.home, "shallow");
  const partial = join(s.home, "partial");
  s.git(["clone", "-q", "--depth", "1", url, shallow], { cwd: s.home });
  s.git(["clone", "-q", "--filter=blob:none", url, partial], { cwd: s.home });
  assert.equal(s.cv(args(CODE), { cwd: shallow }).out, notEstablished("the repository is a shallow clone, so its history is cut off"));
  assert.equal(s.cv(args(CODE), { cwd: partial }).out, notEstablished("the repository is a partial clone, so parts of its history may be missing"));
  assert.equal(s.cv(args(CODE), { env: { GIT_TEST_ASSUME_DIFFERENT_OWNER: "1" } }).out,
    notEstablished("git refuses to read this repository because another user account owns it"));
  const noGit = s.cv(args(CODE), { env: { PATH: join(s.home, "empty"), Path: join(s.home, "empty") } });
  assert.equal(noGit.code, 0, noGit.err);
  assert.equal(noGit.out, notEstablished("git is not installed"));
  assert.equal(s.cv(args(CODE)).out, inferred(s.git(["log", "-1", "--format=%h", "--", RESULT]).trim()), "the repository itself is decided");
}));

test("usage errors exit 2 with nothing on stdout: missing or repeated options, a missing file, a folder, a path outside the repository, a control character in a name", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.write(RESULT, "{}\n");
  s.commit("code and result");
  const elsewhere = join(s.home, "elsewhere.py");
  writeFileSync(elsewhere, "x\n");
  const other = join(s.home, "other");
  s.git(["init", "-q", "-b", "main", other], { cwd: s.home });
  writeFileSync(join(other, "o.py"), "o\n");
  const cases = [
    [], ["--result", RESULT], ["--code", CODE], ["--result", RESULT, "--result", RESULT, "--code", CODE], ["--result", RESULT, "--code", CODE, "extra"],
    ["--result", "exp/results/none.json", "--code", CODE], ["--result", RESULT, "--code", "exp"], ["--result", RESULT, "--code", elsewhere],
    ["--result", RESULT, "--code", join(other, "o.py")], ["--result", RESULT, "--code", RESULT], ["--result", RESULT, "--code", CODE, "--all"]
  ];
  if (process.platform !== "win32") {
    s.write("exp/bad\nname.py", "x\n");
    cases.push(["--result", RESULT, "--code", "exp/bad\nname.py"]);
  }
  for (const a of cases) {
    const r = s.cv(a);
    assert.equal(r.code, 2, `${JSON.stringify(a)}: ${r.out}`);
    assert.equal(r.out, "");
    assert.match(r.err, /^a4e: /);
  }
}));

test("a repository's log.showRoot, log.follow and diff.relative settings change neither code-version nor history", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.write(RESULT, "{}\n");
  const result = s.commit("code and result, in the first commit");
  s.write(CODE, "v2\n");
  s.commit("code v2");
  const history = () => {
    const r = spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), "history", "exp"], { cwd: s.repo, encoding: "utf8", env: gitEnv(s.home) });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const before = { cv: s.cv(["--result", RESULT, "--code", CODE]).out, history: history() };
  assert.equal(before.cv, inferred(result) + olderThan("exp/run.py"));
  assert.match(before.history, /\n {2}A {2}exp\/run\.py\n/, "the first commit's files are listed from the top level");
  s.git(["config", "log.showRoot", "false"]);
  s.git(["config", "log.follow", "true"]);
  s.git(["config", "diff.relative", "true"]);
  assert.equal(s.cv(["--result", RESULT, "--code", CODE]).out, before.cv);
  assert.equal(history(), before.history);
  // Without the guards these settings do change what log prints.
  const plain = spawnSync("git", ["-C", join(s.repo, "exp"), "log", "--format=%h", "--name-status", "--", "."], { encoding: "utf8", env: gitEnv(s.home) }).stdout;
  assert.ok(!plain.includes("exp/run.py"), "plain git log prints folder-relative paths and hides the first commit's files");
}));

// ---------------------------------------------------------------- fix round 5

test("R5.1 a code or result file stored in the history as a symbolic link: not established, never decided on the link's own history", { skip }, () => withRepo((s) => {
  s.write("lib/real.py", "v1\n");
  s.commit("real v1");
  s.write("lib/real.py", "v2\n");
  s.commit("real v2");
  s.link(CODE, "../lib/real.py");
  s.commit("run.py links to real.py");
  s.write(RESULT, "{}\n");
  s.commit("result");
  assert.equal(s.git(["ls-files", "-s", CODE]).slice(0, 6), "120000", "the code is a link in the index");
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/run.py is stored in the history as a symbolic link or a submodule, not as a file"));
  s.write("data/out.json", "{}\n");
  s.link("exp/results/linked.json", "../../data/out.json");
  s.commit("a linked result");
  assert.equal(s.cv(["--result", "exp/results/linked.json", "--code", "lib/real.py"]).out,
    notEstablished("exp/results/linked.json is stored in the history as a symbolic link or a submodule, not as a file"));
}));

const canSymlink = (() => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-cv-link-"));
  try {
    writeFileSync(join(dir, "a"), "a\n");
    symlinkSync("a", join(dir, "b"));
    return true;
  } catch {
    return false;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
})();

test("R5.1b a code file that is a symbolic link on disk: not established", { skip: skip || (!canSymlink && "this account cannot create a symbolic link") }, () => withRepo((s) => {
  s.write("lib/real.py", "v1\n");
  s.write(RESULT, "{}\n");
  s.commit("real and result");
  symlinkSync("../lib/real.py", join(s.repo, CODE));
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/run.py is a symbolic link, so the history of the file it points to is not read"));
}));

test("R5.2 a code file deleted since is decided from its history; a path never committed and not on disk is a usage error", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.write("exp/helper.py", "h1\n");
  s.commit("code");
  s.write("exp/helper.py", "h2\n");
  s.commit("helper h2");
  s.write(RESULT, "{}\n");
  s.commit("result");
  s.git(["rm", "-q", "exp/helper.py"]);
  s.commit("remove the helper");
  const r = s.cv(args(CODE, "exp/helper.py"));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, notEstablished("exp/helper.py has 2 committed versions up to the result's commit, so the history cannot show which one produced the result") + olderThan("exp/helper.py"));
  const never = s.cv(args(CODE, "exp/never.py"));
  assert.equal(never.code, 2);
  assert.equal(never.out, "");
}));

test("R5.2b a code file with one version, deleted after the result's commit (folder and all): inferred, with the older-than notice", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.write("exp/lib/helper.py", "h1\n");
  s.write(RESULT, "{}\n");
  const result = s.commit("code and result");
  s.git(["rm", "-q", "-r", "exp/lib"]);
  s.commit("remove the helper folder");
  assert.equal(s.cv(args(CODE, "exp/lib/helper.py")).out, inferred(result) + olderThan("exp/lib/helper.py"));
}));

const SCRIPT_V1 = Array.from({ length: 30 }, (_, i) => `step ${i} of the training script, with its own settings ${i * 7}\n`).join("");
const SCRIPT_V2 = SCRIPT_V1.replace("step 3 of", "step three of");

test("R5.3 an edited copy of another file, the old file kept: not established, it looks copied", { skip }, () => withRepo((s) => {
  s.write("scripts/train.py", SCRIPT_V1);
  s.commit("train v1");
  s.write("scripts/train.py", SCRIPT_V2);
  s.commit("train v2");
  s.write(CODE, `${SCRIPT_V2}# tweaked for the experiment\n`);
  s.commit("a tweaked copy");
  s.write(RESULT, "{}\n");
  s.commit("result");
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/run.py looks like it was moved or copied from another file, so its history may start elsewhere"));
}));

test("R5.3b a move with edits after the old file was deleted in an earlier commit: inferred, and the checked line says this was not checked", { skip }, () => withRepo((s) => {
  s.write("scripts/train.py", SCRIPT_V1);
  s.commit("train v1");
  s.write("scripts/train.py", SCRIPT_V2);
  s.commit("train v2");
  s.git(["rm", "-q", "-r", "scripts"]);
  s.commit("remove scripts");
  s.write("src/exp/run.py", `${SCRIPT_V2}# moved here\n`);
  s.commit("the script in its new place");
  s.write("src/exp/results/out.json", "{}\n");
  const result = s.commit("stale result");
  const r = s.cv(["--result", "src/exp/results/out.json", "--code", "src/exp/run.py"]);
  assert.equal(r.out, inferred(result));
  assert.match(r.out, /not checked: a file moved in with edits from a file deleted in an earlier commit/);
}));

test("R5.4 replace refs are ignored, so a grafted history is read as it is", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.commit("code v1");
  s.write(CODE, "v2\n");
  s.commit("code v2");
  s.write(RESULT, "{}\n");
  s.commit("result");
  s.git(["replace", "--graft", "HEAD"]);
  assert.equal(s.cv(args(CODE)).out, notEstablished("exp/run.py has 2 committed versions up to the result's commit, so the history cannot show which one produced the result"));
}));

test("R5.4b a grafts file: not established", { skip }, () => withRepo((s) => {
  s.write(CODE, "v1\n");
  s.commit("code v1");
  s.write(CODE, "v2\n");
  s.commit("code v2");
  s.write(RESULT, "{}\n");
  s.commit("result");
  writeFileSync(join(s.repo, ".git", "info", "grafts"), `${s.git(["rev-parse", "HEAD"]).trim()}\n`);
  assert.equal(s.cv(args(CODE)).out, notEstablished("the repository has a grafts file (info/grafts), which changes what its history shows"));
}));

test("R5.3c the similarity check runs no textconv or external diff the repository configures and leaves the index bytes unchanged", { skip }, () => withRepo((s) => {
  const markers = join(s.home, "markers");
  mkdirSync(markers);
  s.write(".gitattributes", "*.py diff=tc\n");
  s.write("scripts/train.py", SCRIPT_V1);
  s.commit("train");
  s.write(CODE, "a different script\n");
  s.write(RESULT, "{}\n");
  const result = s.commit("code and result");
  s.git(["config", "diff.tc.textconv", `touch '${slash(join(markers, "textconv"))}'; cat`]);
  s.git(["config", "diff.external", `touch '${slash(join(markers, "external"))}'; true`]);
  s.git(["config", "diff.renameLimit", "1"]);
  const index = readFileSync(join(s.repo, ".git", "index"));
  assert.equal(s.cv(args(CODE)).out, inferred(result));
  assert.deepEqual(readdirSync(markers), []);
  assert.ok(readFileSync(join(s.repo, ".git", "index")).equals(index), "the index is unchanged");
  spawnSync("git", ["log", "-1", "-p", "--textconv", "HEAD^"], { cwd: s.repo, encoding: "utf8", env: gitEnv(s.home) });
  spawnSync("git", ["log", "-1", "-p", "--ext-diff", "HEAD"], { cwd: s.repo, encoding: "utf8", env: gitEnv(s.home) });
  assert.deepEqual(readdirSync(markers).sort(), ["external", "textconv"], "plain git log does run both");
}));

// The repository's own config is untrusted. The traps below would fire under plain git status; code-version runs
// status over the named files, which are stat-dirty and under a filter, and nothing fires.
const slash = (path) => path.replace(/\\/g, "/");
const markerCommand = (marker) => `touch '${slash(marker)}'; cat`;

test("code-version runs no fsmonitor, filter or hook the repository configures, and leaves the index bytes unchanged", { skip }, () => withRepo((s) => {
  const markers = join(s.home, "markers");
  const hooks = join(s.home, "hooks");
  mkdirSync(markers);
  mkdirSync(hooks);
  s.write(".gitattributes", "*.py filter=x.y\n*.dat filter=p\n");
  s.write(CODE, "v1\n");
  s.write("exp/data.dat", "data\n");
  s.write("exp/plain.txt", "plain\n");
  s.write(RESULT, "{}\n");
  const commit = s.commit("code and result");
  writeFileSync(join(hooks, "post-index-change"), `#!/bin/sh\ntouch '${slash(join(markers, "hook"))}'\n`);
  chmodSync(join(hooks, "post-index-change"), 0o755);
  writeFileSync(join(s.repo, ".git", "hooks", "post-index-change"), `#!/bin/sh\ntouch '${slash(join(markers, "own-hook"))}'\n`);
  chmodSync(join(s.repo, ".git", "hooks", "post-index-change"), 0o755);
  s.git(["config", "core.fsmonitor", `touch '${slash(join(markers, "fsmonitor"))}'; false`]);
  s.git(["config", "filter.x.y.clean", markerCommand(join(markers, "clean"))]);
  s.git(["config", "filter.x.y.required", "true"]);
  s.git(["config", "filter.p.process", markerCommand(join(markers, "process"))]);
  const later = new Date(Date.now() + 60_000);
  for (const f of [CODE, RESULT, "exp/data.dat", "exp/plain.txt"]) utimesSync(join(s.repo, f), later, later);
  const index = readFileSync(join(s.repo, ".git", "index"));

  const r = s.cv(args(CODE));
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, notEstablished("exp/run.py is stored through a filter such as Git LFS, so its state cannot be known"));
  assert.deepEqual(readdirSync(markers), [], "nothing the repository configures ran");
  assert.ok(readFileSync(join(s.repo, ".git", "index")).equals(index), "the index is unchanged");

  // A code file under no filter: the whole decision runs (rev-parse, config, check-attr, status, log), and still
  // nothing fires, with the hooks folder set in the config as well.
  s.git(["config", "core.hooksPath", slash(hooks)]);
  const whole = s.cv(["--result", RESULT, "--code", "exp/plain.txt"]);
  assert.equal(whole.code, 0, whole.err);
  assert.equal(whole.out, inferred(commit));
  assert.deepEqual(readdirSync(markers), []);
  assert.ok(readFileSync(join(s.repo, ".git", "index")).equals(index), "the index is unchanged");

  spawnSync("git", ["status", "--porcelain"], { cwd: s.repo, encoding: "utf8", env: gitEnv(s.home) });
  assert.deepEqual(readdirSync(markers).sort(), ["clean", "fsmonitor", "hook", "process"], "plain git status does fire each trap");
}));

// Task 31 chore: the 50% copy check is for named code files only. A treatment result that resembles the baseline
// result is the ordinary case and says nothing about which code wrote it.
const scores = (accuracy) => `{\n  "dataset": "faq",\n  "metric": "accuracy",\n  "questions": 200,\n  "split": "test",\n  "accuracy": ${accuracy}\n}\n`;

test("C1 a baseline and a treatment result with the same keys, written by one unchanged script and each committed after it: the treatment result is inferred", { skip }, () => withRepo((s) => {
  s.write(CODE, "the one script\n");
  s.commit("code");
  s.write("exp/results/baseline.json", scores(0.81));
  s.commit("baseline result");
  s.write("exp/results/treatment.json", scores(0.86));
  const treatment = s.commit("treatment result");
  const r = s.cv(["--result", "exp/results/treatment.json", "--code", CODE]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, inferred(treatment));
  // git itself sees the resemblance: the old check flagged exactly this.
  assert.match(s.git(["log", "-1", "-M50%", "-C50%", "--find-copies-harder", "--name-status", "--format="]), /^C\d+\texp\/results\/baseline\.json\texp\/results\/treatment\.json$/m);
}));

test("C1b a result with the same content as an earlier result is still not established by the exact copy check", { skip }, () => withRepo((s) => {
  s.write(CODE, "the one script\n");
  s.commit("code");
  s.write("exp/results/baseline.json", scores(0.81));
  s.commit("baseline result");
  s.write("exp/results/treatment.json", scores(0.81));
  s.commit("treatment result");
  assert.equal(s.cv(["--result", "exp/results/treatment.json", "--code", CODE]).out,
    notEstablished("exp/results/treatment.json was renamed, moved, copied or deleted in its history"));
}));

// git older than 2.31 has no --diff-merges=first-parent: the answer names the version needed, not a git failure.
test("C2 git older than 2.31: not established, naming the git version required", { skip }, async () => {
  const s = scratch();
  try {
    s.write(CODE, "v1\n");
    s.write(RESULT, "{}\n");
    s.commit("code and result");
    const realGit = (cmd, gitArgs, options = {}) => defaultExec(cmd, gitArgs, { ...options, env: { ...options.env, ...gitEnv(s.home) } });
    const calls = [];
    const exec = (cmd, gitArgs, options) => {
      calls.push(gitArgs);
      if (gitArgs.at(-1) === "version") return Promise.resolve({ stdout: "git version 2.30.2\n", stderr: "" });
      return realGit(cmd, gitArgs, options);
    };
    const named = { result: join(s.repo, RESULT), code: [join(s.repo, CODE)] };
    const answer = await decideCodeVersion({ ...named, exec });
    assert.deepEqual(answer, { commit: null, reason: "git 2.31 or later is needed to read the history, and this git is 2.30.2", olderThan: [] });
    assert.equal(calls.filter((a) => a.at(-1) === "version").length, 1, "the version is asked once");
    assert.ok(!calls.some((a) => a.includes("--diff-merges=first-parent")), "no history is read with an option this git lacks");
    assert.equal((await decideCodeVersion({ ...named, exec: realGit })).reason, null, "this machine's git is new enough");
  } finally {
    s.cleanup();
  }
});
