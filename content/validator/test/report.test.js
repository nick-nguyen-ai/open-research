import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { autoMerge, renderReport, REPORT_MARKER } from "../src/report.js";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

const repo = join(tmpdir(), "a4e-report-repo");
const indexMd = join(repo, "content", "contributions", "demo", "index.md");

const finding = (check, message, extra = {}) => ({
  file: indexMd, rule: "demo", check, message, fix: `fix for ${message}`, ...extra
});

const sectionHeadings = (body) => body.split("\n").filter((l) => l.startsWith("#### "));

test("no findings and every job passed gives null", () => {
  const jobs = [{ name: "pr-tests", result: "success", url: "https://ci/run/1" }];
  assert.equal(renderReport({ findings: [], jobs }, null), null);
  assert.equal(renderReport({ findings: [], jobs: [] }, null), null);
});

test("a skipped job alone gives no report", () => {
  const jobs = [{ name: "link-check", result: "skipped", url: "https://ci/run/1" }];
  assert.equal(renderReport({ findings: [], jobs }, null), null);
});

test("two C-S6 findings and one C-S4 finding give two sections, C-S4 first", () => {
  const findings = [
    finding("C-S6", "sentence of 30 words", { line: 12 }),
    finding("C-S4", "unregistered number 42"),
    finding("C-S6", "sentence of 31 words")
  ];
  const body = renderReport({ findings, jobs: [] }, null, { root: repo });
  const lines = body.split("\n");
  assert.equal(lines[0], REPORT_MARKER);
  assert.equal(REPORT_MARKER, "<!-- a4e-ci-report -->");
  assert.ok(lines.includes("### A4E checks failed: merge blocked"));
  assert.ok(lines.includes("3 problems in 2 checks. Fix them and push; this comment is replaced."));
  assert.deepEqual(sectionHeadings(body), ["#### C-S4", "#### C-S6"]);
  for (const f of findings) {
    assert.ok(body.includes(`- **What:** ${f.message}`), f.message);
    assert.ok(body.includes(`- **Fix:** ${f.fix}`), f.fix);
  }
  assert.ok(body.includes("- **Where:** `content/contributions/demo/index.md` line 12"));
  assert.equal(body.split("- **Where:** `content/contributions/demo/index.md`\n").length - 1, 2);
});

test("each finding is three bullets in its section", () => {
  const body = renderReport({ findings: [finding("C-S1", "bad type")], jobs: [] }, null, { root: repo });
  const section = body.slice(body.indexOf("#### C-S1"));
  const bullets = section.split("\n").filter((l) => l.startsWith("- "));
  assert.deepEqual(bullets, [
    "- **What:** bad type",
    "- **Where:** `content/contributions/demo/index.md`",
    "- **Fix:** fix for bad type"
  ]);
});

test("singular counts read naturally", () => {
  const body = renderReport({ findings: [finding("C-S1", "bad type")], jobs: [] }, null);
  assert.ok(body.includes("\n1 problem in 1 check. Fix them and push; this comment is replaced.\n"));
});

test("check ids sort numerically and findings without a check id group under their rule", () => {
  const findings = [
    finding("C-S10", "ten"),
    { file: indexMd, rule: "links", message: "broken link", fix: "fix the link" },
    finding("C-S9", "nine"),
    { file: indexMd, rule: "crossref", message: "unknown id", fix: "fix the id" }
  ];
  const body = renderReport({ findings, jobs: [] }, null);
  assert.deepEqual(sectionHeadings(body), ["#### C-S9", "#### C-S10", "#### crossref", "#### links"]);
});

test("the heading carries the check's text from the standard when there is one", () => {
  const standard = {
    common: [{ id: "C-S1", text: "Metadata is valid and the type is declared and available" }],
    types: { note: { checks: [{ id: "N7", text: "Images are real images" }] } }
  };
  const findings = [finding("C-S1", "bad type"), finding("N7", "not a PNG"), finding("C-S99", "unknown")];
  const body = renderReport({ findings, jobs: [] }, standard);
  assert.deepEqual(sectionHeadings(body), [
    "#### C-S1: Metadata is valid and the type is declared and available",
    "#### C-S99",
    "#### N7: Images are real images"
  ]);
});

test("paths outside the display root, or with no root, are shown as given", () => {
  const outside = join(tmpdir(), "elsewhere", "index.md");
  const body = renderReport({ findings: [finding("C-S1", "x", { file: outside })], jobs: [] }, null, { root: repo });
  assert.ok(body.includes(`- **Where:** \`${outside}\``));
  const plain = renderReport({ findings: [finding("C-S1", "x", { file: "content/a.md" })], jobs: [] }, null);
  assert.ok(plain.includes("- **Where:** `content/a.md`"));
});

test("a failed site-build job adds a section with the log URL and the local command", () => {
  const jobs = [
    { name: "pr-tests", result: "success", url: "https://ci/run/7" },
    { name: "site-build", result: "failure", url: "https://ci/run/7" }
  ];
  const body = renderReport({ findings: [], jobs }, null);
  assert.equal(body.split("\n")[0], REPORT_MARKER);
  assert.ok(body.includes("1 problem in 1 check."));
  assert.deepEqual(sectionHeadings(body), ["#### site-build"]);
  const section = body.slice(body.indexOf("#### site-build"));
  assert.deepEqual(section.split("\n").filter((l) => l.startsWith("- ")), [
    "- **What:** the job failed",
    "- **Where:** https://ci/run/7",
    "- **Fix:** run `npm run site:build` locally"
  ]);
});

test("failed job sections follow the check sections, with each job's own fix", () => {
  const jobs = ["gate", "pr-tests", "secrets-scan", "site-build", "link-check"].map((name) => ({
    name, result: "failure", url: "https://ci/run/9"
  }));
  jobs.push({ name: "custom", result: "cancelled", url: "https://ci/run/9" });
  const body = renderReport({ findings: [finding("C-S1", "bad type")], jobs }, null);
  assert.deepEqual(sectionHeadings(body), [
    "#### C-S1", "#### gate", "#### pr-tests", "#### secrets-scan", "#### site-build", "#### link-check", "#### custom"
  ]);
  assert.ok(body.includes("7 problems in 7 checks."));
  assert.ok(body.includes("- **Fix:** run `npm run validate` locally"));
  assert.ok(body.includes("- **Fix:** run `npm test` locally"));
  assert.ok(body.includes("- **Fix:** run gitleaks locally"));
  assert.ok(body.includes("- **Fix:** run `node site/scripts/check-links.mjs site/dist` locally"));
  assert.ok(body.includes("- **What:** the job was cancelled"));
  assert.ok(body.includes("- **Fix:** re-run the job and read its log"));
});

// The full list Task 37 commits; the committed file is compared with it below.
const TASK_37_RULE = {
  allow: ["content/contributions/*/**"],
  deny: ["content/contributions/*/reviews/independent/**"],
  also_allow: ["content/records/verifications/**", "content/records/discrepancies/**"]
};

test("path rule: a contribution's files merge automatically, protected paths do not", () => {
  const ok = (p) => autoMerge([p], TASK_37_RULE).auto_merge;
  assert.equal(ok("content/contributions/demo/index.md"), true);
  assert.equal(ok("content/contributions/demo/results/run-01/out.json"), true);
  assert.equal(ok("content/contributions/demo/reviews/author/round-01.json"), true);
  assert.equal(ok("content/records/verifications/v-001.yaml"), true);
  assert.equal(ok("content/records/discrepancies/d-001.yaml"), true);
  assert.equal(ok("content/contributions/demo/reviews/independent/round-01.json"), false);
  assert.equal(ok("content/records/rulings/r-001.yaml"), false);
  assert.equal(ok("toolkit/plugins/a4e/standard/common.yaml"), false);
  assert.equal(ok(".github/workflows/validate.yml"), false);
  assert.equal(ok("content/contributions/README.md"), false);
  assert.equal(ok("content/contributions/demo"), false);
  assert.equal(ok("README.md"), false);
});

test("path rule: one blocking path blocks the pull request and is named", () => {
  const paths = ["content/contributions/demo/index.md", "README.md", "content/records/rulings/r-001.yaml"];
  assert.deepEqual(autoMerge(paths, TASK_37_RULE), {
    auto_merge: false,
    blocking_paths: ["README.md", "content/records/rulings/r-001.yaml"]
  });
});

test("path rule: the committed file is the Task 37 list, switched on at the Stage 1 boundary", () => {
  const committed = JSON.parse(readFileSync(join(repoRoot, "toolkit/plugins/a4e/checks/auto-merge-paths.json"), "utf8"));
  assert.deepEqual(committed, TASK_37_RULE);
  assert.deepEqual(autoMerge(["content/contributions/demo/index.md"], committed), { auto_merge: true, blocking_paths: [] });
  for (const p of ["README.md", "content/contributions/demo/reviews/independent/round-01.json", "toolkit/plugins/a4e/checks/auto-merge-paths.json"]) {
    assert.deepEqual(autoMerge([p], committed), { auto_merge: false, blocking_paths: [p] });
  }
});

test("path rule fails closed: no changed paths or no rule never merges", () => {
  assert.deepEqual(autoMerge([], TASK_37_RULE), { auto_merge: false, blocking_paths: [] });
  assert.deepEqual(autoMerge(null, TASK_37_RULE), { auto_merge: false, blocking_paths: [] });
  assert.deepEqual(autoMerge(["content/contributions/demo/index.md"], null), {
    auto_merge: false,
    blocking_paths: ["content/contributions/demo/index.md"]
  });
});

test("path rule: glob characters other than * are literal", () => {
  const rule = { allow: ["content/a.b/**"], deny: [], also_allow: [] };
  assert.equal(autoMerge(["content/a.b/x.md"], rule).auto_merge, true);
  assert.equal(autoMerge(["content/aXb/x.md"], rule).auto_merge, false);
});
