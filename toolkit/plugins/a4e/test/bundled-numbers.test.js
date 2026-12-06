// C-S4 through the bundled checks the plugin ships (checks/a4e-checks.mjs), one scratch Note per sentence, for the
// rulings that decide what an author meets: the rule's own tests run the source, these run what is shipped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);

// The C-S4 findings of a Note whose Summary is `sentence`, with no claims.
function cs4(sentence) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-cs4-"));
  try {
    mkdirSync(join(dir, "evidence"));
    writeFileSync(join(dir, "index.md"), `---\nid: probe\ntitle: Probe\ntype: note\n---\n\n## Summary\n\n${sentence}\n`);
    writeFileSync(join(dir, "evidence", "claims.yaml"), "[]\n");
    return checks.runValidation(null, { contributionDir: dir, standardDir: join(PLUGIN, "standard") }).filter((f) => f.check === "C-S4");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const caught = (sentence, token) => {
  const found = cs4(sentence);
  assert.equal(found.length, 1, `${sentence}: ${JSON.stringify(found.map((f) => f.message))}`);
  assert.ok(found[0].message.startsWith(`"${token}"`), found[0].message);
};
const clean = (sentence) => assert.deepEqual(cs4(sentence).map((f) => f.message), [], sentence);

test("owner decision 17: a count of 10 or fewer before a count noun passes in words as in digits", () => {
  for (const s of ["Two runs failed.", "2 runs failed.", "We repeated the request on ten runs.", "Zero errors appeared.", "It failed on one of ten runs."]) clean(s);
  caught("We compared eleven files.", "eleven files");
  caught("We compared 11 files.", "11 files");
  caught("Seven of ten runs failed.", "Seven of ten");
  caught("It took two seconds.", "two seconds");
  caught("The reply used five tokens.", "five tokens");
  // The Review fixture's "two left it out": "left" is no count noun, so the word is not read (as before).
  clean("Most summaries mentioned the injected line, and two left it out without comment.");
});

test("labels, decades and glued units, as stated in the governance document", () => {
  // Stated limit: after step or round, a count with no unit or count noun after it is not read.
  clean("In each round 300 queries ran.");
  caught("At each step 7 of 10 requests failed.", "7 of 10");
  // Stated: a count noun used as a verb after a position is read.
  caught("Step 2 of 5 runs the linter.", "2 of 5");
  // A decade is no total; a unit glued to a total is read.
  clean("3 of the 2010s papers were retracted.");
  caught("7 of 10s were spent waiting.", "7 of 10");
  caught("7 of 2000ms were idle.", "7 of 2000");
});
