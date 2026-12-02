// The release test (spec 6.1, N32): the plugin version is the standard's version, and every
// change to the standard is a new release. The "last release is final" rule applies only when
// A4E_RELEASE_CHECK=final, which CI sets for main and for pull requests into main (R16).
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadStandard, standardHash } from "../checks/a4e-checks.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const REPO = resolve(PLUGIN, "..", "..", "..");
const CHANGED = "the standard changed: add a release to standard/releases.json, bump criteria_version and the plugin version";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const agentModel = (path) => readFileSync(path, "utf8").match(/^model:\s*(\S+)\s*$/m)?.[1];

// Compares two YYYY.M.N versions part by part.
function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

// Every way the plugin's releases disagree with its standard, as messages. `repoRoot` is where a
// release's calibration_report path is resolved (reports live under evals/review/reports/).
function releaseProblems(pluginDir, repoRoot, env) {
  const problems = [];
  const standardDir = join(pluginDir, "standard");
  const pluginVersion = readJson(join(pluginDir, ".claude-plugin", "plugin.json")).version;
  const { criteria_version: criteria, model_id: modelId } = readJson(join(standardDir, "version.json"));
  const { calibration_required_from: calibrationFrom, releases } = readJson(join(standardDir, "releases.json"));
  const last = releases.at(-1);
  if (!last) return ["standard/releases.json has no release"];

  if (pluginVersion !== criteria || criteria !== last.criteria_version) {
    problems.push(`versions differ: plugin.json ${pluginVersion}, version.json ${criteria}, last release ${last.criteria_version}`);
  }
  if (last.standard_sha256 !== standardHash(standardDir)) problems.push(CHANGED);
  releases.forEach((r, i) => {
    if (i > 0 && compareVersions(r.criteria_version, releases[i - 1].criteria_version) <= 0) {
      problems.push(`release ${r.criteria_version} does not follow ${releases[i - 1].criteria_version}`);
    }
  });
  const hashes = releases.map((r) => r.standard_sha256);
  if (new Set(hashes).size !== hashes.length) problems.push("two releases have the same standard_sha256");
  for (const r of releases) {
    const needsReport = r.final && calibrationFrom !== null && compareVersions(r.criteria_version, calibrationFrom) >= 0;
    if (needsReport && !(r.calibration_report && existsSync(join(repoRoot, r.calibration_report)))) {
      problems.push(`final release ${r.criteria_version} names no committed calibration report`);
    }
  }
  if (env.A4E_RELEASE_CHECK === "final" && last.final !== true) {
    problems.push(`the last release ${last.criteria_version} is not final, and this is main or a pull request into main`);
  }
  for (const agent of ["reviewer", "evaluator"]) {
    const model = agentModel(join(pluginDir, "agents", `${agent}.md`));
    if (model !== modelId) problems.push(`agents/${agent}.md model ${model} differs from version.json model_id ${modelId}`);
  }
  return problems;
}

// A scratch copy of the parts of the plugin the release test reads.
function withPluginCopy(fn) {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-release-"));
  try {
    for (const part of ["standard", "agents", ".claude-plugin"]) cpSync(join(PLUGIN, part), join(tmp, part), { recursive: true });
    return fn(tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function editJson(path, change) {
  const data = readJson(path);
  change(data);
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}

test("the plugin's releases agree with its standard", () => {
  assert.deepEqual(releaseProblems(PLUGIN, REPO, process.env), []);
});

test("the plugin's standard loads, and its versions and model agree with the plugin", () => {
  const standard = loadStandard(join(PLUGIN, "standard"));
  assert.equal(standard.version.criteria_version, readJson(join(PLUGIN, ".claude-plugin", "plugin.json")).version);
  assert.equal(standard.version.model_id, agentModel(join(PLUGIN, "agents", "reviewer.md")));
  assert.equal(standard.version.model_id, agentModel(join(PLUGIN, "agents", "evaluator.md")));
});

test("one byte changed in common.yaml without a new release fails with the release message", () => {
  withPluginCopy((dir) => {
    assert.deepEqual(releaseProblems(dir, REPO, {}), []);
    appendFileSync(join(dir, "standard", "common.yaml"), " ");
    assert.deepEqual(releaseProblems(dir, REPO, {}), [CHANGED]);
  });
});

test("a version that disagrees, a reused hash or a version out of order fails", () => {
  withPluginCopy((dir) => {
    editJson(join(dir, "standard", "version.json"), (v) => (v.criteria_version = "2026.12.9"));
    assert.match(releaseProblems(dir, REPO, {}).join("\n"), /versions differ/);
  });
  withPluginCopy((dir) => {
    editJson(join(dir, "standard", "releases.json"), (r) => r.releases.unshift({ ...r.releases[0], criteria_version: "2026.11.0" }));
    assert.match(releaseProblems(dir, REPO, {}).join("\n"), /same standard_sha256/);
  });
  withPluginCopy((dir) => {
    editJson(join(dir, "standard", "releases.json"), (r) => r.releases.unshift({ ...r.releases[0], criteria_version: "2026.12.1", standard_sha256: "0".repeat(64) }));
    assert.match(releaseProblems(dir, REPO, {}).join("\n"), /does not follow/);
  });
});

test("the last release must be final only when A4E_RELEASE_CHECK=final", () => {
  withPluginCopy((dir) => {
    editJson(join(dir, "standard", "releases.json"), (r) => (r.releases.at(-1).final = false));
    assert.deepEqual(releaseProblems(dir, REPO, {}), []);
    assert.deepEqual(releaseProblems(dir, REPO, { A4E_RELEASE_CHECK: "" }), []);
    assert.match(releaseProblems(dir, REPO, { A4E_RELEASE_CHECK: "final" }).join("\n"), /is not final/);
    editJson(join(dir, "standard", "releases.json"), (r) => (r.releases.at(-1).final = true));
    assert.deepEqual(releaseProblems(dir, REPO, { A4E_RELEASE_CHECK: "final" }), []);
  });
});

test("from calibration_required_from on, a final release names a calibration report that exists", () => {
  withPluginCopy((dir) => {
    const releases = join(dir, "standard", "releases.json");
    editJson(releases, (r) => {
      r.calibration_required_from = r.releases.at(-1).criteria_version;
      r.releases.at(-1).final = true;
    });
    assert.match(releaseProblems(dir, REPO, {}).join("\n"), /names no committed calibration report/);
    editJson(releases, (r) => (r.releases.at(-1).calibration_report = "evals/review/reports/missing.md"));
    assert.match(releaseProblems(dir, REPO, {}).join("\n"), /names no committed calibration report/);
    editJson(releases, (r) => (r.releases.at(-1).calibration_report = "package.json"));
    assert.deepEqual(releaseProblems(dir, REPO, {}), []);
  });
});

test("an agent whose model differs from version.json fails", () => {
  withPluginCopy((dir) => {
    const evaluator = join(dir, "agents", "evaluator.md");
    writeFileSync(evaluator, readFileSync(evaluator, "utf8").replace(/^model:.*$/m, "model: some-other-model"));
    assert.match(releaseProblems(dir, REPO, {}).join("\n"), /agents\/evaluator\.md model some-other-model differs/);
  });
});
