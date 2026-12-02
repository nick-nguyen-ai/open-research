import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { derive } from "../scripts/derive.mjs";

const contentRoot = fileURLToPath(new URL("../../content", import.meta.url));
const deriveScript = fileURLToPath(new URL("../scripts/derive.mjs", import.meta.url));

test("derive on the shipped content (no contributions yet) returns zero counts and empty collections", () => {
  const { stats, cards, filters, evidence } = derive(contentRoot, { rev: () => "test" });
  assert.deepEqual(stats, { contributions: 0, replications: 0, teams: 0 });
  assert.deepEqual(cards, []);
  assert.deepEqual(filters, { types: [], categories: [], tags: [] });
  assert.deepEqual(evidence, {});
});

test("the derive command on empty content writes stats.json with zero counts and does not throw", () => {
  const empty = mkdtempSync(join(tmpdir(), "empty-content-"));
  const out = mkdtempSync(join(tmpdir(), "derive-out-"));
  try {
    execFileSync(process.execPath, [deriveScript, empty, out], { stdio: "pipe" });
    const stats = JSON.parse(readFileSync(join(out, "stats.json"), "utf8"));
    assert.deepEqual(stats, { contributions: 0, replications: 0, teams: 0 });
    assert.deepEqual(JSON.parse(readFileSync(join(out, "cards.json"), "utf8")), []);
    assert.deepEqual(JSON.parse(readFileSync(join(out, "evidence.json"), "utf8")), {});
  } finally {
    rmSync(empty, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  }
});

test("toolkit.json shape matches plugin.json version and skill roster", () => {
  const toolkit = JSON.parse(readFileSync(fileURLToPath(new URL("../src/data/toolkit.json", import.meta.url)), "utf8"));
  const plugin = JSON.parse(readFileSync(fileURLToPath(new URL("../../toolkit/plugins/a4e/.claude-plugin/plugin.json", import.meta.url)), "utf8"));
  assert.equal(toolkit.name, "a4e");
  assert.equal(toolkit.version, plugin.version);
  assert.equal(toolkit.version, "2026.12.5");
  assert.equal(toolkit.skills.length, 5);
  // Review has its full instructions since Task 27 and Read since Task 28; the other three are still stubs.
  assert.deepEqual(toolkit.skills.filter((s) => !s.shipsIn).map((s) => s.name), ["read", "review"]);
  assert.equal(toolkit.skills.filter((s) => s.shipsIn === "not yet available").length, 3);
  assert.deepEqual(toolkit.skills.map((s) => s.name), ["contribute", "implement", "read", "review", "write"]);
  assert.equal(toolkit.install.init, "npx openresearch init");
  assert.equal(toolkit.install.marketplaceAdd, "claude plugin marketplace add ./toolkit");
});
