import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const source = readFileSync(join(repo, ".github/workflows/validate.yml"), "utf8");
const workflow = parse(source);
const jobs = workflow.jobs;

const stepsOf = (job) => jobs[job].steps ?? [];
const usesOf = (job, action) => stepsOf(job).filter((s) => typeof s.uses === "string" && s.uses.startsWith(`${action}@`));
const runsOf = (job) => stepsOf(job).filter((s) => s.run).map((s) => s.run).join("\n");

test("the workflow has the six jobs", () => {
  assert.deepEqual(Object.keys(jobs).sort(), ["gate", "link-check", "pr-tests", "report", "secrets-scan", "site-build"]);
});

test("it runs on pull requests and pushes to main with a read-only default token", () => {
  assert.ok("pull_request" in workflow.on);
  assert.deepEqual(workflow.on.push.branches, ["main"]);
  assert.deepEqual(workflow.permissions, { contents: "read" });
});

test("runs of one pull request or ref cancel each other", () => {
  assert.deepEqual(workflow.concurrency, {
    group: "a4e-${{ github.event.pull_request.number || github.ref }}",
    "cancel-in-progress": true
  });
});

test("every uses: is pinned to a full commit SHA with its tag in a comment", () => {
  const all = Object.keys(jobs).flatMap((j) => stepsOf(j).filter((s) => s.uses).map((s) => s.uses));
  assert.ok(all.length >= 10);
  for (const uses of all) assert.match(uses, /@[0-9a-f]{40}$/, uses);
  for (const line of source.split(/\r?\n/).filter((l) => /^\s*-?\s*uses:/.test(l))) {
    assert.match(line, /@[0-9a-f]{40} # v\d+$/, line);
  }
});

test("pr-tests runs with a read-only token, no secrets and no persisted credentials", () => {
  assert.equal(jobs["pr-tests"].permissions.contents, "read");
  assert.deepEqual(Object.keys(jobs["pr-tests"].permissions), ["contents"]);
  assert.ok(!JSON.stringify(jobs["pr-tests"]).includes("secrets."));
  assert.equal(usesOf("pr-tests", "actions/checkout")[0].with["persist-credentials"], false);
  assert.match(runsOf("pr-tests"), /npm ci && npm test/);
});

test("pr-tests asks for a final standard release on main and in pull requests into main, and nowhere else", () => {
  assert.equal(jobs["pr-tests"].env.A4E_RELEASE_CHECK,
    "${{ (github.ref == 'refs/heads/main' || github.base_ref == 'main') && 'final' || '' }}");
});

test("gate runs main's checks against the pull request's content", () => {
  const checkouts = usesOf("gate", "actions/checkout");
  assert.equal(checkouts.length, 2);
  const pr = checkouts.find((s) => s.with.path === "pr");
  const trusted = checkouts.find((s) => s.with.path === "trusted");
  // No ref override: the pull request checkout is the merge ref, so scorecards are judged against main.
  assert.ok(!("ref" in pr.with));
  assert.equal(pr.with["fetch-depth"], 0);
  assert.equal(trusted.with.ref, "main");

  const run = runsOf("gate");
  assert.match(run, /node trusted\/toolkit\/plugins\/a4e\/checks\/validate\.mjs \$args/);
  assert.ok(!/node pr\//.test(run), "gate must never run code from the pull request");
  assert.match(run, /--root pr\/content --base-root trusted\/content --json --report report\.md/);
  assert.match(run, /--changed-files changed\.txt/);
  // Renames are listed as a deletion plus an addition, so moving a protected file is caught.
  assert.match(run, /git -C pr diff --no-renames --name-only origin\/main\.\.\.HEAD > changed\.txt/);
  assert.match(run, /if \[ ! -f trusted\/toolkit\/plugins\/a4e\/checks\/validate\.mjs \]/);
  assert.equal(jobs.gate.outputs.exit, "${{ steps.check.outputs.exit }}");
  assert.ok(!("cache" in usesOf("gate", "actions/setup-node")[0].with), "no lockfile at the gate's workspace root");
  assert.ok(!/npm (ci|install)/.test(run), "the bundle needs no install");

  const upload = usesOf("gate", "actions/upload-artifact")[0];
  assert.equal(upload.if, "always()");
  assert.equal(upload.with.name, "gate");
  assert.deepEqual(upload.with.path.split("\n"), ["result.json", "report.md", "changed.txt"]);
});

test("site-build uploads the built site and link-check checks it", () => {
  assert.match(runsOf("site-build"), /npm run build -w site/);
  assert.ok(!/check-links/.test(runsOf("site-build")));
  const upload = usesOf("site-build", "actions/upload-artifact")[0];
  assert.equal(upload.with.path, "site/dist");

  assert.deepEqual(jobs["link-check"].needs, "site-build");
  const download = usesOf("link-check", "actions/download-artifact")[0];
  assert.equal(download.with.name, upload.with.name);
  assert.equal(download.with.path, "site/dist");
  assert.equal(usesOf("link-check", "actions/checkout").length, 1);
  assert.match(runsOf("link-check"), /node site\/scripts\/check-links\.mjs site\/dist/);
});

test("secrets-scan still runs gitleaks over the full history", () => {
  assert.equal(usesOf("secrets-scan", "actions/checkout")[0].with["fetch-depth"], 0);
  assert.equal(usesOf("secrets-scan", "gitleaks/gitleaks-action").length, 1);
});

test("report runs main's ci-result.mjs for pull requests after every other job", () => {
  const report = jobs.report;
  assert.equal(report.if, "always() && github.event_name == 'pull_request'");
  assert.deepEqual(report.needs, ["gate", "pr-tests", "secrets-scan", "site-build", "link-check"]);
  assert.deepEqual(report.permissions, { contents: "write", "pull-requests": "write" });

  // It checks out only main, and never the pull request.
  const checkouts = usesOf("report", "actions/checkout");
  assert.equal(checkouts.length, 1);
  assert.equal(checkouts[0].with.ref, "main");
  assert.equal(checkouts[0].with.path, "trusted");

  const download = usesOf("report", "actions/download-artifact")[0];
  assert.equal(download.with.name, "gate");
  assert.equal(download["continue-on-error"], true, "the bootstrap run has no gate artifact");

  const run = runsOf("report");
  assert.match(run, /if \[ ! -f trusted\/toolkit\/plugins\/a4e\/checks\/ci-result\.mjs \]; then/);
  assert.match(run, /exit 0/);
  assert.match(run, /node trusted\/toolkit\/plugins\/a4e\/checks\/ci-result\.mjs --pr "\$\{\{ github\.event\.pull_request\.number \}\}"/);
  assert.match(run, /--jobs '\$\{\{ toJSON\(needs\) \}\}'/);
  assert.match(run, /--run-url "\$\{\{ github\.server_url \}\}\/\$\{\{ github\.repository \}\}\/actions\/runs\/\$\{\{ github\.run_id \}\}"/);
  assert.match(run, /--head-sha "\$\{\{ github\.event\.pull_request\.head\.sha \}\}"/);
  assert.ok(!/node pr\//.test(run));
  const env = stepsOf("report").find((s) => s.run).env;
  assert.equal(env.GH_TOKEN, "${{ secrets.GITHUB_TOKEN }}");
});
