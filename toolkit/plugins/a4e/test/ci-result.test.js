import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runCiResult } from "../checks/ci-result.mjs";
import { loadStandard } from "../checks/a4e-checks.mjs";
import { FAKE_KEY } from "./fake-secrets.mjs";

const MARKER = "<!-- a4e-ci-report -->";
const REPO = "owner/platform";
const RUN_URL = "https://github.com/owner/platform/actions/runs/42";
const HEAD = "a".repeat(40);

// A stub gh: records every call and answers the comment listing with the given ids.
function stubGh(markedIds = []) {
  const calls = [];
  const gh = (args, input) => {
    calls.push({ args, input });
    if (args[0] === "api" && args.includes("--paginate")) return markedIds.map((id) => `${id}\n`).join("");
    return "";
  };
  return { gh, calls };
}

function needs(overrides = {}, gateExit = "0") {
  const jobs = {
    gate: { result: "success", outputs: { exit: gateExit } },
    "pr-tests": { result: "success", outputs: {} },
    "secrets-scan": { result: "success", outputs: {} },
    "site-build": { result: "success", outputs: {} },
    "link-check": { result: "success", outputs: {} }
  };
  for (const [name, result] of Object.entries(overrides)) jobs[name] = { ...jobs[name], result };
  return JSON.stringify(jobs);
}

function workspace(result) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-ci-result-"));
  if (result !== undefined) writeFileSync(join(dir, "result.json"), typeof result === "string" ? result : JSON.stringify(result));
  return dir;
}

function call(dir, gh, jobs, extra = {}) {
  return runCiResult({ pr: "17", jobs, runUrl: RUN_URL, headSha: HEAD, repo: REPO, dir, prDir: join(dir, "pr"), gh, ...extra });
}

const clean = (autoMerge, blocking = []) => ({ findings: [], notices: [], auto_merge: autoMerge, blocking_paths: blocking });
const kinds = (calls) => calls.map(({ args }) =>
  args[0] === "pr" ? `pr ${args[1]}` : args.includes("DELETE") ? "delete" : "list");

test("it deletes the earlier marked comments before posting the new report", () => {
  const dir = workspace({
    findings: [{ file: join(tmpdir(), "elsewhere", "x"), rule: "schema", check: "C-S1", message: "bad", fix: "fix it" }],
    notices: [], auto_merge: true, blocking_paths: []
  });
  try {
    const { gh, calls } = stubGh([101, 102]);
    assert.equal(call(dir, gh, needs({ gate: "failure" }, "1")), "reported");
    assert.deepEqual(kinds(calls), ["list", "delete", "delete", "pr comment"]);

    const list = calls[0].args;
    assert.deepEqual(list.slice(0, 3), ["api", "--paginate", `repos/${REPO}/issues/17/comments`]);
    assert.ok(list.at(-1).includes(`startswith("${MARKER}")`));
    assert.deepEqual(calls[1].args, ["api", "-X", "DELETE", `repos/${REPO}/issues/comments/101`]);
    assert.deepEqual(calls[2].args, ["api", "-X", "DELETE", `repos/${REPO}/issues/comments/102`]);
    assert.deepEqual(calls[3].args, ["pr", "comment", "17", "--repo", REPO, "--body-file", "-"]);

    const body = calls[3].input;
    assert.ok(body.startsWith(`${MARKER}\n`));
    assert.match(body, /^#### C-S1$/m);
    // The gate failed because of the findings, so it gets no section of its own.
    assert.ok(!/^#### gate$/m.test(body));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a failed job adds its section to the findings in one comment", () => {
  const dir = workspace();
  const pr = join(dir, "pr");
  writeFileSync(join(dir, "result.json"), JSON.stringify({
    findings: [{ file: join(pr, "content", "contributions", "x", "index.md"), rule: "schema", check: "C-S1", message: "bad", fix: "fix it" }],
    notices: [], auto_merge: false, blocking_paths: []
  }));
  try {
    const { gh, calls } = stubGh();
    assert.equal(call(dir, gh, needs({ gate: "failure", "site-build": "failure", "link-check": "skipped" }, "1")), "reported");
    assert.deepEqual(kinds(calls), ["list", "pr comment"]);
    const body = calls[1].input;
    assert.deepEqual(body.split("\n").filter((l) => l.startsWith("#### ")), ["#### C-S1", "#### site-build"]);
    assert.ok(body.includes(`- **Where:** ${RUN_URL}`));
    assert.ok(body.includes("- **Where:** `content/contributions/x/index.md`"), "paths are shown relative to the pull request checkout");
    assert.ok(body.includes("2 problems in 2 checks."));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a failed job with clean findings still blocks with a report", () => {
  const dir = workspace(clean(true));
  try {
    const { gh, calls } = stubGh();
    assert.equal(call(dir, gh, needs({ "pr-tests": "failure" })), "reported");
    assert.deepEqual(kinds(calls), ["list", "pr comment"]);
    assert.match(calls[1].input, /^#### pr-tests$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a gate that failed without findings, or left no result, is reported and never merges", () => {
  for (const result of [clean(true), undefined, "not json"]) {
    const dir = workspace(result);
    try {
      const { gh, calls } = stubGh();
      const gateResult = result === undefined || result === "not json" ? "success" : "failure";
      assert.equal(call(dir, gh, needs({ gate: gateResult }, "2")), "reported");
      assert.deepEqual(kinds(calls), ["list", "pr comment"]);
      assert.match(calls[1].input, /^#### gate$/m);
      assert.match(calls[1].input, /`npm run validate`/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("it merges only when auto_merge is true and every job passed", () => {
  const dir = workspace(clean(true));
  try {
    const { gh, calls } = stubGh([7]);
    assert.equal(call(dir, gh, needs()), "merged");
    assert.deepEqual(kinds(calls), ["list", "delete", "pr merge"]);
    assert.deepEqual(calls[2].args, ["pr", "merge", "17", "--repo", REPO, "--squash", "--match-head-commit", HEAD]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a skipped or cancelled job never merges", () => {
  for (const result of ["skipped", "cancelled"]) {
    const dir = workspace(clean(true));
    try {
      const { gh, calls } = stubGh();
      assert.notEqual(call(dir, gh, needs({ "link-check": result })), "merged");
      assert.ok(!kinds(calls).includes("pr merge"), result);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("a pass that changes protected paths waits for an editor or the owner and names them", () => {
  const dir = workspace(clean(false, ["README.md", "content/records/rulings/r-001.yaml"]));
  try {
    const { gh, calls } = stubGh([5]);
    assert.equal(call(dir, gh, needs()), "waiting");
    assert.deepEqual(kinds(calls), ["list", "delete", "pr comment"]);
    const body = calls[2].input;
    assert.ok(body.startsWith(`${MARKER}\n`));
    assert.match(body, /^### A4E checks passed: waiting for an editor or the owner$/m);
    assert.match(body, /^- `README\.md`$/m);
    assert.match(body, /^- `content\/records\/rulings\/r-001\.yaml`$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a pass with no blocking paths but auto_merge false still waits", () => {
  const dir = workspace(clean(false, []));
  try {
    const { gh, calls } = stubGh();
    assert.equal(call(dir, gh, needs()), "waiting");
    assert.match(calls[1].input, /cannot be merged automatically/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("missing arguments are refused before any gh call", () => {
  const dir = workspace(clean(true));
  try {
    const { gh, calls } = stubGh();
    assert.throws(() => call(dir, gh, needs(), { repo: undefined }), /GITHUB_REPOSITORY/);
    assert.throws(() => call(dir, gh, needs(), { pr: "abc" }), /--pr/);
    assert.throws(() => call(dir, gh, "{not json"), /--jobs/);
    assert.equal(calls.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the command line parses its flags and refuses to run without GITHUB_REPOSITORY", () => {
  const script = fileURLToPath(new URL("../checks/ci-result.mjs", import.meta.url));
  const env = { ...process.env };
  delete env.GITHUB_REPOSITORY;
  const r = spawnSync(process.execPath, [script, "--pr", "3", "--jobs", "{}", "--run-url", "https://x/runs/1", "--head-sha", HEAD], {
    encoding: "utf8", env
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /GITHUB_REPOSITORY is not set/);
  const bad = spawnSync(process.execPath, [script, "--nope"], { encoding: "utf8", env });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /--nope/);
});

test("with the standard, each check heading carries the check's text", () => {
  const dir = workspace();
  const pr = join(dir, "pr");
  writeFileSync(join(dir, "result.json"), JSON.stringify({
    findings: [{ file: join(pr, "content", "contributions", "x", "index.md"), rule: "schema", check: "C-S1", message: "bad", fix: "fix it" }],
    notices: [], auto_merge: false, blocking_paths: []
  }));
  try {
    const { gh, calls } = stubGh();
    const standard = loadStandard(fileURLToPath(new URL("../standard", import.meta.url)));
    assert.equal(call(dir, gh, needs({ gate: "failure" }, "1"), { standard }), "reported");
    assert.match(calls[1].input, /^#### C-S1: Metadata is valid and the type is declared and available$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the command line still runs when no standard is beside it, so a broken gate is still reported", () => {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-ci-result-"));
  try {
    const checks = join(tmp, "checks");
    mkdirSync(checks);
    for (const name of ["ci-result.mjs", "a4e-checks.mjs"]) {
      copyFileSync(fileURLToPath(new URL(`../checks/${name}`, import.meta.url)), join(checks, name));
    }
    const env = { ...process.env };
    delete env.GITHUB_REPOSITORY;
    const r = spawnSync(process.execPath, [join(checks, "ci-result.mjs"), "--pr", "3", "--jobs", "{}"], { encoding: "utf8", env });
    assert.match(r.stderr, /no A4E standard found at .*check headings show ids only/);
    assert.match(r.stderr, /GITHUB_REPOSITORY is not set/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});


// ---- Task 51 fix round 1: the gate's notices reach the comment ----

test("a record-only pull request's notice is shown under Notices in the waiting comment, after the findings", () => {
  const notice = "scorecard-note: effective decision pass after rulings";
  const dir = workspace({ ...clean(false, ["content/records/rulings/scorecard-note--001.yaml"]), notices: [notice] });
  try {
    const { gh, calls } = stubGh();
    assert.equal(call(dir, gh, needs()), "waiting");
    const body = calls[1].input;
    assert.match(body, /^#### Notices$/m);
    assert.match(body, /^- scorecard-note: effective decision pass after rulings$/m);
    assert.ok(body.indexOf("#### Notices") > body.indexOf("content/records/rulings/scorecard-note--001.yaml"), "after the paths");
    assert.ok(body.endsWith("\n"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("notices follow the findings in a failure report, and a comment without notices has no Notices heading", () => {
  const finding = { file: join(tmpdir(), "elsewhere", "x"), rule: "schema", check: "C-S1", message: "bad", fix: "fix it" };
  const dir = workspace({ findings: [finding], notices: ["a-note: effective decision fail after rulings"], auto_merge: false, blocking_paths: [] });
  const quiet = workspace(clean(false, []));
  try {
    const { gh, calls } = stubGh();
    assert.equal(call(dir, gh, needs({ gate: "failure" }, "1")), "reported");
    const body = calls[1].input;
    assert.ok(body.indexOf("#### Notices") > body.indexOf("#### C-S1"), "the notices come after the findings");
    assert.match(body, /^- a-note: effective decision fail after rulings$/m);
    const other = stubGh();
    call(quiet, other.gh, needs());
    assert.doesNotMatch(other.calls[1].input, /Notices/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(quiet, { recursive: true, force: true });
  }
});

test("a notice the safety scan flags is left out of the comment and counted, never echoed", () => {
  const dir = workspace({ ...clean(false, []), notices: [`odd: ${FAKE_KEY}`, "ok-note: effective decision pass after rulings"] });
  try {
    const { gh, calls } = stubGh();
    call(dir, gh, needs());
    const body = calls[1].input;
    assert.ok(!body.includes(FAKE_KEY));
    assert.match(body, /^- ok-note: effective decision pass after rulings$/m);
    assert.match(body, /^- 1 notice was left out because the safety scan flagged it$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
