import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync, cpSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { derive } from "../scripts/derive.mjs";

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
const noGit = { rev: () => null, log: () => [] };

test("with no contributions there is no evidence and no card to carry a review status", () => {
  const { evidence, cards } = derive(contentRoot, noGit);
  assert.deepEqual(evidence, {});
  assert.deepEqual(cards, []);
});
