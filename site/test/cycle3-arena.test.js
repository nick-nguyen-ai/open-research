import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { loadContent } from "@openresearch/validator/load";
import { deriveArena, derivePeople } from "../scripts/derive.mjs";

const contentRoot = fileURLToPath(new URL("../../content", import.meta.url));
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
