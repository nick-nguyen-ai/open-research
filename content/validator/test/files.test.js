import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  TEXT_EXTENSIONS, TEXT_FILENAMES, BINARY_EXTENSIONS, DATA_EXTENSIONS,
  isText, imageHeaderOk, imageHeaderMatches, resolveInside, listFiles, inventories
} from "../src/files.js";

function tmp() {
  return mkdtempSync(join(tmpdir(), "a4e-files-"));
}

// Creating a symbolic link can need a privilege on Windows (EPERM); skip with a printed reason.
function trySymlink(target, path, type) {
  try {
    symlinkSync(target, path, type);
    return true;
  } catch (err) {
    if (err.code === "EPERM" || err.code === "EACCES") {
      console.log(`# skipped: cannot create a symbolic link here (${err.code})`);
      return false;
    }
    throw err;
  }
}

test("the allow-list is exactly the one in spec 5.2 and svg is in none of it", () => {
  assert.deepEqual(TEXT_EXTENSIONS, [
    ".md", ".txt", ".yaml", ".yml", ".json", ".jsonl", ".csv", ".tsv", ".py", ".js", ".mjs", ".ts",
    ".sh", ".sql", ".r", ".toml", ".ini", ".cfg", ".patch", ".lock"
  ]);
  assert.deepEqual(TEXT_FILENAMES, ["Dockerfile", "Makefile", "Containerfile", "Pipfile", "go.sum", "go.mod"]);
  assert.deepEqual(BINARY_EXTENSIONS, [".png", ".jpg", ".jpeg", ".gif", ".webp"]);
  assert.deepEqual(DATA_EXTENSIONS, [".csv", ".tsv", ".jsonl"]);
  for (const list of [TEXT_EXTENSIONS, BINARY_EXTENSIONS, DATA_EXTENSIONS]) assert.ok(!list.includes(".svg"));
});

test("isText matches by extension or exact file name", () => {
  for (const p of ["a.md", "evidence/code/run.py", "Dockerfile", "x/go.sum", "uv.lock", "poetry.lock", "a.tsv"]) assert.ok(isText(p), p);
  for (const p of ["a.svg", "a.png", "a.ipynb", "dockerfile", "Dockerfile.dev", "README", "a.pdf"]) assert.ok(!isText(p), p);
});

test("imageHeaderOk checks the signature of the extension", () => {
  const dir = tmp();
  try {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]);
    const gif = Buffer.from("GIF89a....");
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([1, 2, 3, 4]), Buffer.from("WEBPVP8 ")]);
    const riffWav = Buffer.concat([Buffer.from("RIFF"), Buffer.from([1, 2, 3, 4]), Buffer.from("WAVEfmt ")]);
    const put = (name, bytes) => { writeFileSync(join(dir, name), bytes); return join(dir, name); };
    assert.ok(imageHeaderOk(put("a.png", png)));
    assert.ok(imageHeaderOk(put("a.jpg", jpg)));
    assert.ok(imageHeaderOk(put("a.jpeg", jpg)));
    assert.ok(imageHeaderOk(put("a.gif", gif)));
    assert.ok(imageHeaderOk(put("a.webp", webp)));
    assert.ok(!imageHeaderOk(put("b.webp", riffWav)));
    assert.ok(!imageHeaderOk(put("empty.png", Buffer.alloc(0))));
    assert.ok(!imageHeaderOk(put("jpeg-as.png", jpg)));
    assert.ok(!imageHeaderOk(put("text.md", Buffer.from("hi"))));
    assert.ok(!imageHeaderOk(join(dir, "missing.png")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("resolveInside rejects unsafe paths and accepts a plain one", () => {
  const dir = tmp();
  try {
    mkdirSync(join(dir, "results/run-1"), { recursive: true });
    writeFileSync(join(dir, "results/run-1/a.json"), "{}");
    writeFileSync(join(dir, "real.txt"), "x");
    assert.deepEqual(resolveInside(dir, "/etc/passwd"), { ok: false, reason: "absolute" });
    assert.deepEqual(resolveInside(dir, "C:/Windows/x"), { ok: false, reason: "absolute" });
    assert.deepEqual(resolveInside(dir, "../x"), { ok: false, reason: "parent-segment" });
    assert.deepEqual(resolveInside(dir, "a/../../x"), { ok: false, reason: "parent-segment" });
    assert.deepEqual(resolveInside(dir, "a\\b"), { ok: false, reason: "backslash" });
    assert.deepEqual(resolveInside(dir, "real.txt:stream"), { ok: false, reason: "colon" });
    assert.deepEqual(resolveInside(dir, "a/b:c/d"), { ok: false, reason: "colon" });
    assert.deepEqual(resolveInside(dir, "nope.txt"), { ok: false, reason: "missing" });
    assert.deepEqual(resolveInside(dir, ""), { ok: false, reason: "missing" });
    assert.deepEqual(resolveInside(dir, "."), { ok: false, reason: "outside" });
    const good = resolveInside(dir, "results/run-1/a.json");
    assert.equal(good.ok, true);
    assert.equal(good.abs, join(dir, "results", "run-1", "a.json"));
    if (trySymlink(join(dir, "real.txt"), join(dir, "link.txt"))) {
      assert.deepEqual(resolveInside(dir, "link.txt"), { ok: false, reason: "symlink" });
    }
    if (trySymlink(join(dir, "results"), join(dir, "dirlink"), "dir")) {
      assert.deepEqual(resolveInside(dir, "dirlink/run-1/a.json"), { ok: false, reason: "symlink" });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("listFiles excludes top-level names and sorts by byte order", () => {
  const dir = tmp();
  try {
    mkdirSync(join(dir, "reviews"));
    mkdirSync(join(dir, "evidence"));
    for (const f of ["a.md", "B.md", "a4e.yaml", "reviews/round-01.json", "evidence/z.csv", "evidence/reviews"]) writeFileSync(join(dir, f), "x");
    const files = listFiles(dir, { exclude: ["reviews", "a4e.yaml"] });
    assert.deepEqual(files.map((f) => f.path), ["B.md", "a.md", "evidence/reviews", "evidence/z.csv"]);
    assert.deepEqual(files[0], { path: "B.md", abs: join(dir, "B.md"), size: 1, symlink: false });
    assert.deepEqual(listFiles(dir).map((f) => f.path).includes("a4e.yaml"), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("listFiles reports a symbolic link without following it", () => {
  const dir = tmp();
  try {
    mkdirSync(join(dir, "real"));
    writeFileSync(join(dir, "real/a.md"), "x");
    if (trySymlink(join(dir, "real"), join(dir, "alias"), "dir")) {
      const files = listFiles(dir);
      assert.deepEqual(files.map((f) => [f.path, f.symlink]), [["alias", true], ["real/a.md", false]]);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("inventories follow N43", () => {
  const dir = tmp();
  try {
    mkdirSync(join(dir, "reviews"));
    for (const f of ["index.md", "a4e.yaml", "reviews/round-01.json"]) writeFileSync(join(dir, f), "x");
    const inv = inventories(dir);
    assert.deepEqual(inv.fingerprint.map((f) => f.path), ["index.md"]);
    assert.deepEqual(inv.submission.map((f) => f.path), ["index.md", "reviews/round-01.json"]);
    assert.deepEqual(inv.scan.map((f) => f.path), ["index.md", "reviews/round-01.json"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a directory or symlink named a4e.yaml is not excluded", () => {
  const dir = tmp();
  try {
    mkdirSync(join(dir, "a4e.yaml"));
    writeFileSync(join(dir, "a4e.yaml/x.pdf"), "x");
    writeFileSync(join(dir, "index.md"), "x");
    assert.deepEqual(inventories(dir).submission.map((f) => f.path), ["a4e.yaml/x.pdf", "index.md"]);
    assert.deepEqual(inventories(dir).fingerprint.map((f) => f.path), ["a4e.yaml/x.pdf", "index.md"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const dir2 = tmp();
  try {
    writeFileSync(join(dir2, "real.md"), "x");
    if (trySymlink(join(dir2, "real.md"), join(dir2, "a4e.yaml"))) {
      assert.deepEqual(inventories(dir2).submission.map((f) => [f.path, f.symlink]), [["a4e.yaml", true], ["real.md", false]]);
    }
  } finally {
    rmSync(dir2, { recursive: true, force: true });
  }
});

test("imageHeaderMatches checks bytes in memory against the signature of a name's extension", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal(imageHeaderMatches("a.png", png), true);
  assert.equal(imageHeaderMatches("a.jpg", png), false, "a PNG is not a JPEG");
  assert.equal(imageHeaderMatches("a.png", Buffer.from('{"key": 1}')), false);
  assert.equal(imageHeaderMatches("a.json", png), false, "not an image name");
  assert.equal(imageHeaderMatches("a.png", Buffer.alloc(0)), false);
});
