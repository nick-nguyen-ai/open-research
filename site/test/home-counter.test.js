import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// The home statline holds its real count in the HTML. A script that counted up from 0 would show a reader with
// JavaScript on the real number, then 0, then the real number again, so no script rewrites it.
test("the home counter holds its real value and no script counts it up from 0", () => {
  const home = read("../src/pages/index.astro");
  assert.match(home, /<b>\{stats\.contributions\}<\/b>/);
  assert.doesNotMatch(home, /data-count-to/);
  const motion = read("../src/scripts/motion.js");
  assert.doesNotMatch(motion, /count-to|countTo|animNum/);
});
