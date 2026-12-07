import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { stringify } from "yaml";
import { check, CHECKS, formatValue } from "../src/rules/claims.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContribution } from "../src/load.js";
import { hashFile } from "../src/fingerprint.js";
import { loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const NOTE = { id: "demo", type: "note" };

// Builds a contribution folder: index.md with `fm` and `body`, evidence files, claims and run records.
// `runs` maps a run id to { exit_code, outputs: [paths relative to evidence/], hashes: { path: sha } }.
function make({ fm = NOTE, body, claims, files = {}, runs = {}, refs }) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-claims-"));
  const evidence = join(dir, "evidence");
  const put = (rel, bytes) => {
    mkdirSync(dirname(join(evidence, rel)), { recursive: true });
    writeFileSync(join(evidence, rel), bytes);
  };
  writeFileSync(join(dir, "index.md"), `---\n${stringify(fm)}---\n\n${body}\n`);
  for (const [rel, bytes] of Object.entries(files)) put(rel, bytes);
  if (claims) put("claims.yaml", stringify(claims));
  if (refs) put("references.yaml", stringify(refs));
  for (const [id, r] of Object.entries(runs)) {
    const outputs = (r.outputs ?? []).map((p) => ({ path: p, sha256: r.hashes?.[p] ?? hashFile(join(evidence, p)) }));
    put(`runs/${id}.yaml`, stringify({
      id, recorded: "after-the-fact", role: "other",
      observed: { outputs, recorded_at: "2026-12-02T10:00:00Z" },
      supplied: { command: "python eval.py", exit_code: r.exit_code ?? 0 }
    }));
  }
  return dir;
}

function run(dir, notices = []) {
  const findings = check(loadContribution(dir), { standard, notices });
  return { findings, notices };
}

const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });
const hasMessage = (findings, re) => findings.some((f) => re.test(f.message));

function withDir(opts, fn) {
  const dir = make(opts);
  try {
    return fn(dir);
  } finally {
    cleanup(dir);
  }
}

const SCORES = JSON.stringify({ accuracy: 0.789 });
const resultClaim = (over = {}) => ({
  id: "acc", kind: "result", text: "Accuracy",
  values: [{ value: 78.9, unit: "%", run: "treat-01", file: "results/treat-01/scores.json", pointer: "/accuracy", scale: 100 }],
  rounding: 1, ...over
});
const treatRun = { "treat-01": { outputs: ["results/treat-01/scores.json"] } };
const scoreFiles = { "results/treat-01/scores.json": SCORES };

test("the rule is C-S3 and is registered", () => {
  assert.deepEqual(CHECKS, ["C-S3"]);
  assert.ok(RULES.some((r) => r.CHECKS?.includes("C-S3") && r.check === check));
});

test("formatValue gives the accepted displayed forms", () => {
  assert.deepEqual(formatValue(78.9, 1, "%"), ["78.9%"]);
  assert.deepEqual(formatValue(240, 0, "ms"), ["240 ms", "240ms"]);
  assert.deepEqual(formatValue(12, 0), ["12"]);
  assert.deepEqual(formatValue(0.18, 2), ["0.18"]);
  assert.ok(formatValue(1200, 0, "records").includes("1,200 records"));
});

test("a Note with one observation claim and no runs passes", () => {
  withDir({
    body: "The parser drops tables wider than 12 columns. [claim:wide]",
    claims: [{ id: "wide", kind: "observation", text: "x", artifact: "wide.md", values: [{ value: 12, unit: "columns", locator: "L2" }] }],
    files: { "wide.md": "# Example\nThis table has 12 columns.\n" }
  }, (dir) => {
    assert.deepEqual(run(dir).findings, []);
  });
});

test("a result value backed by a run and its file passes (0.789 with scale 100 and rounding 1 is 78.9%)", () => {
  withDir({ body: "Accuracy rose to 78.9% on the held-out set. [claim:acc]", claims: [resultClaim()], files: scoreFiles, runs: treatRun }, (dir) => {
    assert.deepEqual(run(dir).findings, []);
  });
});

test("78.94 in a file with rounding 1 matches 78.9", () => {
  withDir({
    body: "Accuracy was 78.9% here. [claim:acc]",
    claims: [resultClaim({ values: [{ value: 78.9, unit: "%", run: "treat-01", file: "results/treat-01/s.json", pointer: "/a" }] })],
    files: { "results/treat-01/s.json": JSON.stringify({ a: 78.94 }) },
    runs: { "treat-01": { outputs: ["results/treat-01/s.json"] } }
  }, (dir) => {
    assert.deepEqual(run(dir).findings, []);
  });
});

test("prose 95% with registry and file 78.9 fails the display rule", () => {
  withDir({ body: "Accuracy rose to 95% on the held-out set. [claim:acc]", claims: [resultClaim()], files: scoreFiles, runs: treatRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /78\.9%/);
    assert.match(findings[0].message, /line \d+/);
    assert.match(findings[0].fix, /78\.9%/);
    assert.equal(findings[0].check, "C-S3");
  });
});

test("registry 95 with file 78.9 is a mismatch", () => {
  withDir({
    body: "Accuracy rose to 95% on the held-out set. [claim:acc]",
    claims: [resultClaim({ values: [{ value: 95, unit: "%", run: "treat-01", file: "results/treat-01/scores.json", pointer: "/accuracy", scale: 100 }], rounding: 0 })],
    files: scoreFiles, runs: treatRun
  }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /95/);
    assert.match(findings[0].message, /79|78\.9/);
  });
});

test("78% in prose backed by 78 ms fails", () => {
  withDir({
    body: "Accuracy was 78% on the held-out set. [claim:lat]",
    claims: [{ id: "lat", kind: "result", text: "x", values: [{ value: 78, unit: "ms", run: "r-1", file: "results/r-1/o.json", pointer: "/ms" }] }],
    files: { "results/r-1/o.json": JSON.stringify({ ms: 78 }) }, runs: { "r-1": { outputs: ["results/r-1/o.json"] } }
  }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /"78%".*registered unit is ms/);
  });
});

test("a unit may be attached or follow a space", () => {
  for (const text of ["Latency was 78ms here.", "Latency was 78 ms here."]) {
    withDir({
      body: `${text} [claim:lat]`,
      claims: [{ id: "lat", kind: "result", text: "x", values: [{ value: 78, unit: "ms", run: "r-1", file: "results/r-1/o.json", pointer: "/ms" }] }],
      files: { "results/r-1/o.json": JSON.stringify({ ms: 78 }) }, runs: { "r-1": { outputs: ["results/r-1/o.json"] } }
    }, (dir) => assert.deepEqual(run(dir).findings, []));
  }
});

test("a number inside a longer number does not count as displayed", () => {
  withDir({
    body: "Latency was 178 ms here. [claim:lat]",
    claims: [{ id: "lat", kind: "result", text: "x", values: [{ value: 78, unit: "ms", run: "r-1", file: "results/r-1/o.json", pointer: "/ms" }] }],
    files: { "results/r-1/o.json": JSON.stringify({ ms: 78 }) }, runs: { "r-1": { outputs: ["results/r-1/o.json"] } }
  }, (dir) => assert.equal(run(dir).findings.length, 1));
});

test("the id inside the marker is not read as a displayed number", () => {
  withDir({
    body: "Latency was good. [claim:run-12]",
    claims: [{ id: "run-12", kind: "result", text: "x", values: [{ value: 12, run: "r-1", file: "results/r-1/o.json", pointer: "/n" }] }],
    files: { "results/r-1/o.json": JSON.stringify({ n: 12 }) }, runs: { "r-1": { outputs: ["results/r-1/o.json"] } }
  }, (dir) => assert.equal(run(dir).findings.length, 1));
});

test("a caption line under a paragraph is one place, and one display finding at most", () => {
  withDir({
    body: "Accuracy is shown below.\nTable 1: accuracy 78.9% [claim:acc]\n\n| a | b |\n|---|---|\n| 1 | 2 |\n",
    claims: [resultClaim()], files: scoreFiles, runs: treatRun
  }, (dir) => assert.deepEqual(run(dir).findings, []));
  withDir({
    body: "Accuracy is shown below.\nTable 1: accuracy 12.5% [claim:acc]\n\n| a | b |\n|---|---|\n| 1 | 2 |\n",
    claims: [resultClaim()], files: scoreFiles, runs: treatRun
  }, (dir) => assert.equal(run(dir).findings.length, 1));
});

test("a registered value shown in the table that carries the marker passes", () => {
  withDir({
    body: "Table 1: scores [claim:acc]\n| config | acc |\n|---|---|\n| treat | 78.9% |\n",
    claims: [resultClaim()], files: scoreFiles, runs: treatRun
  }, (dir) => assert.deepEqual(run(dir).findings, []));
});

test("JSON string \"78\" is not a number", () => {
  withDir({
    body: "Accuracy was 78% here. [claim:acc]",
    claims: [resultClaim({ values: [{ value: 78, unit: "%", run: "treat-01", file: "results/treat-01/s.json", pointer: "/a" }], rounding: 0 })],
    files: { "results/treat-01/s.json": JSON.stringify({ a: "78" }) },
    runs: { "treat-01": { outputs: ["results/treat-01/s.json"] } }
  }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /not a number/);
  });
});

test("a pointer that resolves to nothing is a finding; YAML files work", () => {
  withDir({
    body: "Accuracy was 78% here. [claim:acc]",
    claims: [resultClaim({ values: [{ value: 78, unit: "%", run: "treat-01", file: "results/treat-01/s.yaml", pointer: "/scores/0/missing" }], rounding: 0 })],
    files: { "results/treat-01/s.yaml": "scores:\n  - a: 78\n" },
    runs: { "treat-01": { outputs: ["results/treat-01/s.yaml"] } }
  }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /resolves to nothing/);
  });
  withDir({
    body: "Accuracy was 78% here. [claim:acc]",
    claims: [resultClaim({ values: [{ value: 78, unit: "%", run: "treat-01", file: "results/treat-01/s.yaml", pointer: "/scores/0/a" }], rounding: 0 })],
    files: { "results/treat-01/s.yaml": "scores:\n  - a: 78\n" },
    runs: { "treat-01": { outputs: ["results/treat-01/s.yaml"] } }
  }, (dir) => assert.deepEqual(run(dir).findings, []));
});

test("a value in a .md artifact is reported as unsupported", () => {
  withDir({
    body: "Accuracy was 78% here. [claim:acc]",
    claims: [resultClaim({ values: [{ value: 78, unit: "%", run: "treat-01", file: "results/treat-01/notes.md", pointer: "/a" }], rounding: 0 })],
    files: { "results/treat-01/notes.md": "accuracy 78\n" },
    runs: { "treat-01": { outputs: ["results/treat-01/notes.md"] } }
  }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /notes\.md/);
    assert.match(findings[0].message, /\.json, \.yaml/);
    assert.match(findings[0].fix, /observation|JSON/);
  });
});

test("a missing file is a finding", () => {
  withDir({ body: "Accuracy was 78.9% here. [claim:acc]", claims: [resultClaim()], runs: { "treat-01": { outputs: ["results/treat-01/scores.json"], hashes: { "results/treat-01/scores.json": "0".repeat(64) } } } }, (dir) => {
    const { findings } = run(dir);
    assert.ok(hasMessage(findings, /does not exist/));
  });
});

test("a result value with no run record, a failing run, or an unknown exit code fails", () => {
  const claims = [resultClaim()];
  const body = "Accuracy was 78.9% here. [claim:acc]";
  withDir({ body, claims, files: scoreFiles }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /treat-01/);
    assert.match(findings[0].fix, /runs\/treat-01\.yaml/);
  });
  withDir({ body, claims, files: scoreFiles, runs: { "treat-01": { outputs: ["results/treat-01/scores.json"], exit_code: 1 } } }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /exit code 1/);
  });
  withDir({ body, claims, files: scoreFiles, runs: { "treat-01": { outputs: ["results/treat-01/scores.json"], exit_code: "unknown" } } }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /unknown exit code cannot back a result/);
  });
});

test("a result value with no run is a finding", () => {
  withDir({
    body: "Accuracy was 78.9% here. [claim:acc]",
    claims: [resultClaim({ values: [{ value: 78.9, unit: "%", file: "results/treat-01/scores.json", pointer: "/accuracy", scale: 100 }] })],
    files: scoreFiles
  }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /names no run/);
  });
});

test("outputs that do not list the file, or list another hash, fail", () => {
  const body = "Accuracy was 78.9% here. [claim:acc]";
  withDir({ body, claims: [resultClaim()], files: { ...scoreFiles, "results/treat-01/other.json": "{}" }, runs: { "treat-01": { outputs: ["results/treat-01/other.json"] } } }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /does not list/);
  });
  withDir({ body, claims: [resultClaim()], files: scoreFiles, runs: { "treat-01": { outputs: ["results/treat-01/scores.json"], hashes: { "results/treat-01/scores.json": "0".repeat(64) } } } }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /SHA-256/);
    assert.match(findings[0].fix, /rerun|record/i);
  });
});

test("an output written with CRLF matches its LF hash", () => {
  const lf = "{\n  \"accuracy\": 0.789\n}\n";
  withDir({
    body: "Accuracy was 78.9% here. [claim:acc]", claims: [resultClaim()],
    files: { "results/treat-01/scores.json": lf.replace(/\n/g, "\r\n") },
    runs: { "treat-01": { outputs: ["results/treat-01/scores.json"], hashes: { "results/treat-01/scores.json": hashFileOf(lf) } } }
  }, (dir) => assert.deepEqual(run(dir).findings, []));
});

function hashFileOf(text) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-claims-h-"));
  try {
    writeFileSync(join(dir, "x.json"), text);
    return hashFile(join(dir, "x.json"));
  } finally {
    cleanup(dir);
  }
}

test("a run record output path with .. is reported and never read", () => {
  withDir({ body: "Accuracy was 78.9% here. [claim:acc]", claims: [resultClaim()], files: scoreFiles }, (dir) => {
    mkdirSync(join(dir, "evidence", "runs"), { recursive: true });
    writeFileSync(join(dir, "evidence", "runs", "treat-01.yaml"), stringify({
      id: "treat-01", recorded: "after-the-fact", role: "other",
      observed: { outputs: [{ path: "results/treat-01/../treat-01/scores.json", sha256: hashFile(join(dir, "evidence/results/treat-01/scores.json")) }], recorded_at: "2026-12-02T10:00:00Z" },
      supplied: { command: "x", exit_code: 0 }
    }));
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /not allowed \(parent-segment\)/);
  });
});

test("a file named with .. is rejected through runValidation, once", () => {
  withDir({
    body: "Accuracy was 78.9% here. [claim:acc]",
    claims: [resultClaim({ values: [{ value: 78.9, unit: "%", run: "treat-01", file: "../outside.json", pointer: "/a" }] })],
    files: scoreFiles, runs: treatRun
  }, (dir) => {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S3");
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /\.\.\/outside\.json/);
  });
});

test("an unresolved marker gives one C-S3 finding with a fix, through runValidation", () => {
  withDir({ body: "Accuracy was 78.9% here. [claim:ghost] And again [claim:ghost].", claims: [] }, (dir) => {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S3");
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, "claims");
    assert.match(findings[0].message, /ghost/);
    assert.equal(findings[0].line, 6);
    assert.match(findings[0].message, /on line 6/);
    assert.ok(findings[0].fix.length > 0);
    assert.match(findings[0].file, /index\.md$/);
  });
});

test("duplicate claim ids and values: [] are rejected through runValidation", () => {
  const one = { id: "a", kind: "observation", text: "x", artifact: "a.md" };
  withDir({ body: "Text. [claim:a]", claims: [one, one], files: { "a.md": "x\n" } }, (dir) => {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S3");
    assert.ok(hasMessage(findings, /duplicate claim id "a"/));
  });
  withDir({ body: "Text. [claim:a]", claims: [{ id: "a", kind: "result", text: "x", values: [] }] }, (dir) => {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S3");
    assert.ok(findings.length >= 1);
    assert.match(findings[0].message, /values.*(fewer than 1 items|must NOT have fewer)/s);
  });
});

test("an entry that no marker uses is a finding", () => {
  withDir({ body: "Nothing to claim here.", claims: [{ id: "idle", kind: "observation", text: "x", artifact: "a.md" }], files: { "a.md": "x\n" } }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /idle/);
    assert.match(findings[0].fix, /marker|remove/);
  });
});

test("observation artifacts: missing, empty, blank text and a bad image header fail; a real image passes", () => {
  const body = "The parser drops wide tables. [claim:o]";
  const claim = (artifact) => [{ id: "o", kind: "observation", text: "x", artifact }];
  withDir({ body, claims: claim("nope.md") }, (dir) => assert.ok(hasMessage(run(dir).findings, /artifact "nope\.md" does not exist/)));
  withDir({ body, claims: claim("e.md"), files: { "e.md": "" } }, (dir) => assert.ok(hasMessage(run(dir).findings, /empty/)));
  withDir({ body, claims: claim("e.md"), files: { "e.md": "  \n\n\t\n" } }, (dir) => assert.ok(hasMessage(run(dir).findings, /empty/)));
  withDir({ body, claims: claim("e.png"), files: { "e.png": Buffer.from("not a png") } }, (dir) => assert.ok(hasMessage(run(dir).findings, /image/)));
  withDir({ body, claims: claim("e.png"), files: { "e.png": PNG } }, (dir) => assert.deepEqual(run(dir).findings, []));
  withDir({ body, claims: claim("e.md"), files: { "e.md": "text\n" } }, (dir) => assert.deepEqual(run(dir).findings, []));
});

test("an observation value of 12 columns passes when 12 appears in its .md artifact, with a presence notice, and fails when it does not", () => {
  const claims = [{ id: "o", kind: "observation", text: "x", artifact: "w.md", values: [{ value: 12, unit: "columns" }] }];
  const body = "Tables wider than 12 columns are dropped. [claim:o]";
  withDir({ body, claims, files: { "w.md": "a table with 12 columns\n" } }, (dir) => {
    const { findings, notices } = run(dir);
    assert.deepEqual(findings, []);
    assert.deepEqual(notices, ["o: 12 columns found in w.md; this is a presence check, not verification"]);
  });
  withDir({ body, claims, files: { "w.md": "a table with 11 columns\n" } }, (dir) => {
    const { findings, notices } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /12 columns/);
    assert.deepEqual(notices, []);
  });
});

test("an observation value with locator L4 fails when 12 is only on line 7", () => {
  const claims = [{ id: "o", kind: "observation", text: "x", artifact: "w.md", values: [{ value: 12, unit: "columns", locator: "L4" }] }];
  const body = "Tables wider than 12 columns are dropped. [claim:o]";
  const lines = (at) => Array.from({ length: 8 }, (_, i) => (i + 1 === at ? "12 columns" : `line ${i + 1}`)).join("\n") + "\n";
  withDir({ body, claims, files: { "w.md": lines(7) } }, (dir) => {
    const { findings, notices } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /line 4/);
    assert.deepEqual(notices, []);
  });
  withDir({ body, claims, files: { "w.md": lines(4) } }, (dir) => assert.deepEqual(run(dir).findings, []));
  withDir({ body, claims: [{ ...claims[0], values: [{ value: 12, unit: "columns", locator: "L40" }] }], files: { "w.md": lines(4) } }, (dir) => {
    assert.match(run(dir).findings[0].message, /only \d+ lines/);
  });
});

test("an observation value with a file and pointer is checked like a result value but names no run", () => {
  const claims = [{ id: "o", kind: "observation", text: "x", artifact: "w.md", values: [{ value: 12, unit: "columns", file: "w.json", pointer: "/cols" }] }];
  const body = "Tables wider than 12 columns are dropped. [claim:o]";
  withDir({ body, claims, files: { "w.md": "x\n", "w.json": JSON.stringify({ cols: 12 }) } }, (dir) => assert.deepEqual(run(dir).findings, []));
  withDir({ body, claims, files: { "w.md": "x\n", "w.json": JSON.stringify({ cols: 13 }) } }, (dir) => assert.equal(run(dir).findings.length, 1));
});

test("a citation value 0.18 needs no file and passes when displayed beside its marker", () => {
  const claims = [{ id: "c", kind: "citation", text: "x", refs: ["lewis2020"], locator: "Table 2", values: [{ value: 0.18 }] }];
  const refs = [{ key: "lewis2020", title: "T", identifier: { kind: "doi", value: "10.1/x" }, checked: { status: "unchecked" } }];
  withDir({ body: "The source reports a gain of 0.18 on the benchmark. [claim:c]", claims, refs }, (dir) => assert.deepEqual(run(dir).findings, []));
  withDir({ body: "The source reports a gain on the benchmark. [claim:c]", claims, refs }, (dir) => assert.equal(run(dir).findings.length, 1));
});

test("a citation with no locator or excerpt passes with a notice; a missing key fails", () => {
  const refs = [{ key: "lewis2020", title: "T", identifier: { kind: "doi", value: "10.1/x" }, checked: { status: "unchecked" } }];
  withDir({ body: "Retrieval helps. [claim:c]", claims: [{ id: "c", kind: "citation", text: "x", refs: ["lewis2020"] }], refs }, (dir) => {
    const { findings, notices } = run(dir);
    assert.deepEqual(findings, []);
    assert.deepEqual(notices, ["c: no locator or excerpt; reviewers may report insufficient evidence"]);
  });
  withDir({ body: "Retrieval helps. [claim:c]", claims: [{ id: "c", kind: "citation", text: "x", refs: ["lewis2020"], excerpt: "short quote" }], refs }, (dir) => {
    assert.deepEqual(run(dir), { findings: [], notices: [] });
  });
  withDir({ body: "Retrieval helps. [claim:c]", claims: [{ id: "c", kind: "citation", text: "x", refs: ["lewis2020", "ghost2021"], locator: "p. 3" }], refs }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /ghost2021/);
    assert.match(findings[0].fix, /references\.yaml/);
  });
});

test("the survey exception: a Note result value with file survey/search-log.yaml and no run fails", () => {
  const claims = [{ id: "s", kind: "result", text: "x", values: [{ value: 41, file: "survey/search-log.yaml", pointer: "/hits" }] }];
  const body = "The search returned 41 hits. [claim:s]";
  const files = { "survey/search-log.yaml": "hits: 41\n" };
  withDir({ body, claims, files }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /names no run/);
  });
  withDir({ fm: { id: "demo", type: "paper", paper_kind: "survey" }, body, claims, files }, (dir) => assert.deepEqual(run(dir).findings, []));
  withDir({ fm: { id: "demo", type: "paper", paper_kind: "empirical" }, body, claims, files }, (dir) => assert.equal(run(dir).findings.length, 1));
  withDir({
    fm: { id: "demo", type: "paper", paper_kind: "survey" }, body,
    claims: [{ id: "s", kind: "result", text: "x", values: [{ value: 41, file: "survey/other.yaml", pointer: "/hits" }] }],
    files: { "survey/other.yaml": "hits: 41\n" }
  }, (dir) => assert.equal(run(dir).findings.length, 1));
});

// ---- CSV pointers (spec 5.3 rule 3) and table claims (rule 7, N33) ---------------------------------

const ACC_CSV = "config,accuracy\nbaseline,0.712\ntreatment,0.789\n";
const csvClaim = (pointer, value = 71.2, file = "results/r-1/acc.csv") => ({
  id: "acc", kind: "result", text: "x", values: [{ value, unit: "%", run: "r-1", file, pointer, scale: 100 }], rounding: 1
});
const csvRun = { "r-1": { outputs: ["results/r-1/acc.csv"] } };

test("CSV row:1,col:accuracy reads the first data row, not the header", () => {
  withDir({ body: "The baseline scored 71.2% here. [claim:acc]", claims: [csvClaim("row:1,col:accuracy")], files: { "results/r-1/acc.csv": ACC_CSV }, runs: csvRun }, (dir) => {
    assert.deepEqual(run(dir).findings, []);
  });
  withDir({ body: "The treatment scored 78.9% here. [claim:acc]", claims: [csvClaim("row:1,col:accuracy", 78.9)], files: { "results/r-1/acc.csv": ACC_CSV }, runs: csvRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /holds 0\.712 at row:1,col:accuracy; times scale 100 and rounded to 1 decimal place that is 71\.2, not 78\.9/);
    assert.match(findings[0].fix, /set value to 71\.2/);
  });
});

test("a CSV value is a plain decimal cell: quoted fields parse, and text is not a number", () => {
  const csv = 'config,note,accuracy\nbaseline,"slow, but ""steady""\nrun",0.712\ntreatment,fast,7.89e-1\nbroken,x,n/a\n';
  const files = { "results/r-1/acc.csv": csv };
  withDir({ body: "The treatment scored 78.9% here. [claim:acc]", claims: [csvClaim("row:2,col:accuracy", 78.9)], files, runs: csvRun }, (dir) => {
    assert.deepEqual(run(dir).findings, []);
  });
  withDir({ body: "It scored 78.9% here. [claim:acc]", claims: [csvClaim("row:3,col:accuracy", 78.9)], files, runs: csvRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /holds "n\/a", which is not a number/);
  });
});

test("a CSV pointer to row 0, a row past the end or an unknown column is a finding", () => {
  const files = { "results/r-1/acc.csv": ACC_CSV };
  const body = "The baseline scored 71.2% here. [claim:acc]";
  for (const [pointer, re] of [
    ["row:0,col:accuracy", /names data row 0, but "results\/r-1\/acc\.csv" has 2 data rows \(row:1 is the first row under the header\)/],
    ["row:3,col:accuracy", /names data row 3, but "results\/r-1\/acc\.csv" has 2 data rows/],
    ["row:1,col:f1", /has no column "f1"; its columns are config, accuracy/]
  ]) {
    withDir({ body, claims: [csvClaim(pointer)], files, runs: csvRun }, (dir) => {
      const { findings } = run(dir);
      assert.equal(findings.length, 1, pointer);
      assert.match(findings[0].message, re);
      assert.ok(findings[0].fix.length > 0);
    });
  }
});

test("a JSON Pointer into a CSV, or a CSV pointer into JSON, is a finding", () => {
  withDir({ body: "The baseline scored 71.2% here. [claim:acc]", claims: [csvClaim("/accuracy")], files: { "results/r-1/acc.csv": ACC_CSV }, runs: csvRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /"\/accuracy" is a JSON Pointer, but "results\/r-1\/acc\.csv" is a CSV file/);
    assert.match(findings[0].fix, /row:<n>,col:<name>/);
  });
  withDir({ body: "Accuracy rose to 78.9% here. [claim:acc]", claims: [resultClaim({ values: [{ ...resultClaim().values[0], pointer: "row:1,col:accuracy" }] })], files: scoreFiles, runs: treatRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /"row:1,col:accuracy" is for CSV files/);
  });
});

test("a CSV with two columns named x behind a value is a finding that says so", () => {
  withDir({ body: "The baseline scored 71.2% here. [claim:acc]", claims: [csvClaim("row:1,col:x")], files: { "results/r-1/acc.csv": "x,x\n0.712,1\n" }, runs: csvRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /cannot be read as CSV \(the column name "x" appears twice in the header\)/);
  });
});

const COST_CSV = "config,cost_usd,latency_s\nbaseline,0.42,1.5\ntreatment,0.31,1.25\n";
const costTable = (rows, header = "| Config | cost_usd | latency_s |") =>
  `${header}\n| --- | --- | --- |\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n\nTable 1: Cost per document [claim:cost]`;
const costClaim = (table = {}) => ({
  id: "cost", kind: "result", text: "Cost per document",
  table: { run: "cost-01", file: "results/cost-01/cost.csv", key: "config", columns: ["cost_usd", "latency_s"], ...table }, rounding: 2
});
const costFiles = { "results/cost-01/cost.csv": COST_CSV };
const costRun = { "cost-01": { outputs: ["results/cost-01/cost.csv"] } };
const HONEST = [["baseline", "0.42", "1.50"], ["treatment", "0.31", "1.25"]];

test("a keyed table claim passes when every cell matches its row and column", () => {
  withDir({ body: costTable(HONEST), claims: [costClaim()], files: costFiles, runs: costRun }, (dir) => {
    assert.deepEqual(run(dir), { findings: [], notices: [] });
  });
  // A bolded cell or key is the same number or name.
  withDir({ body: costTable([["**baseline**", "**0.42**", "1.50"], HONEST[1]]), claims: [costClaim()], files: costFiles, runs: costRun }, (dir) => {
    assert.deepEqual(run(dir).findings, []);
  });
  // Rows in another order than the CSV's, and a CSV written with CRLF, still match by key.
  withDir({ body: costTable([HONEST[1], HONEST[0]]), claims: [costClaim()], files: { "results/cost-01/cost.csv": COST_CSV.replace(/\n/g, "\r\n") }, runs: costRun }, (dir) => {
    assert.deepEqual(run(dir).findings, []);
  });
});

test("a keyed table with baseline and treatment rows swapped fails", () => {
  withDir({ body: costTable([["baseline", "0.31", "1.25"], ["treatment", "0.42", "1.50"]]), claims: [costClaim()], files: costFiles, runs: costRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 2, JSON.stringify(findings));
    const [first] = findings;
    assert.equal(first.check, "C-S3");
    assert.match(first.file, /index\.md$/);
    assert.equal(first.line, 8);
    assert.match(first.message, /row "baseline" of the table on line 8 does not match "results\/cost-01\/cost\.csv": cost_usd is 0\.31, but the CSV holds 0\.42; latency_s is 1\.25, but the CSV holds 1\.5/);
    assert.match(first.fix, /these are the CSV's values for "treatment"; check that each row's first cell names the right config/);
    assert.match(first.fix, /cost_usd 0\.42, latency_s 1\.50/);
  });
});

test("a keyed table: a key missing from the CSV, a cell that is not a plain number and a missing column are findings", () => {
  withDir({ body: costTable([...HONEST, ["cached", "0.12", "0.80"]]), claims: [costClaim()], files: costFiles, runs: costRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /row "cached" of the table on line 10 has no row in "results\/cost-01\/cost\.csv" whose config is "cached"/);
    assert.match(findings[0].fix, /baseline, treatment/);
  });
  withDir({ body: costTable([["baseline", "$0.42", "1.50"], HONEST[1]]), claims: [costClaim()], files: costFiles, runs: costRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /cost_usd is "\$0\.42", which is not a plain number/);
  });
  withDir({ body: costTable(HONEST.map((r) => r.slice(0, 2)), "| Config | cost_usd |").replace("| --- | --- | --- |", "| --- | --- |"), claims: [costClaim()], files: costFiles, runs: costRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /the table on line 6 has no column headed "latency_s"/);
  });
});

test("a keyed table claim: the CSV must have the key and columns, one row per key, and the claim must list its columns", () => {
  const cases = [
    [costClaim({ key: "name" }), COST_CSV, /"results\/cost-01\/cost\.csv" has no column "name"; its columns are config, cost_usd, latency_s/],
    [costClaim({ columns: ["cost_usd", "tokens"] }), COST_CSV, /has no column "tokens"/],
    [costClaim(), `${COST_CSV}baseline,0.5,2\n`, /the key column config holds "baseline" in more than one row \(data rows 1 and 3\)/],
    [costClaim({ columns: undefined }), COST_CSV, /names the key column config but no columns/]
  ];
  for (const [claim, csv, re] of cases) {
    withDir({ body: costTable(HONEST), claims: [claim], files: { "results/cost-01/cost.csv": csv }, runs: costRun }, (dir) => {
      const { findings } = run(dir);
      assert.equal(findings.length, 1, `${re}: ${JSON.stringify(findings)}`);
      assert.match(findings[0].message, re);
      assert.match(findings[0].file, /claims\.yaml$/);
    });
  }
});

test("an unkeyed table claim passes on values present anywhere, with a notice", () => {
  const claim = costClaim({ key: undefined, columns: undefined });
  withDir({ body: costTable([HONEST[1], HONEST[0]]), claims: [claim], files: costFiles, runs: costRun }, (dir) => {
    const { findings, notices } = run(dir);
    assert.deepEqual(findings, []);
    assert.deepEqual(notices, ["cost: table cells matched by value only; row and column correspondence is a reviewer matter"]);
  });
  // Values present anywhere: a swap passes this mode, which is why it is a notice and a reviewer matter.
  withDir({ body: costTable([["baseline", "0.31", "1.25"], ["treatment", "0.42", "1.50"]]), claims: [claim], files: costFiles, runs: costRun }, (dir) => {
    assert.deepEqual(run(dir).findings, []);
  });
  withDir({ body: costTable([HONEST[0], ["treatment", "0.33", "1.25"]]), claims: [claim], files: costFiles, runs: costRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /0\.33 in the table row on line 9 is not in "results\/cost-01\/cost\.csv" at 2 decimal places/);
  });
  // With columns but no key, a value is still looked for in the whole CSV (rule 7): the honest table passes, and a
  // cell from a column the claim does not list (latency_s) is found where the CSV holds it.
  const listedOnly = costClaim({ key: undefined, columns: ["cost_usd"] });
  withDir({ body: costTable(HONEST), claims: [listedOnly], files: costFiles, runs: costRun }, (dir) => {
    assert.deepEqual(run(dir).findings, []);
  });
  withDir({ body: costTable([HONEST[0], ["treatment", "0.31", "1.77"]]), claims: [listedOnly], files: costFiles, runs: costRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /1\.77 in the table row on line 9 is not in/);
  });
});

test("an unkeyed table skips a column numbers.yaml exempts (Year), and still checks the others", () => {
  const claim = costClaim({ key: undefined, columns: undefined });
  const withYear = (cell) => `| Config | Year | cost_usd |\n| --- | --- | --- |\n| baseline | 2025 | ${cell} |\n\nTable 1: Cost per document [claim:cost]`;
  withDir({ body: withYear("0.42"), claims: [claim], files: costFiles, runs: costRun }, (dir) => {
    assert.deepEqual(run(dir).findings, [], "2025 is not in the CSV, but Year is an exempt column");
  });
  withDir({ body: withYear("0.99"), claims: [claim], files: costFiles, runs: costRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /0\.99 in the table row on line 8 is not in/);
  });
});

test("a key also listed in columns is the first column, not a missing one", () => {
  withDir({ body: costTable(HONEST), claims: [costClaim({ columns: ["config", "cost_usd", "latency_s"] })], files: costFiles, runs: costRun }, (dir) => {
    assert.deepEqual(run(dir).findings, []);
  });
});

test("through runValidation, a table claim's marker inside a cell gives one C-S3 finding and no C-S4 finding", () => {
  const body = "| Config | cost_usd | latency_s |\n| --- | --- | --- |\n| baseline | 0.42 [claim:cost] | 1.50 |\n| treatment | 0.31 | 1.25 |";
  withDir({ body, claims: [costClaim()], files: costFiles, runs: costRun }, (dir) => {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR });
    const cs3 = findings.filter((f) => f.check === "C-S3");
    assert.equal(cs3.length, 1, JSON.stringify(cs3));
    assert.equal(cs3[0].line, 6);
    assert.match(cs3[0].message, /claim "cost" is a table claim, but its marker \[claim:cost\] is inside the table on line 6, not in its caption/);
    assert.match(cs3[0].fix, /move \[claim:cost\] out of the cell into the table's caption/);
    assert.deepEqual(findings.filter((f) => f.check === "C-S4"), []);
  });
});

test("a table claim's CSV must come from a successful run that lists it, and its marker must be in a table caption", () => {
  withDir({ body: costTable(HONEST), claims: [costClaim({ run: undefined })], files: costFiles }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /claim "cost": the table names no run; a result table must name the run that wrote its file/);
  });
  withDir({ body: costTable(HONEST), claims: [costClaim()], files: costFiles, runs: { "cost-01": { outputs: ["results/cost-01/cost.csv"], exit_code: 2 } } }, (dir) => {
    assert.match(run(dir).findings[0].message, /exit code 2/);
  });
  withDir({ body: costTable(HONEST), claims: [costClaim({ file: "results/cost-01/cost.json" })], files: { "results/cost-01/cost.json": "{}" }, runs: { "cost-01": { outputs: ["results/cost-01/cost.json"] } } }, (dir) => {
    assert.match(run(dir).findings[0].message, /names "results\/cost-01\/cost\.json", but a table claim reads a CSV file/);
  });
  withDir({ body: "Cost per document is in the results. [claim:cost]", claims: [costClaim()], files: costFiles, runs: costRun }, (dir) => {
    const { findings } = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /claim "cost" is a table claim, but no table carries \[claim:cost\] in its caption/);
  });
});

test("the survey exception covers a table: a survey Paper's included.csv names no run", () => {
  const body = "| id | year |\n| --- | --- |\n| s1 | 2021 |\n| s2 | 2023 |\n\nTable 1: Included sources [claim:inc]";
  const claims = [{ id: "inc", kind: "result", text: "x", table: { file: "survey/included.csv", key: "id", columns: ["year"] } }];
  const files = { "survey/included.csv": "id,title,year\ns1,A,2021\ns2,B,2023\n" };
  withDir({ fm: { id: "demo", type: "paper", paper_kind: "survey" }, body, claims, files }, (dir) => assert.deepEqual(run(dir).findings, []));
  withDir({ body, claims, files }, (dir) => assert.match(run(dir).findings[0].message, /names no run/));
});

test("through runValidation, a mismatched keyed cell gives one C-S3 finding with a fix, and no C-S4 finding", () => {
  withDir({ body: costTable([["baseline", "0.47", "1.50"], HONEST[1]]), claims: [costClaim()], files: costFiles, runs: costRun }, (dir) => {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR });
    const cs3 = findings.filter((f) => f.check === "C-S3");
    assert.equal(cs3.length, 1, JSON.stringify(cs3));
    assert.equal(cs3[0].rule, "claims");
    assert.equal(cs3[0].line, 8);
    assert.match(cs3[0].message, /cost_usd is 0\.47, but the CSV holds 0\.42/);
    assert.match(cs3[0].fix, /write the CSV's values in that row \(cost_usd 0\.42, latency_s 1\.50\)/);
    assert.deepEqual(findings.filter((f) => f.check === "C-S4"), []);
  });
});

test("an honest registry with several claims passes end to end", () => {
  withDir({
    body: "Accuracy rose to 78.9% [claim:acc] while latency stayed at 240 ms. [claim:lat]",
    claims: [
      resultClaim(),
      { id: "lat", kind: "result", text: "x", values: [{ value: 240, unit: "ms", run: "treat-01", file: "results/treat-01/scores.json", pointer: "/ms" }] }
    ],
    files: { "results/treat-01/scores.json": JSON.stringify({ accuracy: 0.789, ms: 240 }) }, runs: treatRun
  }, (dir) => assert.deepEqual(run(dir).findings, []));
});

// ---- unit aliases, hints and forms (fix round 1) ---------------------------------------------------

function shownAs(text, value, unit, rounding = 2, extra = {}) {
  return withDir({
    body: `${text} [claim:v]`,
    claims: [{ id: "v", kind: "citation", text: "x", refs: ["k"], locator: "p. 1", values: [{ value, ...(unit ? { unit } : {}) }], rounding, ...extra }],
    refs: [{ key: "k", title: "T", identifier: { kind: "doi", value: "10.1/x" }, checked: { status: "unchecked" } }]
  }, (dir) => run(dir).findings);
}

test("the standard's unit forms are accepted: $0.42, US$0.42, 0.42 dollars, 78.9 percent, 78.9 %, 3 seconds, 250 milliseconds", () => {
  for (const text of ["Cost was $0.42 per case.", "Cost was US$0.42 per case.", "Cost was 0.42 dollars per case.", "Cost was 0.42 USD per case."]) {
    assert.deepEqual(shownAs(text, 0.42, "USD"), [], text);
  }
  for (const text of ["Accuracy was 78.9 percent.", "Accuracy was 78.9 %.", "Accuracy was 78.9%."]) {
    assert.deepEqual(shownAs(text, 78.9, "%", 1), [], text);
  }
  assert.deepEqual(shownAs("It took 3 seconds.", 3, "s", 0), []);
  assert.deepEqual(shownAs("It took 3 sec.", 3, "s", 0), []);
  assert.deepEqual(shownAs("It took 250 milliseconds.", 250, "ms", 0), []);
});

test("a unit with no entry keeps the literal forms", () => {
  assert.deepEqual(shownAs("It used 3 GB of memory.", 3, "GB", 0), []);
  assert.equal(shownAs("It used 3 gigabytes of memory.", 3, "GB", 0).length, 1);
});

test("42 cents does not match 0.42 USD, and the fix says to register the value in cents", () => {
  const findings = shownAs("Cost was 42 cents per case.", 0.42, "USD");
  assert.equal(findings.length, 1);
  assert.match(findings[0].fix, /cents/);
});

test("formatValue takes the unit forms from the standard as data", () => {
  const forms = standard.numbers.unit_forms;
  assert.ok(formatValue(0.42, 2, "USD", forms).includes("$0.42"));
  assert.ok(formatValue(78.9, 1, "%", forms).includes("78.9 percent"));
  assert.deepEqual(formatValue(0.42, 2, "USD", { USD: ["{n} bucks"] }), ["0.42 USD", "0.42USD", "0.42 bucks"]);
  assert.deepEqual(formatValue(240, 0, "ms"), ["240 ms", "240ms"]);
});

test("a negative value with a prefix form is accepted with the sign before the prefix: -$0.42", () => {
  const forms = formatValue(-0.42, 2, "USD", standard.numbers.unit_forms);
  assert.ok(forms.includes("-$0.42"), forms.join(" | "));
  assert.ok(forms.includes("-US$0.42"), forms.join(" | "));
  assert.ok(forms.includes("-0.42 dollars"), forms.join(" | "));
  assert.deepEqual(shownAs("The saving was -$0.42 per case.", -0.42, "USD"), []);
});

test("the right number with the wrong unit is named as such", () => {
  const findings = shownAs("Accuracy was 78% here.", 78, "ms", 0);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /78.*"78%".*registered unit is ms/);
});

test("the right number with no unit written says the unit is missing", () => {
  const findings = shownAs("Latency was 78 here.", 78, "ms", 0);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /78.*without its unit|no unit/);
});

test("when a value is missing the fix lists the accepted written forms", () => {
  const findings = shownAs("Cost was high.", 0.42, "USD");
  assert.equal(findings.length, 1);
  for (const form of ["$0.42", "0.42 USD", "0.42 dollars"]) assert.ok(findings[0].fix.includes(form), form);
});

test("a Unicode minus sign is accepted as a minus", () => {
  assert.deepEqual(shownAs("The change was −3.2% overall.", -3.2, "%", 1), []);
  assert.deepEqual(shownAs("The change was -3.2% overall.", -3.2, "%", 1), []);
  assert.equal(shownAs("The change was 3.2% overall.", -3.2, "%", 1).length, 1);
});
