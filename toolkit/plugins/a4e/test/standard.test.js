// The release test (spec 6.1, N32): the plugin version is the standard's version, and every
// change to the standard is a new release. The "last release is final" rule applies only when
// A4E_RELEASE_CHECK=final, which CI sets for main and for pull requests into main (R16).
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hashFile, loadStandard, standardHash } from "../checks/a4e-checks.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const REPO = resolve(PLUGIN, "..", "..", "..");
const CHANGED = "the standard changed: add a release to standard/releases.json, bump criteria_version and the plugin version";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const agentModel = (path) => readFileSync(path, "utf8").match(/^model:\s*(\S+)\s*$/m)?.[1];
// The full standard hash a calibration report names on its "Candidate standard" line, or undefined.
const reportHash = (text) => text.match(/^- Candidate standard: `([0-9a-f]{64})`/m)?.[1];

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
    const report = r.calibration_report && join(repoRoot, r.calibration_report);
    if (needsReport && !(report && existsSync(report))) {
      problems.push(`final release ${r.criteria_version} names no committed calibration report`);
    }
    // Ruling S3-20, step 6: a final release's report measured that release's own standard, not another candidate.
    if (r.final && report && existsSync(report) && reportHash(readFileSync(report, "utf8")) !== r.standard_sha256) {
      problems.push(`final release ${r.criteria_version}'s calibration report does not name its standard_sha256`);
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
    editJson(join(dir, "standard", "version.json"), (v) => (v.criteria_version = "2000.1.1"));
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
      r.releases.at(-1).calibration_report = null;
    });
    assert.match(releaseProblems(dir, REPO, {}).join("\n"), /names no committed calibration report/);
    editJson(releases, (r) => (r.releases.at(-1).calibration_report = "evals/review/reports/missing.md"));
    assert.match(releaseProblems(dir, REPO, {}).join("\n"), /names no committed calibration report/);
    // A report that exists passes this rule; the report used here names the release's own hash (ruling S3-20).
    const hash = readJson(releases).releases.at(-1).standard_sha256;
    writeFileSync(join(dir, "report.md"), `# Calibration report (pilot)\n\n- Candidate standard: \`${hash}\` (criteria version x)\n`);
    editJson(releases, (r) => (r.releases.at(-1).calibration_report = "report.md"));
    assert.deepEqual(releaseProblems(dir, dir, {}), []);
  });
});

test("a final release's calibration report must name that release's own standard_sha256 (ruling S3-20)", () => {
  withPluginCopy((dir) => {
    const releases = join(dir, "standard", "releases.json");
    const hash = readJson(releases).releases.at(-1).standard_sha256;
    const report = (named) => `# Calibration report (pilot)\n\n- Candidate standard: \`${named}\` (criteria version x)\n`;
    editJson(releases, (r) => {
      r.releases.at(-1).final = true;
      r.releases.at(-1).calibration_report = "report.md";
    });
    writeFileSync(join(dir, "report.md"), report("0".repeat(64)));
    assert.match(releaseProblems(dir, dir, {}).join("\n"), /calibration report does not name its standard_sha256/);
    writeFileSync(join(dir, "report.md"), "# A report that names no candidate\n");
    assert.match(releaseProblems(dir, dir, {}).join("\n"), /calibration report does not name its standard_sha256/);
    writeFileSync(join(dir, "report.md"), report(hash));
    assert.deepEqual(releaseProblems(dir, dir, {}), []);
    // A release that is not final yet is not held to it: its report may still be on the way.
    editJson(releases, (r) => (r.releases.at(-1).final = false));
    writeFileSync(join(dir, "report.md"), report("0".repeat(64)));
    assert.deepEqual(releaseProblems(dir, dir, {}), []);
  });
});

// agents/reviewer.md sets the reviewer's prompt, tools and model, and is not part of the standard's hash. Until the
// Stage 4 release brings it under one (owner decision 41), the file is frozen: its sha256 at the last calibrated
// release is recorded in evals/review/README.md ("The reviewer agent's file"), and a change to the file without a new
// line there fails. The hash is hashFile's: line endings read as LF and no BOM, so every checkout gives the same value.
const REVIEW_README = join(REPO, "evals", "review", "README.md");

// Problems with the reviewer agent's recorded hash: the last release that names a calibration report must have a
// recorded line, and its hash must be the file's.
function reviewerAgentProblems(pluginDir, readme) {
  const { releases } = readJson(join(pluginDir, "standard", "releases.json"));
  const calibrated = releases.filter((r) => r.calibration_report).at(-1);
  if (!calibrated) return [];
  const recorded = new Map(
    [...readme.matchAll(/^- (\d{4}\.\d+\.\d+) \(`([0-9a-f]{12})`\): `agents\/reviewer\.md` sha256 `([0-9a-f]{64})`$/gm)]
      .map((m) => [m[1], { prefix: m[2], sha256: m[3] }])
  );
  const line = recorded.get(calibrated.criteria_version);
  if (!line) return [`no agents/reviewer.md sha256 is recorded for the calibrated release ${calibrated.criteria_version}`];
  const problems = [];
  if (line.prefix !== calibrated.standard_sha256.slice(0, 12)) {
    problems.push(`the recorded line for ${calibrated.criteria_version} names standard ${line.prefix}, not ${calibrated.standard_sha256.slice(0, 12)}`);
  }
  const actual = hashFile(join(pluginDir, "agents", "reviewer.md"));
  if (actual !== line.sha256) {
    problems.push(`agents/reviewer.md changed (sha256 ${actual}) since its hash was recorded for ${calibrated.criteria_version}: it is frozen until a release hashes it (owner decision 41)`);
  }
  return problems;
}

test("agents/reviewer.md is the file recorded beside the last calibrated release (frozen, owner decision 41)", () => {
  assert.deepEqual(reviewerAgentProblems(PLUGIN, readFileSync(REVIEW_README, "utf8")), []);
});

test("a change to agents/reviewer.md, CRLF aside, fails until its hash is recorded again", () => {
  const readme = readFileSync(REVIEW_README, "utf8");
  withPluginCopy((dir) => {
    const agent = join(dir, "agents", "reviewer.md");
    const text = readFileSync(agent, "utf8").replace(/\r\n/g, "\n");
    writeFileSync(agent, text);
    assert.deepEqual(reviewerAgentProblems(dir, readme), [], "an LF checkout gives the recorded hash");
    writeFileSync(agent, text.replace(/\n/g, "\r\n"));
    assert.deepEqual(reviewerAgentProblems(dir, readme), [], "a CRLF checkout gives the recorded hash");
    writeFileSync(agent, `${text} `);
    assert.match(reviewerAgentProblems(dir, readme).join("\n"), /agents\/reviewer\.md changed/);
    assert.match(reviewerAgentProblems(dir, "").join("\n"), /no agents\/reviewer\.md sha256 is recorded/);
  });
});

test("an agent whose model differs from version.json fails", () => {
  withPluginCopy((dir) => {
    const evaluator = join(dir, "agents", "evaluator.md");
    writeFileSync(evaluator, readFileSync(evaluator, "utf8").replace(/^model:.*$/m, "model: some-other-model"));
    assert.match(releaseProblems(dir, REPO, {}).join("\n"), /agents\/evaluator\.md model some-other-model differs/);
  });
});
