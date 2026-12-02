import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { main } from "../src/cli.js";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const validRoot = join(fixtures, "valid-root");
const brokenRoot = join(fixtures, "broken-root");
const bin = fileURLToPath(new URL("../bin/validate.js", import.meta.url));

async function run(argv) {
  let out = "";
  let err = "";
  const code = await main(argv, { stdout: { write: (s) => (out += s) }, stderr: { write: (s) => (err += s) } });
  return { code, out, err };
}

function scratch() {
  return mkdtempSync(join(tmpdir(), "a4e-cli-"));
}

test("a positional root still works", async () => {
  const r = await run([validRoot]);
  assert.equal(r.code, 0);
  assert.match(r.out, /passed/);
});

test("--root is the named form of the positional root", async () => {
  assert.equal((await run(["--root", validRoot])).code, 0);
  const r = await run(["--root", brokenRoot]);
  assert.equal(r.code, 1);
  assert.match(r.err, /problem\(s\) found/);
  assert.match(r.err, /fix: /);
});

test("--contribution checks a folder outside the repository", async () => {
  const tmp = scratch();
  try {
    const folder = join(tmp, "prompt-cache-evals");
    cpSync(join(validRoot, "contributions", "prompt-cache-evals"), folder, { recursive: true });
    assert.equal((await run(["--contribution", folder])).code, 0);

    writeFileSync(join(folder, "notes.md"), "key = AKIAABCDEFGHIJKLMNOP\n");
    const r = await run(["--contribution", folder, "--json"]);
    assert.equal(r.code, 1);
    const { findings } = JSON.parse(r.out);
    assert.ok(findings.some((f) => f.rule === "secrets"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("--contribution on a folder without index.md exits 1 with a finding", async () => {
  const tmp = scratch();
  try {
    const r = await run(["--contribution", tmp, "--json"]);
    assert.equal(r.code, 1);
    assert.match(JSON.parse(r.out).findings[0].message, /no index\.md/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("--standard naming a missing folder exits 2 and names it", async () => {
  const r = await run(["--root", validRoot, "--standard", "missing/"]);
  assert.equal(r.code, 2);
  assert.match(r.err, /missing\//);
});

test("--standard naming an existing folder is accepted", async () => {
  assert.equal((await run(["--root", validRoot, "--standard", fixtures])).code, 0);
});

test("usage errors exit 2: unknown flag, missing value, bad date, missing root", async () => {
  assert.equal((await run(["--nope"])).code, 2);
  assert.equal((await run(["--root"])).code, 2);
  const date = await run(["--root", validRoot, "--today", "yesterday"]);
  assert.equal(date.code, 2);
  assert.match(date.err, /YYYY-MM-DD/);
  const root = await run(["--root", join(fixtures, "no-such-root")]);
  assert.equal(root.code, 2);
  assert.match(root.err, /no-such-root/);
});

test("--changed-files is read, and a missing file exits 2", async () => {
  const tmp = scratch();
  try {
    const list = join(tmp, "changed.txt");
    writeFileSync(list, "content/contributions/a/index.md\n");
    assert.equal((await run(["--root", validRoot, "--changed-files", list])).code, 0);
    const r = await run(["--root", validRoot, "--changed-files", join(tmp, "nope.txt")]);
    assert.equal(r.code, 2);
    assert.match(r.err, /nope\.txt/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("--base-root must exist", async () => {
  assert.equal((await run(["--root", validRoot, "--base-root", validRoot])).code, 0);
  const r = await run(["--root", validRoot, "--base-root", join(fixtures, "no-base")]);
  assert.equal(r.code, 2);
  assert.match(r.err, /no-base/);
});

test("--json prints findings and notices as one parseable object", async () => {
  const ok = await run(["--root", validRoot, "--json"]);
  assert.equal(ok.code, 0);
  assert.deepEqual(JSON.parse(ok.out), { findings: [], notices: [] });

  const bad = await run(["--root", brokenRoot, "--json"]);
  assert.equal(bad.code, 1);
  const parsed = JSON.parse(bad.out);
  assert.ok(parsed.findings.length > 0);
  assert.ok(parsed.findings.every((f) => typeof f.fix === "string" && f.fix.length > 0));
  assert.deepEqual(parsed.notices, []);
  assert.equal(bad.err, "");
});

test("a content root with no contributions folder is not an error", async () => {
  const tmp = scratch();
  try {
    mkdirSync(join(tmp, "benchmarks"));
    assert.equal((await run([tmp])).code, 0);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("node bin/validate.js content still works as a process", () => {
  const realRoot = fileURLToPath(new URL("../..", import.meta.url));
  execFileSync(process.execPath, [bin, realRoot], { stdio: "pipe" });
  const bad = spawnSync(process.execPath, [bin, "--standard", "missing/"], { encoding: "utf8" });
  assert.equal(bad.status, 2);
});
