// Global constraint: no em dash in any file. Every file git tracks under site/ is checked.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const EM_DASH = "\u2014";
const BINARY = /\.(png|jpe?g|gif|webp|woff2?|ico)$/i;

test("no file tracked under site/ holds an em dash", () => {
  const files = execFileSync("git", ["ls-files", "-z", "--", "site"], { cwd: REPO, encoding: "utf8" }).split("\0").filter(Boolean);
  assert.ok(files.length > 50, `git listed ${files.length} files`);
  const found = files.filter((f) => !BINARY.test(f) && readFileSync(join(REPO, f), "utf8").includes(EM_DASH));
  assert.deepEqual(found, []);
});
