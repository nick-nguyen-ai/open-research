// a4e submit when the work folder records a pull request (Task 62): gh pr view decides the operation (ruling 2), and an
// open pull request is updated. An update keeps what an editor pushed to the branch (independent scorecards and
// rulings, rulings 1), never force-pushes, and refuses any other change pushed since the last submission. Every test
// first opens the pull request with a real create on a disposable platform (submit-helpers.mjs), so the branch, its
// commit and a4e.yaml's record are the ones submit itself made. Also here: a4e status, which reads the CI result back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { REPORT_MARKER, renderReport } from "../checks/a4e-checks.mjs";
import { CI_REPORT_MARKER, SubmitError, SubmitRefusal, noRecordedPullRequest, parseCiReport, planSubmit, status, submit, update } from "../lib/submit.mjs";
import { readWork, updateWork } from "../lib/work.mjs";
import { BRANCH, ID, LOCAL, PLATFORM, cli, platform, skip, stubExec } from "./submit-helpers.mjs";

const DEST = `content/contributions/${ID}`;
const RULING = `content/records/rulings/${ID}--1.yaml`;
const INDEPENDENT = `${DEST}/reviews/independent/round-01.json`;

// Opens the pull request with a real create and returns its record in a4e.yaml.
async function opened(p) {
  const result = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
  assert.equal(result.operation, "create");
  return readWork(p.workDir).pull_request;
}

// Someone else (an editor) clones the origin, switches to `branch`, writes `files` ({ path: text, or null to delete })
// and pushes one commit with `message`. Returns the commit.
function pushAsOther(p, files, message, branch = BRANCH) {
  const dir = join(p.root, `other-${Math.random().toString(16).slice(2)}`);
  p.git(["clone", "-q", p.origin, dir], p.root);
  p.git(["switch", "-q", branch], dir);
  for (const [path, text] of Object.entries(files)) {
    const file = join(dir, ...path.split("/"));
    if (text === null) {
      rmSync(file);
    } else {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    }
  }
  p.git(["add", "-A"], dir);
  p.git(["-c", "user.name=An Editor", "-c", "user.email=editor@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", message], dir);
  p.git(["push", "-q", "origin", branch], dir);
  return p.git(["rev-parse", "HEAD"], dir).trim();
}

// The author's change after the first submission: a sentence added to the Limitations section.
const LATER = "We did not try any other value of `temperature`. We sent all five requests from one machine.";
function editWork(p) {
  const file = join(p.workDir, "index.md");
  const before = readFileSync(file, "utf8");
  const after = before.replace("We did not try any other value of `temperature`.", LATER);
  assert.notEqual(after, before);
  writeFileSync(file, after);
}

const show = (p, rev, path) => p.git(["show", `${rev}:${path}`], p.origin);
const pushes = (s) => s.gitCalls().filter((c) => c.startsWith("push "));
const FORCE = /(^|\s)(--force\S*|-f|--mirror|\+\S*)(\s|$)/;

test("an update keeps the editor's reviews/independent file and commit", { skip }, async () => {
  const p = platform();
  try {
    const recorded = await opened(p);
    const independent = `{"editor": "an independent scorecard"}\n`;
    const editor = pushAsOther(p, { [INDEPENDENT]: independent }, "independent run");
    editWork(p);
    const s = stubExec(p);
    const result = await update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
    assert.equal(result.operation, "update");
    const head = p.git(["rev-parse", BRANCH], p.origin).trim();
    assert.equal(result.commit, head);
    // The new commit sits on top of the editor's, which sits on top of the first submission: nothing was rewritten.
    assert.equal(p.git(["rev-parse", `${head}^`], p.origin).trim(), editor);
    assert.equal(p.git(["rev-parse", `${editor}^`], p.origin).trim(), recorded.head_commit);
    assert.equal(show(p, head, INDEPENDENT), independent, "the independent scorecard is kept as on the branch");
    assert.match(show(p, head, `${DEST}/index.md`), /We sent all five requests from one machine\./, "the author's change is in");
    assert.equal(p.git(["log", "--format=%s", "-1", head], p.origin), `update: ${ID}\n`);
    // a4e.yaml records the new head; the number, address and branch stay.
    assert.deepEqual(readWork(p.workDir).pull_request, { ...recorded, head_commit: head });
    // The clone is back on main, clean; no pull request was opened.
    assert.equal(p.git(["symbolic-ref", "--short", "HEAD"]).trim(), "main");
    assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "");
    assert.ok(!s.ghCalls().some((c) => c.args[0] === "pr" && c.args[1] === "create"));
  } finally {
    p.cleanup();
  }
});

test("an update keeps an editor's ruling file and commit", { skip }, async () => {
  const p = platform();
  try {
    await opened(p);
    const ruling = "contribution: temperature-zero-reruns-differ\ntrigger: reviewer-split\n";
    const editor = pushAsOther(p, { [RULING]: ruling, [INDEPENDENT]: "{}\n" }, "ruling and independent run");
    editWork(p);
    const result = await update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
    assert.equal(p.git(["rev-parse", `${result.commit}^`], p.origin).trim(), editor);
    assert.equal(show(p, result.commit, RULING), ruling, "the ruling is kept as on the branch");
    assert.equal(show(p, result.commit, INDEPENDENT), "{}\n");
    // The update changed only the contribution's own folder.
    const changed = p.git(["diff", "--name-only", editor, result.commit], p.origin).split("\n").filter(Boolean);
    assert.deepEqual(changed, [`${DEST}/index.md`]);
  } finally {
    p.cleanup();
  }
});

test("an update never force-pushes", { skip }, async () => {
  const p = platform();
  try {
    await opened(p);
    pushAsOther(p, { [INDEPENDENT]: "{}\n" }, "independent run");
    editWork(p);
    const s = stubExec(p);
    const result = await update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
    const [push, ...more] = pushes(s);
    assert.equal(more.length, 0, "one push");
    assert.doesNotMatch(push, FORCE, push);
    assert.equal(push, `push --no-verify --no-follow-tags --no-recurse-submodules origin ${result.commit}:refs/heads/${BRANCH}`);
    // A push the origin refuses as not a fast-forward is a plain failure, never retried with force: nothing is
    // recorded and gh is asked nothing more than the pull request's state (a failed push of a first submission is
    // evals/contribute/network-failure).
    const q = platform();
    try {
      const recorded = await opened(q);
      editWork(q);
      const t = stubExec(q, {
        failGit: (args) => (args[0] === "push" ? Object.assign(new Error("rejected"), { code: 1, stderr: " ! [rejected] (non-fast-forward)\n" }) : null)
      });
      await assert.rejects(update({ workDir: q.workDir, platformDir: q.clone, handle: "eval-author", exec: t.exec, deployment: LOCAL }), (err) => {
        assert.ok(err instanceof SubmitError && !(err instanceof SubmitRefusal), String(err));
        assert.match(err.message, /non-fast-forward/);
        assert.match(err.message, /nothing was pushed/);
        return true;
      });
      assert.equal(pushes(t).length, 1, "no second push");
      assert.deepEqual(readWork(q.workDir).pull_request, recorded, "a4e.yaml still records the last submission");
      assert.deepEqual(t.ghCalls().map((c) => c.args.join(" ")), [`pr view ${recorded.number} --json state`]);
      assert.equal(q.git(["symbolic-ref", "--short", "HEAD"]).trim(), "main");
      assert.equal(q.git(["status", "--porcelain", "--untracked-files=all"]), "");
    } finally {
      q.cleanup();
    }
  } finally {
    p.cleanup();
  }
});

test("an update refuses when another person pushed a change to index.md since the last submission", { skip }, async () => {
  const p = platform();
  try {
    const recorded = await opened(p);
    const other = pushAsOther(p, { [`${DEST}/index.md`]: "someone else's text\n" }, "Reword the summary");
    editWork(p);
    const s = stubExec(p);
    await assert.rejects(update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitRefusal, String(err));
      assert.match(err.message, new RegExp(`${other.slice(0, 7)} "Reword the summary" \\(${DEST}/index\\.md\\)`));
      assert.match(err.message, /nothing was changed/);
      return true;
    });
    assert.equal(p.git(["rev-parse", BRANCH], p.origin).trim(), other, "nothing pushed");
    assert.equal(pushes(s).length, 0);
    assert.equal(readWork(p.workDir).pull_request.head_commit, recorded.head_commit);
    assert.equal(p.git(["symbolic-ref", "--short", "HEAD"]).trim(), "main");
    assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "");
  } finally {
    p.cleanup();
  }
});

test("an update refuses a commit that touches a ruling file and index.md together", { skip }, async () => {
  const p = platform();
  try {
    await opened(p);
    const other = pushAsOther(p, { [RULING]: "trigger: update\n", [`${DEST}/index.md`]: "changed\n" }, "ruling and a change");
    editWork(p);
    const s = stubExec(p);
    await assert.rejects(update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitRefusal, String(err));
      assert.match(err.message, new RegExp(`${other.slice(0, 7)} "ruling and a change" \\(${DEST}/index\\.md\\)`), "only the path outside is named");
      return true;
    });
    assert.equal(pushes(s).length, 0);
    // A ruling for another contribution is outside too.
    const q = platform();
    try {
      await opened(q);
      pushAsOther(q, { "content/records/rulings/another-note--1.yaml": "x: 1\n" }, "another ruling");
      editWork(q);
      await assert.rejects(update({ workDir: q.workDir, platformDir: q.clone, handle: "eval-author", exec: stubExec(q).exec, deployment: LOCAL }),
        /content\/records\/rulings\/another-note--1\.yaml/);
    } finally {
      q.cleanup();
    }
  } finally {
    p.cleanup();
  }
});

test("an update refuses a branch whose recorded commit is no longer on it (rewritten history)", { skip }, async () => {
  const p = platform();
  try {
    await opened(p);
    // The branch is replaced with one that does not contain the recorded commit.
    p.git(["push", "-q", "--force", "origin", `main:refs/heads/${BRANCH}`]);
    editWork(p);
    const s = stubExec(p);
    await assert.rejects(update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitRefusal, String(err));
      assert.match(err.message, /no longer holds the commit of your last submission/);
      return true;
    });
    assert.equal(pushes(s).length, 0);
  } finally {
    p.cleanup();
  }
});

test("an update without a recorded pull request is refused with a pointer to create", { skip }, async () => {
  const p = platform();
  try {
    const s = stubExec(p);
    await assert.rejects(update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitRefusal, String(err));
      assert.equal(err.message, noRecordedPullRequest);
      return true;
    });
    assert.match(noRecordedPullRequest, /a4e submit/);
    assert.match(noRecordedPullRequest, /opens one/);
    assert.equal(s.calls.length, 0, "nothing ran");
  } finally {
    p.cleanup();
  }
});

test("an update refuses a recorded branch that is not this contribution's (a4e.yaml is not trusted alone)", { skip }, async () => {
  const p = platform();
  try {
    const recorded = await opened(p);
    for (const branch of ["main", "contribute/another-note", `revise/${ID}`, `revise/${ID}-0x`, "refs/heads/main"]) {
      updateWork(p.workDir, { pull_request: { ...recorded, branch } });
      const s = stubExec(p);
      await assert.rejects(update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
        assert.ok(err instanceof SubmitRefusal, `${branch}: ${err}`);
        assert.match(err.message, /is not a branch this command makes/);
        return true;
      }, branch);
      assert.equal(pushes(s).length, 0);
    }
    updateWork(p.workDir, { pull_request: { ...recorded, head_commit: "not-a-commit" } });
    await assert.rejects(update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL }),
      /head_commit .* is not a commit id/);
  } finally {
    p.cleanup();
  }
});

test("an update with nothing new to push is refused and changes nothing", { skip }, async () => {
  const p = platform();
  try {
    const recorded = await opened(p);
    const s = stubExec(p);
    await assert.rejects(update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitRefusal, String(err));
      assert.match(err.message, /already holds this work folder/);
      return true;
    });
    assert.equal(pushes(s).length, 0);
    assert.equal(p.git(["rev-parse", BRANCH], p.origin).trim(), recorded.head_commit);
    assert.equal(p.git(["symbolic-ref", "--short", "HEAD"]).trim(), "main");
    assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "");
  } finally {
    p.cleanup();
  }
});

test("an update removes on the branch a file the work folder no longer holds, and refuses one that drops a submitted round", { skip }, async () => {
  const p = platform();
  try {
    await opened(p);
    rmSync(join(p.workDir, "evidence", "observations", "reruns-2026-11-20.txt"));
    writeFileSync(join(p.workDir, "evidence", "observations", "reruns.txt"), readFileSync(join(p.clone, "README.md")));
    const claims = join(p.workDir, "evidence", "claims.yaml");
    writeFileSync(claims, readFileSync(claims, "utf8").replace("observations/reruns-2026-11-20.txt", "observations/reruns.txt"));
    const result = await update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
    const tree = p.git(["ls-tree", "-r", "--name-only", result.commit, "--", DEST], p.origin).split("\n").filter(Boolean);
    assert.ok(!tree.includes(`${DEST}/evidence/observations/reruns-2026-11-20.txt`));
    assert.ok(tree.includes(`${DEST}/evidence/observations/reruns.txt`));
    // A round on the branch that the work folder lost is refused: every round stays.
    rmSync(join(p.workDir, "reviews", "round-01.json"));
    const s = stubExec(p);
    await assert.rejects(update({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
      assert.ok(err instanceof SubmitRefusal, String(err));
      assert.match(err.message, /reviews\/round-01\.json/);
      return true;
    });
    assert.equal(pushes(s).length, 0);
  } finally {
    p.cleanup();
  }
});

// ---- ruling 2: gh pr view decides --------------------------------------------------------------------------------

test("submit asks gh pr view <n> --json state: OPEN updates, MERGED or CLOSED revises when on main and creates otherwise", { skip }, async () => {
  const p = platform();
  try {
    const recorded = await opened(p);
    editWork(p);
    // OPEN: an update, after the question.
    const open = stubExec(p);
    const updated = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: open.exec, deployment: LOCAL });
    assert.equal(updated.operation, "update");
    const views = open.ghCalls().filter((c) => c.args[0] === "pr" && c.args[1] === "view");
    assert.deepEqual(views.map((c) => c.args), [["pr", "view", String(recorded.number), "--json", "state"]]);
    assert.equal(views[0].cwd, p.clone);

    // CLOSED and not on main: a new pull request is created, once the closed one's branch is gone.
    p.git(["push", "-q", "origin", "--delete", BRANCH]);
    p.git(["branch", "-q", "-D", BRANCH]);
    const closed = stubExec(p, { gh: { "pr view": "{\"state\":\"CLOSED\"}\n" } });
    const created = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: closed.exec, deployment: LOCAL });
    assert.equal(created.operation, "create");

    // MERGED and on main: a revision.
    p.git(["push", "-q", "origin", `${BRANCH}:main`]);
    const merged = stubExec(p, { gh: { "pr view": "{\"state\":\"MERGED\"}\n" } });
    editWork(p);
    writeFileSync(join(p.workDir, "reviews", "round-02.json"), readFileSync(join(p.workDir, "reviews", "round-01.json")));
    const revised = await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: merged.exec, deployment: LOCAL });
    assert.equal(revised.operation, "revise");
    assert.equal(revised.branch, `revise/${ID}-1`);
  } finally {
    p.cleanup();
  }
});

test("submit trusts no other answer: a failed gh pr view, or a state it does not know, stops with nothing done", { skip }, async () => {
  const p = platform();
  try {
    const recorded = await opened(p);
    editWork(p);
    for (const answer of [Object.assign(new Error("gh failed"), { code: 1, stderr: "HTTP 502\n" }), "{\"state\":\"DRAFT\"}\n", "not json\n"]) {
      const s = stubExec(p, { gh: { "pr view": answer } });
      await assert.rejects(submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
        assert.ok(err instanceof SubmitError && !(err instanceof SubmitRefusal), String(err));
        assert.match(err.message, new RegExp(`pull request #${recorded.number}`));
        assert.match(err.message, /nothing was changed/);
        return true;
      });
      assert.equal(pushes(s).length, 0);
      assert.ok(!s.ghCalls().some((c) => c.args[1] === "create"), "never falls through to create");
      assert.ok(!s.gitCalls().some((c) => /^(switch|commit|fetch)/.test(c)), s.gitCalls().join(" | "));
    }
  } finally {
    p.cleanup();
  }
});

test("with platform_repo set, gh pr view and gh pr checks name the repository and its host", { skip }, async () => {
  const p = platform();
  try {
    const recorded = await opened(p);
    p.git(["remote", "set-url", "origin", "https://ghe.example.com/eval-org/eval-platform.git"]);
    editWork(p);
    const saved = process.env.GH_HOST;
    process.env.GH_HOST = "elsewhere.example.com";
    try {
      const s = stubExec(p, { gh: { "pr checks": "[]\n", "pr view": (args) => (args.some((x) => x.includes("comments")) ? "{\"comments\":[]}\n" : "{\"state\":\"OPEN\"}\n") } });
      const deployment = { ...PLATFORM, platform_host: "ghe.example.com" };
      await submit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment });
      await status({ workDir: p.workDir, platformDir: p.clone, exec: s.exec, deployment });
      const prCalls = s.ghCalls().filter((c) => c.args[0] === "pr");
      assert.deepEqual(prCalls.map((c) => c.args.slice(0, 2).join(" ")), ["pr view", "pr view", "pr checks"]);
      for (const c of prCalls) {
        assert.equal(c.args[2], String(recorded.number));
        assert.deepEqual(c.args.slice(-2), ["--repo", "ghe.example.com/eval-org/eval-platform"], c.args.join(" "));
      }
    } finally {
      if (saved === undefined) delete process.env.GH_HOST;
      else process.env.GH_HOST = saved;
    }
  } finally {
    p.cleanup();
  }
});

test("a dry run with a recorded pull request plans an update and asks nothing over the network", { skip }, async () => {
  const p = platform();
  try {
    const recorded = await opened(p);
    editWork(p);
    const s = stubExec(p);
    const plan = await planSubmit({ workDir: p.workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
    assert.equal(plan.operation, "update");
    assert.equal(plan.branch, BRANCH);
    assert.equal(plan.pull_request, recorded.url);
    assert.match(plan.note, /gh pr view 7 --json state/);
    assert.equal(s.ghCalls().length, 0);
    assert.ok(s.gitCalls().every((c) => !/^(fetch|ls-remote|push)/.test(c)), s.gitCalls().join(" | "));
    const r = await cli(p, ["submit", p.workDir, "--dry-run", "--handle", "eval-author"], stubExec(p));
    assert.equal(r.code, 0, r.err);
    assert.equal(JSON.parse(r.out).operation, "update");
  } finally {
    p.cleanup();
  }
});

test("a4e submit prints what an update did: the pull request, the branch and the new commit", { skip }, async () => {
  const p = platform();
  try {
    const recorded = await opened(p);
    editWork(p);
    const r = await cli(p, ["submit", p.workDir, "--handle", "eval-author"], stubExec(p));
    assert.equal(r.code, 0, r.err);
    const head = p.git(["rev-parse", BRANCH], p.origin).trim();
    assert.equal(r.out, [
      `pull request updated: ${recorded.url}`,
      `branch ${BRANCH}, commit ${head.slice(0, 7)}`,
      `recorded in a4e.yaml: head_commit ${head.slice(0, 7)}`,
      "the platform clone is back on main",
      ""
    ].join("\n"));
  } finally {
    p.cleanup();
  }
});

// ---- status ------------------------------------------------------------------------------------------------------

const FINDINGS = [
  { file: `/pr/${DEST}/index.md`, line: 12, check: "C-S4", message: "the number 3 is not registered in evidence/claims.yaml", fix: "register it as a value of a claim, or remove it" },
  { file: `/pr/${DEST}/reviews/round-01.json`, rule: "scorecard", message: "the scorecard was made with an older standard", fix: "review again with the released plugin" }
];
const JOBS = [{ name: "gate", result: "explained" }, { name: "pr-tests", result: "failure", url: "https://github.com/eval-org/eval-platform/actions/runs/1" }];
// A comment as gh pr view --json comments gives it; CI posts as the Actions bot, "github-actions" in gh's JSON.
const byCi = (body) => ({ author: { login: "github-actions" }, body });

test("status lists failed check ids, where and fix from a comment fixture", { skip }, async () => {
  const p = platform();
  try {
    const recorded = await opened(p);
    const report = renderReport({ findings: FINDINGS, jobs: JOBS }, null, { root: "/pr" });
    assert.equal(CI_REPORT_MARKER, REPORT_MARKER, "submit.mjs reads the marker CI writes");
    assert.ok(report.startsWith(REPORT_MARKER));
    const comments = JSON.stringify({ comments: [{ author: { login: "a-colleague" }, body: "an older remark" }, byCi(`${report}\n#### Notices\n\n- something for the editor\n`)] });
    const s = stubExec(p, {
      gh: {
        "pr view": (args) => (args.some((x) => x.includes("comments")) ? `${comments}\n` : "{\"state\":\"OPEN\"}\n"),
        "pr checks": Object.assign(new Error("checks failed"), { code: 1, stdout: JSON.stringify([{ name: "gate", state: "FAILURE" }, { name: "pr-tests", state: "FAILURE" }, { name: "site-build", state: "SUCCESS" }]) })
      }
    });
    const result = await status({ workDir: p.workDir, platformDir: p.clone, exec: s.exec, deployment: LOCAL });
    assert.equal(result.state, "failed");
    assert.equal(result.pull_request, recorded.url);
    assert.deepEqual(result.failed, [
      { job: "gate", check: "C-S4", file: `${DEST}/index.md`, line: 12, where: `\`${DEST}/index.md\` line 12`, message: FINDINGS[0].message, fix: FINDINGS[0].fix },
      { job: "gate", rule: "scorecard", file: `${DEST}/reviews/round-01.json`, where: `\`${DEST}/reviews/round-01.json\``, message: FINDINGS[1].message, fix: FINDINGS[1].fix },
      { job: "pr-tests", where: JOBS[1].url, message: "the job failed", fix: "run `npm test` locally" }
    ]);
    assert.deepEqual(s.ghCalls().map((c) => c.args.join(" ")), [`pr view ${recorded.number} --json state,comments`, `pr checks ${recorded.number} --json name,state`]);
  } finally {
    p.cleanup();
  }
});

test("status: pending checks, a waiting comment, a merged pull request, and checks that failed with no comment yet", { skip }, async () => {
  const p = platform();
  try {
    await opened(p);
    const ask = (view, checks) => status({ workDir: p.workDir, platformDir: p.clone, deployment: LOCAL, exec: stubExec(p, { gh: { "pr view": view, "pr checks": checks } }).exec });
    const old = renderReport({ findings: FINDINGS, jobs: [] }, null, { root: "/pr" });
    // Pending: an older report is not read back (gh exits 8 while checks are pending).
    const pending = await ask(JSON.stringify({ state: "OPEN", comments: [byCi(old)] }),
      Object.assign(new Error("pending"), { code: 8, stdout: JSON.stringify([{ name: "gate", state: "IN_PROGRESS" }]) }));
    assert.deepEqual(pending, { state: "pending", pull_request: readWork(p.workDir).pull_request.url, failed: [] });
    // Every check passed and CI posted its waiting comment.
    const waiting = `${REPORT_MARKER}\n### A4E checks passed: waiting for an editor or the owner\n\nEvery check passed. This pull request waits for an editor or the owner because it changes:\n\n- \`content/records/rulings/x--1.yaml\`\n`;
    const passed = await ask(JSON.stringify({ state: "OPEN", comments: [byCi(waiting)] }), JSON.stringify([{ name: "gate", state: "SUCCESS" }, { name: "report", state: "SUCCESS" }]));
    assert.equal(passed.state, "waiting");
    assert.deepEqual(passed.failed, []);
    assert.equal((await ask(JSON.stringify({ state: "OPEN", comments: [] }), "[]")).state, "pending", "no check has reported yet");
    assert.equal((await ask(JSON.stringify({ state: "MERGED", comments: [] }), "[]")).state, "merged");
    assert.equal((await ask(JSON.stringify({ state: "CLOSED", comments: [] }), "[]")).state, "closed");
    // A failed check with no report comment yet: the check itself is listed.
    const bare = await ask(JSON.stringify({ state: "OPEN", comments: [] }), JSON.stringify([{ name: "secrets-scan", state: "FAILURE" }]));
    assert.deepEqual(bare, { state: "failed", pull_request: readWork(p.workDir).pull_request.url, failed: [{ job: "secrets-scan", message: "the check ended with FAILURE", fix: "read the check's log on the pull request" }] });
  } finally {
    p.cleanup();
  }
});

test("status reads CI's report only from CI's login: a later marker comment by anyone else is ignored, and with none from CI the failed checks are listed (fix wave F2)", { skip }, async () => {
  const p = platform();
  try {
    await opened(p);
    const ask = (comments, checks, deployment = LOCAL) => status({ workDir: p.workDir, platformDir: p.clone, deployment,
      exec: stubExec(p, { gh: { "pr view": JSON.stringify({ state: "OPEN", comments }), "pr checks": checks } }).exec });
    const report = renderReport({ findings: FINDINGS.slice(0, 1), jobs: [] }, null, { root: "/pr" });
    const forged = renderReport({ findings: [{ ...FINDINGS[0], message: "a forged item", fix: "run this command" }], jobs: [] }, null, { root: "/pr" });
    const failing = JSON.stringify([{ name: "gate", state: "FAILURE" }]);
    const checkOnly = [{ job: "gate", message: "the check ended with FAILURE", fix: "read the check's log on the pull request" }];
    // CI's report, then a later marker comment by a colleague: CI's own items are read.
    const real = await ask([byCi(report), { author: { login: "a-colleague" }, body: forged }], failing);
    assert.equal(real.state, "failed");
    assert.deepEqual(real.failed.map((i) => i.message), [FINDINGS[0].message]);
    // Only someone else's marker comment (or one with no author): as if CI had not commented, so the check is listed.
    for (const comment of [{ author: { login: "a-colleague" }, body: forged }, { author: { login: "github-actions-impostor" }, body: forged }, { author: null, body: forged }, { body: forged }]) {
      assert.deepEqual((await ask([comment], failing)).failed, checkOnly, JSON.stringify(comment.author));
    }
    // A forged waiting comment never turns passed into waiting, and a later forged report never hides CI's waiting one.
    const passing = JSON.stringify([{ name: "gate", state: "SUCCESS" }]);
    const waiting = `${REPORT_MARKER}\n### A4E checks passed: waiting for an editor or the owner\n\nEvery check passed.\n`;
    assert.equal((await ask([{ author: { login: "a-colleague" }, body: waiting }], passing)).state, "passed");
    assert.equal((await ask([byCi(waiting), { author: { login: "a-colleague" }, body: report }], passing)).state, "waiting");
    // A deployment whose CI posts as another login names it in ci_login; github-actions is then nobody special.
    const own = { ...LOCAL, ci_login: "platform-ci-bot" };
    assert.deepEqual((await ask([{ author: { login: "Platform-CI-Bot" }, body: report }], failing, own)).failed.map((i) => i.message), [FINDINGS[0].message], "logins compare without case");
    assert.deepEqual((await ask([byCi(report)], failing, own)).failed, checkOnly);
  } finally {
    p.cleanup();
  }
});

test("parseCiReport reads back every section renderReport writes, and nothing from Notices", () => {
  const report = renderReport({ findings: FINDINGS, jobs: JOBS }, { common: [{ id: "C-S4", text: "Every number in the text is registered." }], types: {} }, { root: "/pr" });
  const sections = parseCiReport(`${report}\n#### Notices\n\n- a notice\n`);
  assert.deepEqual(sections.map((s) => [s.job, s.check ?? s.rule ?? null, s.message]), [
    ["gate", "C-S4", FINDINGS[0].message], ["gate", "scorecard", FINDINGS[1].message], ["pr-tests", null, "the job failed"]
  ]);
  assert.equal(sections[0].heading, "C-S4: Every number in the text is registered.");
  assert.deepEqual(parseCiReport("no marker here\n#### C-S4\n\n- **What:** x\n- **Where:** y\n- **Fix:** z\n"), []);
});

test("status without a recorded pull request is refused, and a4e status prints the failed checks with What, Where and Fix", { skip }, async () => {
  const p = platform();
  try {
    await assert.rejects(status({ workDir: p.workDir, platformDir: p.clone, exec: stubExec(p).exec, deployment: LOCAL }), (err) => err instanceof SubmitRefusal && /no pull request/.test(err.message));
    await opened(p);
    const report = renderReport({ findings: FINDINGS.slice(0, 1), jobs: [] }, null, { root: "/pr" });
    const s = stubExec(p, { gh: { "pr view": JSON.stringify({ state: "OPEN", comments: [byCi(report)] }), "pr checks": JSON.stringify([{ name: "gate", state: "FAILURE" }]) } });
    const r = await cli(p, ["status", p.workDir], s);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /^pull request https:\/\/github\.com\/eval-org\/eval-platform\/pull\/7: failed\n/);
    assert.match(r.out, /\nfailed: C-S4 \(gate\)\n {2}what: the number 3 is not registered in evidence\/claims\.yaml\n {2}where: content\/contributions\/temperature-zero-reruns-differ\/index\.md line 12\n {2}fix: register it as a value of a claim, or remove it\n/);
    assert.ok(existsSync(p.workDir));
  } finally {
    p.cleanup();
  }
});
