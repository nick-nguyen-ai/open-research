// End-to-end sequences of runs, repairs and code copies (Task 61 fix round 1, Important 2): each one is made the way a
// person or the Implement skill makes it, through the command line in a real git project, and each ends with
// `a4e check` on the work folder finding no C-S3 problem. Every run keeps its own copy of each untracked file it used
// under evidence/code/untracked/<run-id>/, so a later fix, a later copy into evidence/code/ or a later run never makes
// an earlier record wrong. Each test also breaks one earlier copy on purpose, to show that the check would see it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { a4e, isolatedHome } from "./implement-helpers.mjs";

const hasGit = spawnSync("git", ["--version"]).status === 0;
const needsGit = { skip: !hasGit && "git is not installed" };

// A git project with the given files committed, a temporary HOME and no git configuration of the machine's.
function project(files) {
  const work = mkdtempSync(join(tmpdir(), "a4e-e2e-"));
  const { env, cleanup } = isolatedHome();
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: work, encoding: "utf8", env });
    assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  };
  git("init", "-q");
  for (const [key, value] of [["user.name", "e2e-author"], ["user.email", "e2e-author@example.invalid"], ["core.autocrlf", "false"], ["commit.gpgsign", "false"]]) git("config", key, value);
  for (const [path, text] of Object.entries(files)) write(work, path, text);
  git("add", "--", ...Object.keys(files));
  git("commit", "-q", "--no-verify", "-m", "The project as committed");
  return { work, env, cleanup: () => { rmSync(work, { recursive: true, force: true }); cleanup(); } };
}

function write(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

// The C-S3 findings of `a4e check` on a work folder, after giving it a minimal index.md (the check reads a
// contribution only when it has one; its other findings, about the minimal frontmatter, are not these tests' subject).
function codeFindings(p, id) {
  write(p.work, `.a4e/work/${id}/index.md`, "---\ntitle: A minimal index for the check\n---\n\nThe body.\n");
  const r = a4e(["check", `.a4e/work/${id}`, "--json"], p.work, p.env);
  const out = JSON.parse(r.stdout);
  assert.ok(Array.isArray(out.findings), r.stderr);
  return out.findings.filter((f) => f.check === "C-S3");
}

const recordOf = (p, id, runId) => parseYaml(readFileSync(join(p.work, ".a4e", "work", id, "evidence", "runs", `${runId}.yaml`), "utf8"));
const untrackedCopy = (p, id, runId, path) => join(p.work, ".a4e", "work", id, "evidence", "code", "untracked", runId, ...path.split("/"));
const exitedWith = (r, code) => assert.match(r.stdout, new RegExp(`^recorded run \\S+ in [^:]+: the command exited with code ${code}\\b`, "m"), `${r.stdout}\n${r.stderr}`);

// Breaks one copy, shows that the check names it, and puts the bytes back.
function breakingIsSeen(p, id, copy, runId) {
  const bytes = readFileSync(copy);
  writeFileSync(copy, Buffer.concat([bytes, Buffer.from("// changed\n")]));
  const seen = codeFindings(p, id);
  assert.ok(seen.some((f) => f.message.includes(`of run "${runId}"`)), `a changed copy of ${runId} is a C-S3 finding: ${JSON.stringify(seen)}`);
  writeFileSync(copy, bytes);
  assert.deepEqual(codeFindings(p, id), [], "put back, the copy checks again");
}

test("E2E 1: a clean run fails, the script is fixed, the files are copied again into evidence/code/ and a fresh folder, and the rerun succeeds; both records check", needsGit, (t) => {
  const broken = 'import { mkdirSync, writeFileSync } from "node:fs";\nmkdirSync("out", { recursive: true });\nwriteFileSync(proces.argv[2], "hello\\n");\n';
  const fixed = broken.replace("proces.argv", "process.argv");
  const p = project({ "tutorials/hello/hello.mjs": broken, "tutorials/hello/README.md": "# Hello\n\nRun `node hello.mjs out/step-1.txt`.\n" });
  try {
    assert.equal(a4e(["work", "init", ".", "--id", "hello", "--type", "tutorial"], p.work, p.env).status, 0);
    const workCode = join(p.work, ".a4e", "work", "hello", "evidence", "code", "hello.mjs");
    // clean-run.md sections 1 to 4: the files byte for byte into evidence/code/ and the run's fresh folder, then the run.
    const cleanRun = (runId) => {
      mkdirSync(dirname(workCode), { recursive: true });
      copyFileSync(join(p.work, "tutorials", "hello", "hello.mjs"), workCode);
      const fresh = join(p.work, "a4e-clean-runs", "hello", runId);
      mkdirSync(join(fresh, "evidence", "code"), { recursive: true });
      copyFileSync(workCode, join(fresh, "evidence", "code", "hello.mjs"));
      return a4e(["run", "--work-dir", "../../../.a4e/work/hello", "--role", "other", "--id", runId, "--watch", "out", "--", "node", "evidence/code/hello.mjs", "out/step-1.txt"], fresh, p.env);
    };
    const failed = cleanRun("other-01");
    exitedWith(failed, 1);
    assert.match(failed.stderr, /ReferenceError: proces is not defined/);
    // The fix, in the tutorial's own file, then the copies again (clean-run.md section 6) and the next run id.
    writeFileSync(join(p.work, "tutorials", "hello", "hello.mjs"), fixed);
    exitedWith(cleanRun("other-02"), 0);
    const path = (runId) => `a4e-clean-runs/hello/${runId}/evidence/code/hello.mjs`;
    for (const [runId, text] of [["other-01", broken], ["other-02", fixed]]) {
      const code = recordOf(p, "hello", runId).observed.code;
      assert.deepEqual(code.untracked.map((u) => u.path), [path(runId)], `${runId} lists its own fresh folder's file`);
      assert.equal(readFileSync(untrackedCopy(p, "hello", runId, path(runId)), "utf8"), text, `${runId} keeps the bytes it ran`);
    }
    assert.equal(readFileSync(workCode, "utf8"), fixed, "evidence/code/ holds the fixed script");
    assert.deepEqual(codeFindings(p, "hello"), [], "no C-S3 finding: the failed run's record stays true after the fix");
    breakingIsSeen(p, "hello", untrackedCopy(p, "hello", "other-01", path("other-01")), "other-01");
  } finally {
    p.cleanup();
  }
});

test("E2E 2: a live run crashes, its code is copied, the repair is copied again with work copy-code, and the rerun succeeds; both records check", needsGit, (t) => {
  const main = 'import { mkdirSync, writeFileSync } from "node:fs";\nimport { greet } from "./helper.mjs";\nmkdirSync("experiments/greet/results", { recursive: true });\nwriteFileSync("experiments/greet/results/out.json", JSON.stringify({ text: greet("ticket") }) + "\\n");\n';
  const broken = "export function greet(name) {\n  return `hello ${nme}`;\n}\n";
  const fixed = broken.replace("${nme}", "${name}");
  const p = project({ "experiments/greet/main.mjs": main });
  try {
    assert.equal(a4e(["work", "init", ".", "--id", "greet", "--type", "technical-report"], p.work, p.env).status, 0);
    // The new file the plan names, made with Write: untracked, so each run keeps its own copy.
    write(p.work, "experiments/greet/helper.mjs", broken);
    const run = (runId) => a4e(["run", "--work-dir", ".a4e/work/greet", "--role", "treatment", "--id", runId, "--watch", "experiments/greet/results", "--", "node", "experiments/greet/main.mjs"], p.work, p.env);
    const copy = () => a4e(["work", "copy-code", ".a4e/work/greet", "experiments/greet/main.mjs", "experiments/greet/helper.mjs"], p.work, p.env);
    const crashed = run("treatment-01");
    exitedWith(crashed, 1);
    assert.match(crashed.stderr, /ReferenceError: nme is not defined/);
    // experiment-plan.md section 9: copy what the runs used, after a crash too.
    const first = copy();
    assert.equal(first.status, 0, first.stderr);
    assert.equal(first.stdout, "copied experiments/greet/main.mjs to evidence/code/experiments/greet/main.mjs\ncopied experiments/greet/helper.mjs to evidence/code/experiments/greet/helper.mjs\n");
    // The repair (section 7), copied again: the other bytes are replaced, the same bytes are not copied again.
    write(p.work, "experiments/greet/helper.mjs", fixed);
    const again = copy();
    assert.equal(again.status, 0, again.stderr);
    assert.equal(again.stdout, "not copied experiments/greet/main.mjs: evidence/code/experiments/greet/main.mjs holds it already\ncopied experiments/greet/helper.mjs to evidence/code/experiments/greet/helper.mjs, replacing the other bytes it held\n");
    exitedWith(run("treatment-02"), 0);
    for (const [runId, text] of [["treatment-01", broken], ["treatment-02", fixed]]) {
      assert.deepEqual(recordOf(p, "greet", runId).observed.code.untracked.map((u) => u.path), ["experiments/greet/helper.mjs"]);
      assert.equal(readFileSync(untrackedCopy(p, "greet", runId, "experiments/greet/helper.mjs"), "utf8"), text, `${runId} keeps the helper it ran`);
    }
    assert.equal(readFileSync(join(p.work, ".a4e/work/greet/evidence/code/experiments/greet/helper.mjs"), "utf8"), fixed);
    assert.deepEqual(codeFindings(p, "greet"), [], "no C-S3 finding: the crashed run's record stays true after the repair and the copy");
    breakingIsSeen(p, "greet", untrackedCopy(p, "greet", "treatment-01", "experiments/greet/helper.mjs"), "treatment-01");
  } finally {
    p.cleanup();
  }
});

test("E2E 3: run A succeeds and its code is copied, then a later repair edits a file A captured and is copied again; A's record still checks", needsGit, (t) => {
  const main = 'import { mkdirSync, writeFileSync } from "node:fs";\nimport { score } from "./rules.mjs";\nconst role = process.argv[2];\nmkdirSync("experiments/route/results", { recursive: true });\nwriteFileSync(`experiments/route/results/${role}.json`, JSON.stringify({ f1: score(role) }) + "\\n");\n';
  const before = 'export function score(role) {\n  if (role === "treatment") return undefinedRules.length;\n  return 0.7;\n}\n';
  const after = before.replace("undefinedRules.length", "0.8");
  const p = project({ "experiments/route/main.mjs": main });
  try {
    assert.equal(a4e(["work", "init", ".", "--id", "route", "--type", "technical-report"], p.work, p.env).status, 0);
    write(p.work, "experiments/route/rules.mjs", before);
    const run = (role, runId) => a4e(["run", "--work-dir", ".a4e/work/route", "--role", role, "--id", runId, "--watch", "experiments/route/results", "--", "node", "experiments/route/main.mjs", role], p.work, p.env);
    const copy = () => a4e(["work", "copy-code", ".a4e/work/route", "experiments/route/main.mjs", "experiments/route/rules.mjs"], p.work, p.env);
    exitedWith(run("baseline", "baseline-01"), 0);
    assert.equal(copy().status, 0, "run A's code copied: evidence/code/ now holds the bytes A captured");
    exitedWith(run("treatment", "treatment-01"), 1);
    // The repair edits rules.mjs, the file A captured; the copy replaces it in evidence/code/, and section 7 has A made again.
    write(p.work, "experiments/route/rules.mjs", after);
    assert.match(copy().stdout, /copied experiments\/route\/rules\.mjs to evidence\/code\/experiments\/route\/rules\.mjs, replacing the other bytes it held/);
    exitedWith(run("treatment", "treatment-02"), 0);
    exitedWith(run("baseline", "baseline-02"), 0);
    const a = recordOf(p, "route", "baseline-01").observed.code;
    assert.deepEqual(a.untracked.map((u) => u.path), ["experiments/route/rules.mjs"]);
    assert.equal(readFileSync(untrackedCopy(p, "route", "baseline-01", "experiments/route/rules.mjs"), "utf8"), before, "A keeps the rules it ran");
    assert.deepEqual(codeFindings(p, "route"), [], "no C-S3 finding: A's record still checks after the repair and the new copy");
    breakingIsSeen(p, "route", untrackedCopy(p, "route", "baseline-01", "experiments/route/rules.mjs"), "baseline-01");
  } finally {
    p.cleanup();
  }
});

test("E2E 3b: the code is copied first, so the file run A captures is also in evidence/code/ when A runs; a later repair replaces it there, and A's record still checks (Task 61 fix round 2)", needsGit, (t) => {
  const main = 'import { mkdirSync, writeFileSync } from "node:fs";\nimport { score } from "./rules.mjs";\nconst role = process.argv[2];\nmkdirSync("experiments/route/results", { recursive: true });\nwriteFileSync(`experiments/route/results/${role}.json`, JSON.stringify({ f1: score(role) }) + "\\n");\n';
  const before = 'export function score(role) {\n  if (role === "treatment") return undefinedRules.length;\n  return 0.7;\n}\n';
  const after = before.replace("undefinedRules.length", "0.8");
  const p = project({ "experiments/route/main.mjs": main });
  try {
    assert.equal(a4e(["work", "init", ".", "--id", "route", "--type", "technical-report"], p.work, p.env).status, 0);
    write(p.work, "experiments/route/rules.mjs", before);
    const run = (role, runId) => a4e(["run", "--work-dir", ".a4e/work/route", "--role", role, "--id", runId, "--watch", "experiments/route/results", "--", "node", "experiments/route/main.mjs", role], p.work, p.env);
    const copy = () => a4e(["work", "copy-code", ".a4e/work/route", "experiments/route/main.mjs", "experiments/route/rules.mjs"], p.work, p.env);
    const held = join(p.work, ".a4e/work/route/evidence/code/experiments/route/rules.mjs");
    assert.equal(copy().status, 0, "the code is copied before any run");
    assert.equal(readFileSync(held, "utf8"), before, "evidence/code/ holds the rules A is about to run");
    exitedWith(run("baseline", "baseline-01"), 0);
    exitedWith(run("treatment", "treatment-01"), 1);
    write(p.work, "experiments/route/rules.mjs", after);
    assert.match(copy().stdout, /copied experiments\/route\/rules\.mjs to evidence\/code\/experiments\/route\/rules\.mjs, replacing the other bytes it held/);
    assert.equal(readFileSync(held, "utf8"), after, "the repair replaced the file A captured in evidence/code/");
    exitedWith(run("treatment", "treatment-02"), 0);
    exitedWith(run("baseline", "baseline-02"), 0);
    const a = recordOf(p, "route", "baseline-01").observed.code;
    assert.deepEqual(a.untracked.map((u) => u.path), ["experiments/route/rules.mjs"]);
    assert.equal(readFileSync(untrackedCopy(p, "route", "baseline-01", "experiments/route/rules.mjs"), "utf8"), before, "A keeps its own copy of the rules it ran, not a pointer into evidence/code/");
    assert.deepEqual(codeFindings(p, "route"), [], "no C-S3 finding: A's record still checks after the repair replaced the file in evidence/code/");
    breakingIsSeen(p, "route", untrackedCopy(p, "route", "baseline-01", "experiments/route/rules.mjs"), "baseline-01");
  } finally {
    p.cleanup();
  }
});
