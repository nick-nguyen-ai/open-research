// lib/canonical.mjs (Task 61 fix round 5): one spelling for a folder, by file identity.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canonicalPath, pathBelow } from "../lib/canonical.mjs";

function folder(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "a4e-canonical-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function shortPathOf(abs) {
  if (process.platform !== "win32") return null;
  const r = spawnSync("cmd.exe", ["/d", "/s", "/c", `"for %I in ("${abs}") do @echo %~sI"`], { encoding: "utf8", windowsVerbatimArguments: true });
  const short = r.status === 0 ? r.stdout.trim() : "";
  return short && short.toLowerCase() !== abs.toLowerCase() ? short : null;
}

test("a path already spelled as the folders list it is kept as it is, a missing tail included", (t) => {
  const dir = folder(t);
  mkdirSync(join(dir, "a4e-clean-runs", "w", "other-01"), { recursive: true });
  const typed = join(dir, "a4e-clean-runs", "w", "other-01");
  assert.equal(canonicalPath(typed), typed);
  assert.equal(canonicalPath(join(typed, "not-yet", "x")), join(typed, "not-yet", "x"));
});

test("a part typed in another case gets the case on disk, and a missing tail stays as typed", (t) => {
  const dir = folder(t);
  mkdirSync(join(dir, "a4e-clean-runs", "w", "other-01"), { recursive: true });
  if (!existsSync(join(dir, "A4E-Clean-Runs"))) {
    t.skip("this file system tells names apart by case");
    return;
  }
  assert.equal(canonicalPath(join(dir, "A4E-Clean-Runs", "W", "Other-01")), join(dir, "a4e-clean-runs", "w", "other-01"));
  assert.equal(canonicalPath(join(dir, "A4E-Clean-Runs", "W", "Missing")), join(dir, "a4e-clean-runs", "w", "Missing"));
});

test("an 8.3 short name gets the long name, above and below", (t) => {
  const dir = folder(t);
  const long = join(dir, "a4e-clean-runs", "first-tutorial", "other-01");
  mkdirSync(long, { recursive: true });
  const short = shortPathOf(long);
  if (short === null) {
    t.skip("no 8.3 short name here (another system, or short names are off on this volume)");
    return;
  }
  assert.equal(canonicalPath(short).toLowerCase(), long.toLowerCase());
  assert.equal(canonicalPath(short), long);
});

test("a junction is kept as the junction: the spelling changes, never where the path leads", (t) => {
  const dir = folder(t);
  mkdirSync(join(dir, "real", "inner"), { recursive: true });
  symlinkSync(join(dir, "real"), join(dir, "linked"), "junction");
  assert.equal(canonicalPath(join(dir, "linked", "inner")), join(dir, "linked", "inner"));
  if (existsSync(join(dir, "LINKED"))) {
    assert.equal(canonicalPath(join(dir, "LINKED", "INNER")), join(dir, "linked", "inner"));
    assert.equal(canonicalPath(join(dir, "LINKED", "inner")), join(dir, "linked", "inner"), "only the junction's own name in another case");
  }
});

test("pathBelow finds the top by identity, through another spelling of the folders above", (t) => {
  const dir = folder(t);
  const top = join(dir, "repo");
  mkdirSync(join(top, "a4e-clean-runs", "w", "other-01"), { recursive: true });
  symlinkSync(top, join(dir, "alias"), "junction");
  assert.equal(pathBelow(top, join(top, "a4e-clean-runs", "w", "other-01")), "a4e-clean-runs/w/other-01");
  assert.equal(pathBelow(top, top), "");
  assert.equal(pathBelow(top, join(dir, "alias", "a4e-clean-runs", "w", "other-01")), "a4e-clean-runs/w/other-01", "the alias is the top by identity");
  assert.equal(pathBelow(top, dir), null, "a folder above the top is not below it");
  assert.equal(pathBelow(join(dir, "missing"), top), null);
});
