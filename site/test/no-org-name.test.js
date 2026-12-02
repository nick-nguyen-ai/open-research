import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

// The deploying organisation's name must not appear in tracked text files.
// The patterns are built from character codes so this file never spells the name.
const chr = (...codes) => String.fromCharCode(...codes);
const abbreviation = chr(67, 66, 65);
const full = [chr(67, 111, 109, 109, 111, 110, 119, 101, 97, 108, 116, 104), chr(66, 97, 110, 107)].join(String.raw`\s+`);
const patterns = [new RegExp(String.raw`\b${abbreviation}(?: |'s)`), new RegExp(full, "i")];

const EXCLUDED = /^(node_modules|\.git|\.superpowers|research_notes|reports)\//;

test("no tracked text file names the deploying organisation", () => {
  const root = path.resolve(process.cwd(), "..");
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, maxBuffer: 64 * 1024 * 1024 })
    .toString("utf8")
    .split("\0")
    .filter((f) => f && !EXCLUDED.test(f) && !/(^|\/)node_modules\//.test(f));
  const hits = [];
  for (const f of files) {
    let buf;
    try {
      buf = readFileSync(path.join(root, f));
    } catch {
      continue; // deleted in the working tree
    }
    if (buf.includes(0)) continue; // binary
    const text = buf.toString("utf8");
    for (const re of patterns) {
      const m = re.exec(text);
      if (m) hits.push(`${f}: ${m[0]}`);
    }
  }
  assert.deepEqual(hits, []);
});
