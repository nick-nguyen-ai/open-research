import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadContent, loadContribution } from "../src/load.js";
import { runValidation } from "../src/runner.js";
import { STANDARD_DIR } from "./standard-dir.js";
import { hashFile } from "../src/fingerprint.js";

const fixture = fileURLToPath(new URL("./fixtures/evidence-root/", import.meta.url));
const ID = "eval-cost-note";

// A scratch copy of the fixture, with `edit(evidenceDir, contributionDir)` applied.
function scratch(edit) {
  const root = mkdtempSync(join(tmpdir(), "evidence-root-"));
  cpSync(fixture, root, { recursive: true });
  const dir = join(root, "contributions", ID);
  edit?.(join(dir, "evidence"), dir);
  return { root, dir, done: () => rmSync(root, { recursive: true, force: true }) };
}

function loaded(edit) {
  const s = scratch(edit);
  try {
    const content = loadContent(s.root);
    return { content, c: content.contributions[0], dir: s.dir };
  } finally {
    s.done();
  }
}

test("loads claims, references, runs, file hashes and reviews", () => {
  const s = scratch();
  try {
    const content = loadContent(s.root);
    assert.deepEqual(content.errors, []);
    const { evidence, reviews } = content.contributions[0];
    assert.deepEqual(evidence.claims.map((c) => c.id), ["cost-drop", "prior-cache"]);
    assert.deepEqual(evidence.references.map((r) => r.key), ["vaswani2017"]);
    assert.equal(evidence.runs.length, 1);
    assert.equal(evidence.runs[0].data.id, "eval-01");
    assert.match(evidence.runs[0].file, /eval-01\.yaml$/);
    const scores = evidence.files.find((f) => f.path === "results/eval-01/scores.json");
    assert.equal(scores.sha256, hashFile(join(s.dir, "evidence", "results", "eval-01", "scores.json")));
    assert.deepEqual(reviews.author.map((r) => r.round), [3]);
    assert.deepEqual(reviews.independent.map((r) => r.round), [1]);
  } finally {
    s.done();
  }
});

test("reviews/round-03.json loads with round 3, its data and its raw bytes", () => {
  const s = scratch();
  try {
    const [r] = loadContent(s.root).contributions[0].reviews.author;
    assert.equal(r.round, 3);
    assert.deepEqual(r.data, { round: 3, marker: "author" });
    assert.deepEqual(r.bytes, readFileSync(join(s.dir, "reviews", "round-03.json")));
    assert.match(r.file, /round-03\.json$/);
  } finally {
    s.done();
  }
});

test("a contribution with no evidence folder loads with empty arrays and no error", () => {
  const { content, c } = loaded((evidence, dir) => {
    rmSync(evidence, { recursive: true });
    rmSync(join(dir, "reviews"), { recursive: true });
  });
  assert.deepEqual(content.errors, []);
  assert.deepEqual(c.evidence, { claims: [], references: [], runs: [], files: [] });
  assert.deepEqual(c.reviews, { author: [], independent: [] });
});

test("loadContribution loads the evidence of a single folder", () => {
  const s = scratch();
  try {
    const content = loadContribution(s.dir);
    assert.deepEqual(content.errors, []);
    assert.equal(content.contributions[0].evidence.claims.length, 2);
  } finally {
    s.done();
  }
});

test("two claims with id accuracy give a duplicate-id load error", () => {
  const { content } = loaded((evidence) => {
    const two = [0, 1].map(() => `- id: accuracy\n  kind: observation\n  text: "t"\n  artifact: a.md\n`).join("");
    writeFileSync(join(evidence, "claims.yaml"), two);
  });
  const errs = content.errors.filter((e) => /duplicate claim id/.test(e.message));
  assert.equal(errs.length, 1);
  assert.equal(errs[0].rule, "load");
  assert.equal(errs[0].check, "C-S3");
  assert.match(errs[0].message, /accuracy/);
  assert.ok(errs[0].fix.length > 0);
});

test("two run records with id eval-01 give a duplicate-run load error", () => {
  const { content } = loaded((evidence) => {
    writeFileSync(join(evidence, "runs", "again.yaml"), "id: eval-01\nobserved:\n  outputs: []\n");
  });
  const errs = content.errors.filter((e) => /duplicate run id/.test(e.message));
  assert.equal(errs.length, 1);
  assert.equal(errs[0].check, "C-S3");
  assert.match(errs[0].message, /eval-01/);
  assert.ok(errs[0].fix.length > 0);
});

test("two runs listing the same output path give a load error", () => {
  const { content } = loaded((evidence) => {
    writeFileSync(
      join(evidence, "runs", "other.yaml"),
      "id: eval-02\nobserved:\n  outputs:\n    - { path: results/eval-01/scores.json, sha256: \"1111\" }\n"
    );
  });
  const errs = content.errors.filter((e) => /output path/.test(e.message));
  assert.equal(errs.length, 1);
  assert.equal(errs[0].check, "C-S3");
  assert.match(errs[0].message, /results\/eval-01\/scores\.json/);
  assert.match(errs[0].message, /eval-01/);
  assert.match(errs[0].message, /eval-02/);
});

test("a value with file ../../secret.json gives an error with reason parent-segment", () => {
  const { content } = loaded((evidence) => {
    writeFileSync(
      join(evidence, "claims.yaml"),
      '- id: leak\n  kind: result\n  text: "t"\n  values:\n    - { value: 1, file: ../../secret.json, pointer: /x }\n'
    );
  });
  const errs = content.errors.filter((e) => e.check === "C-S3");
  assert.equal(errs.length, 1);
  assert.equal(errs[0].rule, "load");
  assert.match(errs[0].message, /parent-segment/);
  assert.match(errs[0].message, /secret\.json/);
  assert.ok(errs[0].fix.length > 0);
});

test("table files and observation artifacts also go through the safe resolver", () => {
  const { content } = loaded((evidence) => {
    writeFileSync(
      join(evidence, "claims.yaml"),
      [
        '- id: t1\n  kind: result\n  text: "t"\n  table: { file: /etc/passwd }\n',
        '- id: o1\n  kind: observation\n  text: "t"\n  artifact: "a\\\\b.md"\n'
      ].join("")
    );
  });
  const reasons = content.errors.filter((e) => e.check === "C-S3").map((e) => e.message);
  assert.equal(reasons.length, 2);
  assert.ok(reasons.some((m) => /absolute/.test(m)));
  assert.ok(reasons.some((m) => /backslash/.test(m)));
});

test("a path to a file that does not exist is not a load error", () => {
  const { content } = loaded((evidence) => {
    writeFileSync(
      join(evidence, "claims.yaml"),
      '- id: gone\n  kind: result\n  text: "t"\n  values:\n    - { value: 1, file: results/none.json, pointer: /x }\n'
    );
  });
  assert.deepEqual(content.errors, []);
});

test("a registry that is not a list is a parse error, and unparseable YAML too", () => {
  const { content } = loaded((evidence) => {
    writeFileSync(join(evidence, "claims.yaml"), "id: not-a-list\n");
    writeFileSync(join(evidence, "references.yaml"), "- key: [unclosed\n");
  });
  assert.equal(content.errors.length, 2);
  assert.ok(content.errors.every((e) => e.rule === "parse" && e.fix.length > 0));
});

test("runValidation: a string value gives exactly one C-S3 finding", () => {
  const s = scratch((evidence) => {
    const file = join(evidence, "claims.yaml");
    writeFileSync(file, readFileSync(file, "utf8").replace("value: 0.42", 'value: "0.42"'));
  });
  try {
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR });
    const cs3 = findings.filter((f) => f.check === "C-S3");
    assert.equal(cs3.length, 1);
    assert.match(cs3[0].file, /claims\.yaml$/);
    assert.match(cs3[0].message, /number/);
    assert.ok(cs3[0].fix.length > 0);
    assert.equal(findings.length, 1);
  } finally {
    s.done();
  }
});

test("runValidation: the fixture is clean", () => {
  assert.deepEqual(runValidation(fixture, { standardDir: STANDARD_DIR }), []);
});

test("runValidation: a bad reference gives a C-S5 finding", () => {
  const s = scratch((evidence) => {
    const file = join(evidence, "references.yaml");
    writeFileSync(file, readFileSync(file, "utf8").replace("status: resolved", "status: ok"));
  });
  try {
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR });
    assert.equal(findings.length, 1);
    assert.equal(findings[0].check, "C-S5");
    assert.match(findings[0].message, /resolved/);
  } finally {
    s.done();
  }
});

test("./a and a count as the same output path, and a run with no id does not print undefined", () => {
  const { content } = loaded((evidence) => {
    writeFileSync(join(evidence, "runs", "eval-01.yaml"), "id: eval-01\nobserved:\n  outputs:\n    - { path: ./results/x.json, sha256: \"1\" }\n");
    writeFileSync(join(evidence, "runs", "noid.yaml"), "observed:\n  outputs:\n    - { path: results/x.json, sha256: \"1\" }\n");
  });
  const errs = content.errors.filter((e) => /output path/.test(e.message));
  assert.equal(errs.length, 1);
  assert.doesNotMatch(errs[0].message, /undefined/);
  assert.match(errs[0].message, /noid\.yaml/);
});

test("the fixture's run hash is the real hash and every claim has a marker", () => {
  const s = scratch();
  try {
    const { evidence, body } = loadContent(s.root).contributions[0];
    const output = evidence.runs[0].data.observed.outputs[0];
    assert.equal(output.sha256, evidence.files.find((f) => f.path === output.path).sha256);
    for (const c of evidence.claims) assert.ok(body.includes(`[claim:${c.id}]`));
  } finally {
    s.done();
  }
});

// ---- run records through runValidation (C-S3, spec 5.4) ---------------------------------------

function withRun(text) {
  return scratch((evidence) => writeFileSync(join(evidence, "runs", "eval-01.yaml"), text));
}
const RUN_HEAD = "id: eval-01\nrecorded: after-the-fact\nrole: treatment\n";
const HASH = "f20f7604e53946bc507eca3e28599c5e5e6b5cf71f52e6c3079b9f062149a83c";

test("runValidation: an invalid run record gives a C-S3 finding on the run file with a fix", () => {
  const s = withRun(`${RUN_HEAD}observed:\n  outputs: []\n  recorded_at: "2026-12-02T10:00:00Z"\nsupplied:\n  command: python eval.py\n`);
  try {
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.rule !== "typechecks-note"); // a broken run record also leaves the Note without a usable artifact (N3.s); these tests are about the run record
    assert.equal(findings.length, 1);
    assert.equal(findings[0].check, "C-S3");
    assert.match(findings[0].file, /runs[\\/]eval-01\.yaml$/);
    assert.match(findings[0].message, /exit_code/);
    assert.ok(findings[0].fix.length > 0);
  } finally {
    s.done();
  }
});

test("runValidation: an exit_code that is neither an integer nor unknown is explained", () => {
  const s = withRun(`${RUN_HEAD}observed:\n  outputs: []\n  recorded_at: "2026-12-02T10:00:00Z"\nsupplied:\n  command: python eval.py\n  exit_code: later\n`);
  try {
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.rule !== "typechecks-note"); // a broken run record also leaves the Note without a usable artifact (N3.s); these tests are about the run record
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /exit_code is not an accepted value; an integer, or "unknown"/);
  } finally {
    s.done();
  }
});

test("runValidation: dirty code without patch or unrebuildable is explained", () => {
  const live = [
    "id: eval-01", "recorded: live", "role: treatment", "observed:",
    "  command: python eval.py",
    "  code: { repository: r, commit: c, dirty: true }",
    "  runtime: python 3.12", "  started: 2026-11-20T09:14:00Z", "  ended: 2026-11-20T09:52:10Z",
    "  exit_code: 1", "  outputs: []", "supplied: {}", ""
  ].join("\n");
  const s = withRun(live);
  try {
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.rule !== "typechecks-note");
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /dirty: true.*"patch" or "unrebuildable"/);
    assert.match(findings[0].message, /"untracked"/);
  } finally {
    s.done();
  }
});

test("runValidation: unrebuildable code that still keeps a copied untracked file is explained (Task 60 fix round 1)", () => {
  const live = [
    "id: eval-01", "recorded: live", "role: treatment", "observed:",
    "  command: python eval.py",
    `  code: { repository: r, commit: c, dirty: true, unrebuildable: a file was not text, untracked: [{ path: helper.py, sha256: "${HASH}" }] }`,
    "  runtime: python 3.12", "  started: 2026-11-20T09:14:00Z", "  ended: 2026-11-20T09:52:10Z",
    "  exit_code: 1", "  outputs: []", "supplied: {}", ""
  ].join("\n");
  const s = withRun(live);
  try {
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.rule !== "typechecks-note");
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /"unrebuildable" and also a saved patch or untracked files/);
  } finally {
    s.done();
  }
});

test("runValidation: a count of untracked files elsewhere with dirty: false is explained (Task 61 fix round 3)", () => {
  const live = [
    "id: eval-01", "recorded: live", "role: treatment", "observed:",
    "  command: python eval.py",
    "  code: { repository: r, commit: c, dirty: false, untracked_elsewhere: 2 }",
    "  runtime: python 3.12", "  started: 2026-11-20T09:14:00Z", "  ended: 2026-11-20T09:52:10Z",
    "  exit_code: 1", "  outputs: []", "supplied: {}", ""
  ].join("\n");
  const s = withRun(live);
  try {
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.rule !== "typechecks-note");
    assert.equal(findings.length, 1, JSON.stringify(findings));
    assert.match(findings[0].message, /counts untracked files the run left out of its code under "untracked_elsewhere", so it must have dirty: true/);
  } finally {
    s.done();
  }
});

test("runValidation: same_as is no longer a field of an untracked entry (Task 61 fix round 1: every run copies its own files)", () => {
  const live = [
    "id: eval-01", "recorded: live", "role: treatment", "observed:",
    "  command: python eval.py",
    `  code: { repository: r, commit: c, dirty: true, untracked: [{ path: fresh/helper.py, sha256: "${HASH}", same_as: code/helper.py }] }`,
    "  runtime: python 3.12", "  started: 2026-11-20T09:14:00Z", "  ended: 2026-11-20T09:52:10Z",
    "  exit_code: 1", "  outputs: []", "supplied: {}", ""
  ].join("\n");
  const s = withRun(live);
  try {
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.rule === "schema");
    assert.ok(findings.some((f) => f.check === "C-S3" && /same_as/.test(`${f.message} ${f.fix}`)), JSON.stringify(findings));
  } finally {
    s.done();
  }
});

// ---- Task 61, ruling 1a: the code evidence a run record names is really there, with the hashes it records.

const sha256Of = (text) => createHash("sha256").update(text).digest("hex");
const PATCH_TEXT = "diff --git a/eval.py b/eval.py\n--- a/eval.py\n+++ b/eval.py\n@@ -1 +1 @@\n-print(1)\n+print(2)\n";
const UNTRACKED_TEXT = "print('helper')\n";
const TWIN_TEXT = "print('twin')\n";

// A live run eval-01 with the code given (YAML flow), and the evidence files `files` ({ path below evidence/: text }).
// Returns the schema rule's findings, the ones these checks give.
function codeEvidence(code, files) {
  const live = [
    "id: eval-01", "recorded: live", "role: treatment", "observed:",
    "  command: python eval.py",
    `  code: ${code}`,
    "  runtime: python 3.12", "  started: 2026-11-20T09:14:00Z", "  ended: 2026-11-20T09:52:10Z",
    "  exit_code: 1", "  outputs: []", "supplied: {}", ""
  ].join("\n");
  const s = scratch((evidence) => {
    writeFileSync(join(evidence, "runs", "eval-01.yaml"), live);
    for (const [path, text] of Object.entries(files)) {
      const abs = join(evidence, ...path.split("/"));
      mkdirSync(join(abs, ".."), { recursive: true });
      writeFileSync(abs, text);
    }
  });
  try {
    return runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.rule === "schema");
  } finally {
    s.done();
  }
}

const patchCode = `{ repository: r, commit: c, dirty: true, patch: runs/eval-01.patch, patch_sha256: "${sha256Of(PATCH_TEXT)}" }`;
const untrackedCode = `{ repository: r, commit: c, dirty: true, untracked: [{ path: src/helper.py, sha256: "${sha256Of(UNTRACKED_TEXT)}" }] }`;
const twinCode = `{ repository: r, commit: c, dirty: true, untracked: [{ path: fresh/twin.py, sha256: "${sha256Of(TWIN_TEXT)}" }] }`;

// No finding may quote a file's content: only paths, the run and what to do.
function assertNoContent(findings) {
  for (const f of findings) {
    for (const text of [PATCH_TEXT, UNTRACKED_TEXT, TWIN_TEXT, "print(2)", "print('helper')", "print('twin')", "print('changed')"]) {
      assert.ok(!`${f.message} ${f.fix}`.includes(text), `${f.message} quotes ${text}`);
    }
  }
}

test("runValidation: the run patch the record names and its hash pass", () => {
  assert.deepEqual(codeEvidence(patchCode, { "runs/eval-01.patch": PATCH_TEXT }), []);
});

test("runValidation: a run patch the contribution does not hold is flagged (C-S3)", () => {
  const findings = codeEvidence(patchCode, {});
  assert.equal(findings.length, 1);
  assert.equal(findings[0].check, "C-S3");
  assert.match(findings[0].message, /the patch evidence\/runs\/eval-01\.patch of run "eval-01" is not in the contribution/);
  assert.ok(findings[0].fix.length > 0);
  assertNoContent(findings);
});

test("runValidation: a run patch whose sha256 differs from patch_sha256 is flagged without its content (C-S3)", () => {
  const findings = codeEvidence(patchCode, { "runs/eval-01.patch": `${PATCH_TEXT}changed\n` });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].check, "C-S3");
  assert.match(findings[0].message, /the patch evidence\/runs\/eval-01\.patch of run "eval-01" does not have the sha256 the record gives as patch_sha256/);
  assertNoContent(findings);
});

test("runValidation: a copied untracked file the contribution does not hold is flagged (C-S3)", () => {
  assert.deepEqual(codeEvidence(untrackedCode, { "code/untracked/eval-01/src/helper.py": UNTRACKED_TEXT }), []);
  const findings = codeEvidence(untrackedCode, {});
  assert.equal(findings.length, 1);
  assert.equal(findings[0].check, "C-S3");
  assert.match(findings[0].message, /untracked file "src\/helper\.py" of run "eval-01" was copied to evidence\/code\/untracked\/eval-01\/src\/helper\.py, which the contribution does not hold/);
  assert.ok(findings[0].fix.length > 0);
  assertNoContent(findings);
});

test("runValidation: a copied untracked file whose sha256 differs from the record's is flagged without its content (C-S3)", () => {
  const findings = codeEvidence(untrackedCode, { "code/untracked/eval-01/src/helper.py": "print('changed')\n" });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].check, "C-S3");
  assert.match(findings[0].message, /untracked file "src\/helper\.py" of run "eval-01": its copy evidence\/code\/untracked\/eval-01\/src\/helper\.py does not have the sha256 the record gives/);
  assertNoContent(findings);
});

test("runValidation: a file a run copied that was byte for byte one of evidence/code/ stays valid when evidence/code/ changes later (fix round 1)", () => {
  // The run's own copy is under untracked/<run id>/, so a later repair or copy that replaces evidence/code/twin.py
  // leaves the record true.
  const own = { "code/untracked/eval-01/fresh/twin.py": TWIN_TEXT };
  assert.deepEqual(codeEvidence(twinCode, { ...own, "code/twin.py": TWIN_TEXT }), []);
  assert.deepEqual(codeEvidence(twinCode, { ...own, "code/twin.py": "print('changed')\n" }), []);
  assert.deepEqual(codeEvidence(twinCode, own), []);
  // Without its own copy the record is flagged, whatever evidence/code/ holds.
  const findings = codeEvidence(twinCode, { "code/twin.py": TWIN_TEXT });
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /untracked file "fresh\/twin\.py" of run "eval-01" was copied to evidence\/code\/untracked\/eval-01\/fresh\/twin\.py, which the contribution does not hold/);
  assert.match(findings[0].fix, /never edited or deleted/);
  assertNoContent(findings);
});

// ---- Stage 3 fix wave F7 (A-M3): the record's own paths cannot redirect the code evidence check.

test("runValidation: a patch named other than runs/<run id>.patch is flagged, even when it resolves to the run's patch (fix wave F7)", () => {
  const files = { "runs/eval-01.patch": PATCH_TEXT, "runs/other.patch": PATCH_TEXT };
  for (const patch of ["runs/../runs/eval-01.patch", "./runs/eval-01.patch", "runs/other.patch", "runs//eval-01.patch"]) {
    const code = `{ repository: r, commit: c, dirty: true, patch: "${patch}", patch_sha256: "${sha256Of(PATCH_TEXT)}" }`;
    const findings = codeEvidence(code, files);
    assert.equal(findings.length, 1, `${patch}: ${findings.map((f) => f.message).join(" | ")}`);
    assert.equal(findings[0].check, "C-S3");
    assert.equal(findings[0].message, `the patch of run "eval-01" is named ${patch}, but a run's patch is always runs/eval-01.patch`);
    assert.match(findings[0].fix, /set patch to runs\/eval-01\.patch, the path the run saved its patch at/);
    assertNoContent(findings);
  }
});

test("runValidation: an untracked file's path that is not a plain relative path is refused by the schema, so it cannot point at another copy (fix wave F7)", () => {
  // Each of these, joined below code/untracked/eval-01/, would lead the hash check to a file the record does not own.
  const bad = ["../eval-01/src/helper.py", "src/../src/helper.py", "./src/helper.py", "src//helper.py", "src/.", "/src/helper.py", "C:/src/helper.py", "src\\\\helper.py", ".."];
  const files = { "code/untracked/eval-01/src/helper.py": UNTRACKED_TEXT };
  for (const path of bad) {
    const code = `{ repository: r, commit: c, dirty: true, untracked: [{ path: "${path}", sha256: "${sha256Of(UNTRACKED_TEXT)}" }] }`;
    const findings = codeEvidence(code, files);
    assert.equal(findings.length, 1, `${path}: ${findings.map((f) => f.message).join(" | ")}`);
    assert.equal(findings[0].check, "C-S3");
    assert.match(findings[0].message, /\/observed\/code\/untracked\/0\/path is not a plain relative path/);
    assert.match(findings[0].fix, /relative to the folder the run worked in, with \/ between folders and no empty, \. or \.\. part/);
  }
  // A plain relative path, a dotted file name included, stays valid.
  for (const path of ["src/helper.py", ".env.example", "a/.hidden/b..c.py"]) {
    const copy = `code/untracked/eval-01/${path}`;
    const code = `{ repository: r, commit: c, dirty: true, untracked: [{ path: "${path}", sha256: "${sha256Of(UNTRACKED_TEXT)}" }] }`;
    assert.deepEqual(codeEvidence(code, { [copy]: UNTRACKED_TEXT }), [], path);
  }
});

test("runValidation: the code evidence of an after-the-fact record's supplied code is checked too", () => {
  const record = [
    "id: eval-01", "recorded: after-the-fact", "role: treatment",
    "observed:", "  outputs: []", '  recorded_at: "2026-12-02T10:00:00Z"',
    "supplied:", "  command: python eval.py", "  exit_code: 1",
    `  code: ${patchCode}`, ""
  ].join("\n");
  const s = withRun(record);
  try {
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.rule === "schema");
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /the patch evidence\/runs\/eval-01\.patch of run "eval-01" is not in the contribution/);
  } finally {
    s.done();
  }
});

test("runValidation: an output path outside results/<run-id>/ gives a C-S3 finding (R13)", () => {
  const s = withRun(
    `${RUN_HEAD}observed:\n  outputs:\n    - { path: results/other-run/scores.json, sha256: "${HASH}" }\n  recorded_at: "2026-12-02T10:00:00Z"\nsupplied:\n  command: python eval.py\n  exit_code: 0\n`
  );
  try {
    // The claims rule also notices that the record no longer lists the file the claims use; this test is about the prefix.
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.rule !== "claims" && f.rule !== "typechecks-note");
    assert.equal(findings.length, 1);
    assert.equal(findings[0].check, "C-S3");
    assert.match(findings[0].message, /results\/other-run\/scores\.json.*must start with results\/eval-01\//);
    assert.ok(findings[0].fix.length > 0);
  } finally {
    s.done();
  }
});

test("runValidation: ./results/<id>/ and nested output paths pass the prefix check", () => {
  const s = withRun(
    `${RUN_HEAD}observed:\n  outputs:\n    - { path: ./results/eval-01/a/b.json, sha256: "${HASH}" }\n  recorded_at: "2026-12-02T10:00:00Z"\nsupplied:\n  command: python eval.py\n  exit_code: 0\n`
  );
  try {
    assert.deepEqual(runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S3" && f.rule !== "claims"), []);
  } finally {
    s.done();
  }
});

test("runValidation: exit_code 0 with no outputs gives one C-S3 finding with a fix", () => {
  const s = withRun(`${RUN_HEAD}observed:\n  outputs: []\n  recorded_at: "2026-12-02T10:00:00Z"\nsupplied:\n  command: python eval.py\n  exit_code: 0\n`);
  try {
    const findings = runValidation(s.root, { standardDir: STANDARD_DIR }).filter((f) => f.rule !== "typechecks-note"); // a broken run record also leaves the Note without a usable artifact (N3.s); these tests are about the run record
    assert.equal(findings.length, 1);
    assert.equal(findings[0].check, "C-S3");
    assert.match(findings[0].message, /outputs is empty, but the run has exit_code 0/);
    assert.ok(findings[0].fix.length > 0);
  } finally {
    s.done();
  }
});
