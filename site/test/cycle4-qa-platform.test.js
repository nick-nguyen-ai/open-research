import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadContent } from "@openresearch/validator/load";
import { deriveWatchlist, deriveBenchmarks } from "../scripts/derive.mjs";
import { buildQaIndex } from "../scripts/build-index.mjs";
import { buildDigest } from "../scripts/build-digest.mjs";

const liveContent = fileURLToPath(new URL("../../content", import.meta.url));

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

test("qa-index on content with no contributions has the model shape and no chunks", () => {
  const index = buildQaIndex(contentRoot);
  assert.deepEqual(Object.keys(index).sort(), ["chunks", "model"]);
  assert.deepEqual(index.chunks, []);
  assert.deepEqual(Object.keys(index.model).sort(), ["N", "avgdl", "df", "docs"]);
  assert.equal(index.model.N, 0);
});

test("watchlist.json: frozen row shape; with no contributions no entry resolves one", () => {
  const rows = deriveWatchlist(loadContent(contentRoot));
  assert.ok(rows.length >= 4);
  assert.deepEqual(Object.keys(rows[0]).sort(),
    ["added_by", "claimed_by", "id", "resulting_contribution", "source_url", "status", "title", "venue"]);
  assert.ok(rows.every((r) => r.resulting_contribution === null));
});

test("benchmarks.json: with no contributions every registered benchmark is listed with empty references", () => {
  const content = loadContent(contentRoot);
  const rows = deriveBenchmarks(content);
  assert.equal(rows.length, content.benchmarks.length);
  assert.deepEqual(Object.keys(rows[0]).sort(),
    ["contributions", "data_pointer", "description", "id", "metrics", "owner", "replications"]);
  assert.ok(rows.every((b) => b.contributions.length === 0 && b.replications.length === 0));
});

test("digest.json on content with no contributions: sections are empty arrays", () => {
  const d = buildDigest(loadContent(contentRoot));
  assert.deepEqual(Object.keys(d).sort(),
    ["adoptions", "anchor", "contributions", "generated", "movers", "replications", "window"]);
  assert.equal(d.window.end, d.anchor);
  for (const k of ["contributions", "replications", "adoptions", "movers"]) assert.deepEqual(d[k], []);
});

test("loader keys: the retired record collections are gone", () => {
  const content = loadContent(liveContent);
  for (const k of ["contributions", "benchmarks", "watchlist", "errors"]) assert.ok(k in content, `content.${k} must exist`);
  for (const k of ["replications", "endorsements", "adoptions", "reviews"]) assert.equal(k in content, false, `content.${k} must not exist`);
});
