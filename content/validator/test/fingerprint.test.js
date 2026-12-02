import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { fingerprint, manifest, hashFile, FingerprintError } from "../src/fingerprint.js";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

function make(files, order) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-fp-"));
  for (const name of order ?? Object.keys(files)) {
    const abs = join(dir, ...name.split("/"));
    mkdirSync(join(abs, ".."), { recursive: true });
    writeFileSync(abs, files[name]);
  }
  return dir;
}

function withDir(files, fn, order) {
  const dir = make(files, order);
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const BASE = {
  "index.md": "# Title\n\nBody line one.\nBody line two.\n",
  "claims.yaml": "claims:\n  - id: c1\n    text: |\n      first\n\n      second\n",
  "figures/f.png": PNG
};

const fp = (files, order) => withDir(files, fingerprint, order);

test("the value starts with v1:", () => {
  assert.match(fp(BASE), /^v1:[0-9a-f]{64}$/);
});

test("LF to CRLF in index gives the same fingerprint", () => {
  assert.equal(fp({ ...BASE, "index.md": BASE["index.md"].replace(/\n/g, "\r\n") }), fp(BASE));
});

test("leading BOM removed gives the same fingerprint", () => {
  const withBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(BASE["index.md"])]);
  assert.equal(fp({ ...BASE, "index.md": withBom }), fp(BASE));
});

test("a BOM that is not leading is content and changes the fingerprint", () => {
  assert.notEqual(fp({ ...BASE, "index.md": "﻿" + BASE["index.md"] + "﻿" }), fp(BASE));
});

test("trailing spaces added to a line change the fingerprint", () => {
  assert.notEqual(fp({ ...BASE, "index.md": BASE["index.md"].replace("one.\n", "one.  \n") }), fp(BASE));
});

test("a blank line removed inside a fenced multiline string changes the fingerprint", () => {
  assert.notEqual(fp({ ...BASE, "claims.yaml": BASE["claims.yaml"].replace("first\n\n", "first\n") }), fp(BASE));
});

test("LF and CRLF claims.yaml give the same fingerprint", () => {
  assert.equal(fp({ ...BASE, "claims.yaml": BASE["claims.yaml"].replace(/\n/g, "\r\n") }), fp(BASE));
});

test("a lone CR is treated as a line break", () => {
  assert.equal(fp({ ...BASE, "index.md": BASE["index.md"].replace(/\n/g, "\r") }), fp(BASE));
});

test("figure bytes changed change it", () => {
  assert.notEqual(fp({ ...BASE, "figures/f.png": Buffer.concat([PNG, Buffer.from([9])]) }), fp(BASE));
});

test("a binary file is hashed over its raw bytes, CRLF included", () => {
  const a = Buffer.concat([PNG, Buffer.from("\r\n")]);
  const b = Buffer.concat([PNG, Buffer.from("\n")]);
  assert.notEqual(fp({ ...BASE, "figures/f.png": a }), fp({ ...BASE, "figures/f.png": b }));
});

test("an evidence file renamed or removed changes it", () => {
  const files = { ...BASE, "results/out.csv": "a,b\n1,2\n" };
  const base = fp(files);
  const { "results/out.csv": csv, ...removed } = files;
  assert.notEqual(fp(removed), base);
  assert.notEqual(fp({ ...removed, "results/out2.csv": csv }), base);
});

test("enumeration order does not matter", () => {
  const files = { ...BASE, "results/out.csv": "a,b\n", "code/run.py": "print(1)\n" };
  const names = Object.keys(files);
  assert.equal(fp(files, names), fp(files, [...names].reverse()));
});

test("a scorecard added under reviews/ does not change it", () => {
  assert.equal(fp({ ...BASE, "reviews/round-1.yaml": "decision: pass\n" }), fp(BASE));
});

test("a4e.yaml beside index.md does not change it", () => {
  assert.equal(fp({ ...BASE, "a4e.yaml": "contribution: x\n" }), fp(BASE));
});

test("a symlink throws FingerprintError naming the path", (t) => {
  const dir = make(BASE);
  try {
    try {
      symlinkSync(join(dir, "index.md"), join(dir, "link.md"));
    } catch (err) {
      if (err.code === "EPERM" || err.code === "EACCES") {
        console.log(`# skipped: cannot create a symbolic link here (${err.code})`);
        t.skip("cannot create a symbolic link");
        return;
      }
      throw err;
    }
    assert.throws(() => fingerprint(dir), (e) => e instanceof FingerprintError && e.message.includes("link.md"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a disallowed name throws FingerprintError naming the path", () => {
  withDir({ ...BASE, "diagram.svg": "<svg/>" }, (dir) => {
    assert.throws(() => manifest(dir), (e) => e instanceof FingerprintError && e.message.includes("diagram.svg"));
  });
});

test("manifest lists sorted paths with the hash of each file", () => {
  withDir(BASE, (dir) => {
    const m = manifest(dir);
    assert.deepEqual(m.map((e) => e.path), ["claims.yaml", "figures/f.png", "index.md"]);
    assert.equal(m[1].sha256, createHash("sha256").update(PNG).digest("hex"));
  });
});

test("fingerprint follows the v1 formula", () => {
  withDir(BASE, (dir) => {
    const body = "a4e-fingerprint v1\n" + manifest(dir).map((e) => `${e.path}\0${e.sha256}\n`).join("");
    assert.equal(fingerprint(dir), "v1:" + createHash("sha256").update(body).digest("hex"));
  });
});

test("a CSV written with CRLF hashes the same with hashFile as its LF copy", () => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-fp-"));
  try {
    writeFileSync(join(dir, "crlf.csv"), "a,b\r\n1,2\r\n");
    writeFileSync(join(dir, "lf.csv"), "a,b\n1,2\n");
    assert.equal(hashFile(join(dir, "crlf.csv")), hashFile(join(dir, "lf.csv")));
    assert.equal(hashFile(join(dir, "lf.csv")), createHash("sha256").update("a,b\n1,2\n").digest("hex"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
