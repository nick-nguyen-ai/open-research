import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadContent, loadContribution } from "../src/load.js";
import { runValidation } from "../src/runner.js";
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
    const findings = runValidation(s.root, {});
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
  assert.deepEqual(runValidation(fixture, {}), []);
});

test("runValidation: a bad reference gives a C-S5 finding", () => {
  const s = scratch((evidence) => {
    const file = join(evidence, "references.yaml");
    writeFileSync(file, readFileSync(file, "utf8").replace("status: resolved", "status: ok"));
  });
  try {
    const findings = runValidation(s.root, {});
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
