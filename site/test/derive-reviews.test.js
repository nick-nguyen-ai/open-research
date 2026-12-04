import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { derive } from "../scripts/derive.mjs";

const contentRoot = fileURLToPath(new URL("../../content", import.meta.url));
const noGit = { rev: () => null, log: () => [] };

test("with no contributions there is no evidence and no card to carry a review status", () => {
  const { evidence, cards } = derive(contentRoot, noGit);
  assert.deepEqual(evidence, {});
  assert.deepEqual(cards, []);
});
