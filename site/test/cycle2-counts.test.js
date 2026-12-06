import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFileSync, mkdtempSync, rmSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { derive, deriveToolkit } from "../scripts/derive.mjs";

const liveContent = fileURLToPath(new URL("../../content", import.meta.url));
const deriveScript = fileURLToPath(new URL("../scripts/derive.mjs", import.meta.url));

// Content with the published registries (watchlist, benchmarks) and no contributions: the tests below
// are about content with no contributions, so they must not read whatever contributions are published.
function contentWithoutContributions() {
  const root = mkdtempSync(join(tmpdir(), "no-contributions-"));
  for (const dir of ["watchlist", "benchmarks"]) cpSync(join(liveContent, dir), join(root, dir), { recursive: true });
  mkdirSync(join(root, "contributions"));
  return root;
}

let contentRoot;
before(() => { contentRoot = contentWithoutContributions(); });
after(() => rmSync(contentRoot, { recursive: true, force: true }));

test("derive on content with no contributions returns zero counts and empty collections", () => {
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

// Derived here, as the derive CLI does, not read from src/data/toolkit.json: that file is generated and
// ignored by git, so it holds whatever the last build wrote.
test("toolkit.json shape matches plugin.json version and skill roster", () => {
  const platform = JSON.parse(readFileSync(fileURLToPath(new URL("../../platform.config.json", import.meta.url)), "utf8"));
  const toolkit = deriveToolkit(fileURLToPath(new URL("../../toolkit", import.meta.url)), { repo: platform.repo, host: platform.host });
  const plugin = JSON.parse(readFileSync(fileURLToPath(new URL("../../toolkit/plugins/a4e/.claude-plugin/plugin.json", import.meta.url)), "utf8"));
  assert.equal(toolkit.name, "a4e");
  assert.equal(toolkit.version, plugin.version);
  assert.equal(toolkit.version, "2026.12.15");
  assert.equal(toolkit.skills.length, 5);
  // Review (Task 27), Read (Task 28), Implement (Task 30), Write (Task 32) and Contribute (Task 36) have their full
  // instructions; no skill is a stub any more.
  assert.deepEqual(toolkit.skills.filter((s) => !s.shipsIn).map((s) => s.name), ["contribute", "implement", "read", "review", "write"]);
  assert.deepEqual(toolkit.skills.filter((s) => s.shipsIn === "not yet available").map((s) => s.name), []);
  assert.deepEqual(toolkit.skills.map((s) => s.name), ["contribute", "implement", "read", "review", "write"]);
  assert.equal(toolkit.install.init, "npx openresearch init");
  assert.equal(toolkit.install.marketplaceAdd, "claude plugin marketplace add ./toolkit");
});
