import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const toolkit = (rel) => fileURLToPath(new URL(`../../toolkit/${rel}`, import.meta.url));

test("marketplace.json parses and the plugin source path exists on disk", () => {
  const mk = JSON.parse(readFileSync(toolkit(".claude-plugin/marketplace.json"), "utf8"));
  assert.equal(mk.name, "a4e");
  const entry = mk.plugins.find((p) => p.name === "a4e");
  assert.ok(entry, "marketplace must list the a4e plugin");
  assert.equal(entry.source, "./plugins/a4e");
  // source path resolves to a real directory containing the plugin manifest
  assert.ok(existsSync(toolkit(`${entry.source}/.claude-plugin/plugin.json`)));
});

test("plugin.json pins version 2026.12.12 (the installer's pinning anchor)", () => {
  const pl = JSON.parse(readFileSync(toolkit("plugins/a4e/.claude-plugin/plugin.json"), "utf8"));
  assert.equal(pl.name, "a4e");
  assert.equal(pl.version, "2026.12.12");
  assert.doesNotMatch(pl.description, /openresearch/i);
});

test("marketplace lists no skills (Claude Code rejects a custom roster); the plugin folder is the roster", () => {
  const mk = JSON.parse(readFileSync(toolkit(".claude-plugin/marketplace.json"), "utf8"));
  assert.equal(mk.plugins.find((p) => p.name === "a4e").skills, undefined);
  const dirs = readdirSync(toolkit("plugins/a4e/skills"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  assert.deepEqual(dirs, ["contribute", "implement", "read", "review", "write"]);
});
