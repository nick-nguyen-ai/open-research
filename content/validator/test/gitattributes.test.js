import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TEXT_EXTENSIONS, TEXT_FILENAMES, BINARY_EXTENSIONS } from "../src/files.js";

const lines = readFileSync(fileURLToPath(new URL("../../../.gitattributes", import.meta.url)), "utf8")
  .split(/\r?\n/).filter(Boolean);

test("every text extension and file name has an eol=lf line", () => {
  for (const ext of TEXT_EXTENSIONS) assert.ok(lines.includes(`content/**/*${ext} text eol=lf`), ext);
  for (const name of TEXT_FILENAMES) assert.ok(lines.includes(`content/**/${name} text eol=lf`), name);
});

test("every binary extension is marked binary", () => {
  for (const ext of BINARY_EXTENSIONS) assert.ok(lines.includes(`content/**/*${ext} binary`), ext);
});

test("the bundle stays pinned to LF", () => {
  assert.ok(lines.includes("toolkit/plugins/a4e/checks/a4e-checks.mjs text eol=lf"));
});

test("the a4e command script stays pinned to LF so its shebang works", () => {
  assert.ok(lines.includes("toolkit/plugins/a4e/bin/a4e.mjs text eol=lf"));
});

test("there are no other lines", () => {
  assert.equal(lines.length, TEXT_EXTENSIONS.length + TEXT_FILENAMES.length + BINARY_EXTENSIONS.length + 2);
});
