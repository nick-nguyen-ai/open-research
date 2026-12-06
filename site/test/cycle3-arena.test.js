import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadContent } from "@openresearch/validator/load";
import { deriveArena, derivePeople } from "../scripts/derive.mjs";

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
const now = () => new Date("2026-07-14T00:00:00Z");

test("arena.json on content with no contributions keeps its top-level shape with empty boards", () => {
  const a = deriveArena(loadContent(contentRoot), { now });
  assert.deepEqual(Object.keys(a).sort(), ["divisions", "generated", "individuals", "teams"]);
  assert.deepEqual(a.individuals, []);
  assert.deepEqual(a.teams, []);
  assert.deepEqual(a.divisions, []);
  assert.equal(a.generated, "2026-07-14");
});

test("people.json on content with no contributions is empty", () => {
  assert.deepEqual(derivePeople(loadContent(contentRoot)), {});
});
