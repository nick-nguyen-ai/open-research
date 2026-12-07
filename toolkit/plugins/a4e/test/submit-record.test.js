// Recording a pull request the author opened by hand (Task 62 fix round 1): after `gh pr create` fails, submit stops
// with the branch pushed and prints the finishing command; once the author has run it, `a4e submit <work-dir> --record
// <number>` checks the pull request on GitHub and the commit in the platform clone, and writes pull_request into
// a4e.yaml, so the next submit updates that pull request. Every test runs real git on a disposable platform
// (submit-helpers.mjs) with a gh stub.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SubmitIncomplete, SubmitRefusal, localBranchExists, recordPullRequest, remoteBranchExists, submit } from "../lib/submit.mjs";
import { readWork } from "../lib/work.mjs";
import { BRANCH, LOCAL, cli, platform, skip, stubExec } from "./submit-helpers.mjs";

const URL_7 = "https://github.com/eval-org/eval-platform/pull/7";
const view = (fields = {}) => `${JSON.stringify({ state: "OPEN", headRefName: BRANCH, url: URL_7, isCrossRepository: false, ...fields })}\n`;
const noNetwork = () => Object.assign(new Error("gh failed"), { code: 1, stderr: "error connecting to api.github.com\n" });

// Submits with gh pr create failing: the branch is pushed, the submission stops. Returns the error.
async function stopped(p) {
  let caught;
  await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p, { gh: { "pr create": noNetwork() } }).exec, deployment: LOCAL }), (err) => {
    caught = err;
    return err instanceof SubmitIncomplete;
  });
  return caught;
}

const record = (p, s, number = 7) => recordPullRequest({ workDir: p.workDir, platformDir: p.clone, number, exec: s.exec, deployment: LOCAL });
const tip = (p, ref) => p.git(["rev-parse", ref], p.origin).trim();

test("after gh pr create fails, the message names the record command; recorded, the pull request is updated by the next submit", { skip }, async () => {
  const p = platform();
  try {
    const err = await stopped(p);
    assert.match(err.message, /\nfinish with \(in the platform clone\): gh pr create --base main --head 'contribute\/temperature-zero-reruns-differ' /);
    assert.match(err.message, /\nthen record the pull request in this work folder: a4e submit <work folder> --record <the number gh printed>$/);
    assert.equal(readWork(p.workDir).pull_request, undefined);
    const pushed = tip(p, BRANCH);
    // The author runs gh pr create by hand (GitHub now has #7), then records it.
    const s = stubExec(p, { gh: { "pr view": view() } });
    const result = await record(p, s);
    assert.deepEqual(result, { number: 7, url: URL_7, branch: BRANCH, head_commit: pushed });
    assert.deepEqual(readWork(p.workDir).pull_request, result);
    assert.deepEqual(s.ghCalls().map((c) => c.args.join(" ")), ["pr view 7 --json state,headRefName,url,isCrossRepository"]);
    // The next submit asks for #7's state and updates it with one new commit on the same branch.
    const file = join(p.workDir, "index.md");
    writeFileSync(file, readFileSync(file, "utf8").replace("We did not try any other value of `temperature`.", "We did not try any other value of `temperature`, nor another model."));
    const next = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
    assert.equal(next.operation, "update");
    assert.equal(p.git(["rev-parse", `${tip(p, BRANCH)}^`], p.origin).trim(), pushed);
    assert.equal(readWork(p.workDir).pull_request.head_commit, tip(p, BRANCH));
  } finally {
    p.cleanup();
  }
});

test("record keeps the author's own commit when an editor pushed after it, so the next update still sees the editor's commit", { skip }, async () => {
  const p = platform();
  try {
    await stopped(p);
    const pushed = tip(p, BRANCH);
    const dir = join(p.root, "editor");
    p.git(["clone", "-q", "--branch", BRANCH, p.origin, dir], p.root);
    writeFileSync(join(dir, "NOTE.md"), "an editor's change\n");
    p.git(["add", "-A"], dir);
    p.git(["-c", "user.name=An Editor", "-c", "user.email=editor@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "editor"], dir);
    p.git(["push", "-q", "origin", BRANCH], dir);
    assert.notEqual(tip(p, BRANCH), pushed);
    const result = await record(p, stubExec(p, { gh: { "pr view": view() } }));
    assert.equal(result.head_commit, pushed, "the commit submit pushed, not the branch's newest");
  } finally {
    p.cleanup();
  }
});

test("record refuses a pull request that is not this submission's, and writes nothing", { skip }, async () => {
  const p = platform();
  try {
    await stopped(p);
    const cases = [
      ["another branch", view({ headRefName: "contribute/another-note" }), /pull request #7 is on the branch contribute\/another-note, not contribute\/temperature-zero-reruns-differ or revise\/temperature-zero-reruns-differ-<n>/],
      ["main", view({ headRefName: "main" }), /is on the branch main, not/],
      ["closed", view({ state: "CLOSED" }), /pull request #7 is closed/],
      ["merged", view({ state: "MERGED" }), /pull request #7 is merged/],
      ["from a fork", view({ isCrossRepository: true }), /from a fork/],
      ["another number's address", view({ url: "https://github.com/eval-org/eval-platform/pull/8" }), /gh pr view gave no pull request address for #7/],
      ["no answer", "not json\n", /gh pr view gave no pull request address for #7/]
    ];
    for (const [name, answer, message] of cases) {
      await assert.rejects(record(p, stubExec(p, { gh: { "pr view": answer } })), (err) => {
        assert.ok(err instanceof SubmitRefusal, `${name}: ${err}`);
        assert.match(err.message, message, name);
        assert.match(err.message, /nothing was recorded/, name);
        return true;
      });
      assert.equal(readWork(p.workDir).pull_request, undefined, name);
    }
    // gh cannot be reached: a plain failure, nothing recorded.
    await assert.rejects(record(p, stubExec(p, { gh: { "pr view": noNetwork() } })), (err) => !(err instanceof SubmitRefusal) && /could not read pull request #7/.test(err.message));
    assert.equal(readWork(p.workDir).pull_request, undefined);
  } finally {
    p.cleanup();
  }
});

test("record refuses when the platform clone has no branch submit pushed, or when that commit is not on the pull request's branch", { skip }, async () => {
  const p = platform();
  try {
    // No submission yet: there is no local branch to take the commit from.
    await assert.rejects(record(p, stubExec(p, { gh: { "pr view": view() } })), (err) => err instanceof SubmitRefusal
      && /the platform clone has no branch contribute\/temperature-zero-reruns-differ/.test(err.message) && /nothing was recorded/.test(err.message));
    await stopped(p);
    // The branch on GitHub was replaced by a history without the pushed commit.
    const dir = join(p.root, "rewriter");
    p.git(["clone", "-q", p.origin, dir], p.root);
    p.git(["switch", "-q", "-c", BRANCH], dir);
    writeFileSync(join(dir, "OTHER.md"), "other\n");
    p.git(["add", "-A"], dir);
    p.git(["-c", "user.name=x", "-c", "user.email=x@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "other"], dir);
    p.git(["push", "-q", "--force", "origin", BRANCH], dir);
    await assert.rejects(record(p, stubExec(p, { gh: { "pr view": view() } })), (err) => err instanceof SubmitRefusal
      && /does not hold the commit your submission pushed \([0-9a-f]{7}\)/.test(err.message));
    assert.equal(readWork(p.workDir).pull_request, undefined);
  } finally {
    p.cleanup();
  }
});

test("a4e submit --record prints what it recorded, refuses a bad number as usage, and a refusal exits 1", { skip }, async () => {
  const p = platform();
  try {
    await stopped(p);
    for (const bad of [["--record", "0"], ["--record", "seven"], ["--record", "7", "--dry-run"]]) {
      const r = await cli(p, ["submit", p.workDir, ...bad], stubExec(p, { gh: { "pr view": view() } }));
      assert.equal(r.code, 2, `${bad.join(" ")}: ${r.err}`);
      assert.match(r.err, /usage: a4e submit <work-dir> \[--dry-run\] \[--handle <login>\] \| --record <number>/);
    }
    const refused = await cli(p, ["submit", p.workDir, "--record", "7"], stubExec(p, { gh: { "pr view": view({ headRefName: "main" }) } }));
    assert.equal(refused.code, 1);
    assert.match(refused.err, /^a4e: not recorded: pull request #7 is on the branch main/);
    const r = await cli(p, ["submit", p.workDir, "--record", "7"], stubExec(p, { gh: { "pr view": view() } }));
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out, `recorded in a4e.yaml: pull request #7 (${URL_7}), branch ${BRANCH}, commit ${tip(p, BRANCH).slice(0, 7)}\n`);
  } finally {
    p.cleanup();
  }
});

test("the branch-exists refusals name the record command for a pull request opened by hand", () => {
  for (const message of [remoteBranchExists(BRANCH), localBranchExists(BRANCH)]) {
    assert.match(message, /a4e submit <work folder> --record <number>/, message);
  }
  assert.ok(remoteBranchExists(BRANCH).startsWith(`the platform repository already has a branch ${BRANCH}, left by an earlier pull request;`));
});
