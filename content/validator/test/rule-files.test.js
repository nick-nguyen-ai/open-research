import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, CHECKS } from "../src/rules/files.js";
import { runValidation } from "../src/runner.js";
import { STANDARD_DIR } from "./standard-dir.js";

const validRoot = fileURLToPath(new URL("./fixtures/valid-root/", import.meta.url));
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);

function folder(files) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-rule-files-"));
  writeFileSync(join(dir, "index.md"), "---\nid: x\n---\nbody\n");
  for (const [name, bytes] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), bytes);
  }
  return dir;
}

const run = (dir) => check({ contributions: [{ dir }] });
const names = (findings) => findings.map((f) => f.file.slice(f.file.replace(/\\/g, "/").lastIndexOf("/") + 1)).sort();

test("the rule is C-S8", () => {
  assert.deepEqual(CHECKS, ["C-S8"]);
});

test("disallowed names, oversize files, bad UTF-8 and bad image headers are flagged", () => {
  const big = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
  const dir = folder({
    "notes.ipynb": "{}", "paper.pdf": "%PDF", "data.zip": "PK", "diagram.svg": "<svg/>",
    "big.png": big,
    "bad.md": Buffer.from([0x68, 0x69, 0xff, 0xfe, 0x0a]),
    "empty.png": Buffer.alloc(0),
    "fake.png": JPEG,
    "ok.png": PNG, "ok.jpg": JPEG,
    Dockerfile: "FROM x\n", "uv.lock": "x", "poetry.lock": "x", "evidence/results/r1/out.csv": "a,b\n", "notes.md": "hello"
  });
  try {
    const findings = run(dir);
    assert.deepEqual(names(findings), ["bad.md", "big.png", "data.zip", "diagram.svg", "empty.png", "fake.png", "notes.ipynb", "paper.pdf"]);
    for (const f of findings) {
      assert.equal(f.rule, "files");
      assert.equal(f.check, "C-S8");
      assert.ok(f.fix.length > 0);
    }
    assert.match(findings.find((f) => f.file.endsWith("diagram.svg")).fix, /SVG/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a symbolic link is flagged and not followed", () => {
  const dir = folder({ "real.md": "x" });
  try {
    try {
      symlinkSync(join(dir, "real.md"), join(dir, "link.md"));
    } catch (err) {
      if (err.code !== "EPERM" && err.code !== "EACCES") throw err;
      console.log(`# skipped: cannot create a symbolic link here (${err.code})`);
      return;
    }
    const findings = run(dir);
    assert.deepEqual(names(findings), ["link.md"]);
    assert.match(findings[0].message, /symbolic link/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a directory named a4e.yaml is inspected", () => {
  const dir = folder({ "a4e.yaml/x.pdf": "%PDF" });
  try {
    assert.deepEqual(names(run(dir)), ["x.pdf"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an oversize text file gets only the size finding", () => {
  const dir = folder({ "big.csv": Buffer.alloc(6 * 1024 * 1024, 0xff) });
  try {
    const findings = run(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /5 MB/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a4e.yaml is not part of the submission and is not judged", () => {
  const dir = folder({ "a4e.yaml": Buffer.from([0xff, 0xfe]) });
  try {
    assert.deepEqual(run(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("through runValidation a fixture with diagram.svg gives one C-S8 finding with a fix", () => {
  const root = mkdtempSync(join(tmpdir(), "a4e-rule-files-root-"));
  try {
    cpSync(validRoot, root, { recursive: true });
    writeFileSync(join(root, "contributions/prompt-cache-evals/diagram.svg"), "<svg/>");
    const findings = runValidation(root, { standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S8");
    assert.equal(findings.length, 1);
    assert.ok(findings[0].fix.length > 0);
    assert.ok(findings[0].file.endsWith("diagram.svg"));
    assert.deepEqual(runValidation(root, { standardDir: STANDARD_DIR }).filter((f) => f.check !== "C-S8"), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the rule runs in single-folder mode whatever the scope", () => {
  const dir = folder({ "diagram.svg": "<svg/>" });
  try {
    const findings = runValidation(null, { contributionDir: dir, scope: { ids: [] }, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S8");
    assert.equal(findings.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
