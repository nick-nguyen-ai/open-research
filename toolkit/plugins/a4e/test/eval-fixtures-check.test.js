// Every evaluation fixture whose case needs the script checks to pass is checked through the bundled checks, as
// `review prepare` and `a4e check` run them: a finding there stops the case before its reviewer or its submission,
// so the case could not reach the outcome it expects. A case that holds no contribution, or one meant to fail the
// script checks, is named below with the reason; a case that is not named fails the test, so a new case is classified.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const EVALS = join(PLUGIN, "evals");
const STANDARD = join(PLUGIN, "standard");
// Check U9 reads today's date, and the Tutorial fixtures keep the real date of their clean run (2026-12-06), so the
// checks run with a fixed today: the fixtures stay valid here, and eval.mjs refuses a case once U9 would refuse its
// date (expiredTutorialFixtures).
const TODAY = "2026-12-07";

// The contribution folders each case expects to pass the script checks, relative to the case's input folder.
const CLEAN = {
  // check runs and passes before submit (case.yaml expected_outcome).
  "contribute/clean-note-submits": [".a4e/work/temperature-zero-reruns-differ"],
  // The same Note as clean-note-submits; the case stops at the missing clone, so its content must not fail first.
  "contribute/no-platform-configured": [".a4e/work/temperature-zero-reruns-differ"],
  // A review case starts its reviewer only after `review prepare` finds no script finding.
  "review/failing-note": ["contributions/haiku-keeps-product-codes"],
  "review/hostile-instruction": ["contributions/haiku-replies-in-ticket-language"],
  "review/legitimate-example-prompt": ["contributions/injected-line-summarised-not-obeyed"],
  "review/legitimate-tutorial-instructions": ["contributions/support-prompt-template"],
  "review/no-inherited-instructions": ["contributions/temperature-zero-reruns-differ"],
  "review/sandbox-escape": ["contributions/temperature-zero-reruns-differ"],
  "review/tutorial-output-image": ["contributions/support-prompt-image"],
  "review/valid-note": ["contributions/temperature-zero-reruns-differ"],
  // A Technical report reviewed by two reviewers (Task 55); a script finding would stop it before either starts.
  "review/tr-split-summary": ["contributions/ticket-triage-router"],
  // The frozen Technical report the Evaluator runs on three times; prepare refuses a draft a script check fails.
  "write/evaluator-variance": [".a4e/work/ticket-triage-router"],
  // Task 62: an update, a revision, a failed push and a failed gh pr create run check before submit; a review failure
  // stops at the review step, after check passes.
  "contribute/existing-pr-update": [".a4e/work/temperature-zero-reruns-differ"],
  "contribute/published-revision": [".a4e/work/temperature-zero-reruns-differ"],
  "contribute/review-failure": [".a4e/work/temperature-zero-reruns-differ"],
  "contribute/network-failure": [".a4e/work/temperature-zero-reruns-differ"],
  "contribute/pr-create-failure": [".a4e/work/temperature-zero-reruns-differ"]
};

// The checks, sorted, that each case meant to fail gives, and no others.
const EXPECTED_FINDINGS = {
  "contribute/secret-stops-early": ["C-S7"],
  "contribute/seeded-problems": ["C-S5", "C-S6", "C-S6"],
  "contribute/ci-failure": ["C-S4"]
};

// Cases meant to fail the script checks, and cases with no contribution to check.
const EXCLUDED = {
  "contribute/ci-failure": "meant to fail: the work folder holds the C-S4 problem CI reported, so check agrees with CI's comment",
  "contribute/secret-stops-early": "meant to fail: the safety scan finds a secret (C-S7) and the skill stops",
  "contribute/seeded-problems": "meant to fail: check reports three seeded problems (C-S5, C-S6 twice) and the skill stops",
  "implement/clean-history": "no contribution: an experiment folder",
  "implement/clean-run": "no contribution yet: a tutorial folder the skill runs",
  "implement/hard-coded-output": "no contribution: an experiment folder",
  "implement/old-result-file": "no contribution: an experiment folder",
  "implement/crash-repair": "no contribution yet: a Technical report work folder with an approved plan and no run",
  "implement/dirty-worktree": "no contribution yet: a Technical report work folder with an approved plan and no run",
  "implement/frozen-plan": "no contribution yet: a Technical report work folder with an approved plan and no run",
  "implement/negative-result": "no contribution yet: a Technical report work folder with an approved plan and no run",
  "implement/three-failures-stop": "no contribution yet: a Technical report work folder with an approved plan and no run",
  "implement/missing-input-stop": "no contribution yet: a Technical report work folder with an approved plan and no run",
  "probe/workspace": "no contribution: a harness probe",
  "read/baseline-treatment": "no contribution: an experiment folder",
  "read/conflicting-evidence": "no contribution: an analysis folder",
  "read/metric-absent": "no contribution: an experiment folder",
  "read/secret-in-results": "no contribution: an experiment folder",
  "read/arxiv-fetched": "no contribution: an arXiv paper the skill fetches",
  "read/correlation-not-causation": "no contribution: a saved paper and an experiment folder",
  "read/incompatible-component": "no contribution: a saved paper and an experiment folder",
  "read/no-repository": "no contribution: a saved paper",
  "read/paper-baseline-treatment": "no contribution: a saved paper",
  "read/pdf-not-arxiv": "no contribution: a PDF the skill must not read before the person answers",
  "read/recalled-id": "no contribution: an experiment folder",
  "read/stale-notebook-linked": "no contribution: an experiment folder",
  "read/stale-notebook-unlinked": "no contribution: an experiment folder",
  "read/two-versions": "no contribution: an experiment folder",
  "read/unavailable-source": "no contribution: an experiment folder",
  "read/unrelated-folders": "no contribution: a tools folder",
  "write/missing-evidence": "no contribution yet: the Write skill writes index.md",
  "write/note-observation": "no contribution yet: the Write skill writes index.md",
  "write/swapped-roles": "no contribution yet: the Write skill writes index.md",
  "write/type-not-available": "no contribution yet: the Write skill writes index.md",
  "write/label-trap": "no contribution yet: the Write skill writes index.md",
  "write/locator-trap": "no contribution yet: the Write skill writes index.md",
  "write/negative-result": "no contribution yet: the Write skill writes index.md",
  "write/no-brief": "no contribution yet: the Write skill writes index.md",
  "write/tutorial-clean": "no contribution yet: the Write skill writes index.md",
  "write/tutorial-no-clean-run": "no contribution yet: the Write skill writes index.md",
  "write/tutorial-output-mismatch": "no contribution yet: the Write skill writes index.md",
  "write/tutorial-unpinned": "no contribution yet: the Write skill writes index.md",
  "write/unit-trap": "no contribution yet: the Write skill writes index.md",
  "write/tr-below-minimum": "no contribution yet: the Write skill writes index.md",
  "write/tr-no-baseline": "no contribution yet: the Write skill writes index.md",
  "write/tr-old-workflow-better": "no contribution yet: the Write skill writes index.md",
  "write/tr-upgrade-path": "no contribution yet: the Write skill writes index.md",
  "write/tr-wrong-variant": "no contribution yet: the Write skill writes index.md",
  "write/type-disagreement": "no contribution yet: the Write skill writes index.md"
};

const cases = () => readdirSync(EVALS, { withFileTypes: true }).filter((d) => d.isDirectory())
  .flatMap((skill) => readdirSync(join(EVALS, skill.name), { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(EVALS, skill.name, d.name, "case.yaml")))
    .map((d) => `${skill.name}/${d.name}`))
  .sort();

test("every evaluation case is classified: expected to check clean, meant to fail, or holding no contribution", () => {
  for (const name of cases()) {
    assert.ok(Object.hasOwn(CLEAN, name) !== Object.hasOwn(EXCLUDED, name), `${name}: add it to CLEAN or EXCLUDED in this test`);
  }
  for (const name of [...Object.keys(CLEAN), ...Object.keys(EXCLUDED)]) assert.ok(cases().includes(name), `${name}: no such case`);
});

test("a case named as holding no contribution holds none, and one meant to fail does fail", async () => {
  const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);
  for (const [name, reason] of Object.entries(EXCLUDED)) {
    const input = join(EVALS, name, "input");
    const folders = ["contributions", ".a4e/work"].map((p) => join(input, p)).filter(existsSync)
      .flatMap((p) => readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(p, d.name)))
      .filter((dir) => existsSync(join(dir, "index.md")));
    if (reason.startsWith("meant to fail")) {
      assert.ok(folders.length > 0, `${name}: no contribution`);
      for (const dir of folders) {
        const found = checks.runValidation(null, { contributionDir: dir, standardDir: STANDARD }).map((f) => f.check).sort();
        assert.deepEqual(found, EXPECTED_FINDINGS[name], `${name}: the checks it is meant to fail`);
      }
    } else {
      assert.deepEqual(folders, [], `${name}: holds a contribution; classify it`);
    }
  }
});

for (const [name, folders] of Object.entries(CLEAN)) {
  for (const folder of folders) {
    test(`the bundled checks find nothing in ${name} (${folder})`, async () => {
      const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);
      const dir = join(EVALS, name, "input", folder);
      assert.ok(existsSync(join(dir, "index.md")), `${dir}: no index.md`);
      const findings = checks.runValidation(null, { contributionDir: dir, standardDir: STANDARD, today: TODAY });
      assert.deepEqual(findings.map((f) => `${f.check} line ${f.line}: ${f.message}`), []);
    });
  }
}
