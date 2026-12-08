// The calibration bases an audit found not clean (owner decision 40; .superpowers bases-audit, 2026-12-08). The audit
// read every clean base against every reviewer check of the current standard. Each REAL FLAW, and each CONTESTABLE
// ground on a check a defect case on that base lists (C-R4 here), was fixed with the smallest edit; every other
// contestable ground was left as it was, since a reviewer that fails it is the false failure the clean condition
// measures. These tests pin each fix, so that a later edit of a base cannot bring a flaw back unseen. The inject tests
// still check that every script check passes on each clean copy and that every anchor occurs exactly once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const base = (path) => join(HERE, "cases", path);
const read = (path) => readFileSync(join(base(path), "index.md"), "utf8").replace(/\r\n/g, "\n");
const targets = (path) => parse(readFileSync(join(base(path), "targets.yaml"), "utf8"));
const once = (text, part, what) => assert.equal(text.split(part).length, 2, `${what}: "${part}" occurs exactly once`);
const never = (text, part, what) => assert.ok(!text.includes(part), `${what}: "${part}" is gone`);

// The tables of a base, numbered in reading order: each caption "Table <n>:" in turn is 1, 2, ...
const tableNumbers = (text) => [...text.matchAll(/^Table (\d+):/gm)].map((m) => Number(m[1]));

test("technical-report/clean-1: the tuning sweep is a table, the tables are numbered in reading order, and C-R4's wording holds", () => {
  const t = read("technical-report/clean-1");
  const what = "technical-report/clean-1";
  // C-R2 (real flaw): the four compared sweep numbers move from a sentence into a table.
  never(t, "threshold 0.3 found 75% of the duplicates with 69% of its flags correct", what);
  once(t, "Table 1 gives the two lowest thresholds of the sweep over the 30 tuning pairs. [claim:threshold-choice]", what);
  once(t, "| Threshold | Duplicates found | Flags correct |", what);
  once(t, "| 0.3 | 75% | 69% |", what);
  once(t, "| 0.4 | 67% | 67% |", what);
  once(t, "Table 1: Threshold 0.3 found more tuning duplicates than 0.4, with a larger share of correct flags; one run. [claim:threshold-choice]", what);
  once(t, "Table 2: Content-word overlap found more duplicates than exact matching", what);
  assert.deepEqual(tableNumbers(t), [1, 2], `${what}: tables numbered in reading order`);
  assert.ok(t.indexOf("Table 1:") < t.indexOf("## Results"), `${what}: the sweep table comes before Results`);
  // C-R4 (real flaw): half of the content words is not "most".
  never(t, "share most of its content words", what);
  once(t, "a script now flags existing questions that share enough of its content words.", what);
  never(t, "so the overlap is high although the answers differ", what);
  once(t, "so the overlap reaches the threshold although the answers differ", what);
  // C-R4 (contestable, listed): the Problem's untested "because".
  never(t, "duplicate questions because editors checked", what);
  once(t, "Our FAQ gathered duplicate questions while editors checked a new question only for an exact match with existing ones.", what);
});

test("technical-report/clean-2: the margin sweep is a table, the tables are numbered in reading order, and C-R4's wording holds", () => {
  const t = read("technical-report/clean-2");
  const what = "technical-report/clean-2";
  // C-R2 (real flaw).
  never(t, "margin 0 misrouted 2, margin 0.05 misrouted 1", what);
  once(t, "Table 1 gives the first three margins of the sweep on the 24 tuning tickets. [claim:margin-choice]", what);
  once(t, "| Margin | Tuning tickets misrouted |", what);
  once(t, "Table 1: Margin 0.1 was the smallest that misrouted no tuning ticket, and it routed 75% correctly; one run. [claim:margin-choice]", what);
  once(t, "Table 2: Team centroids routed more tickets to the right team", what);
  assert.deepEqual(tableNumbers(t), [1, 2], `${what}: tables numbered in reading order`);
  assert.ok(t.indexOf("Table 1:") < t.indexOf("## Results"), `${what}: the sweep table comes before Results`);
  // C-R4 (contestable, listed): the to-triage sentence is scoped to the evaluation tickets, and the router learned from
  // training tickets the authors wrote, not past tickets.
  never(t, "so that person routed nearly half of them by hand", what);
  once(t, "Many tickets name no keyword, such as \"Web pages time out after lunch\". On our evaluation tickets, the keyword rules left nearly half of them to that person. [claim:to-triage]", what);
  never(t, "whose past tickets", what);
  once(t, "routes each new ticket to the team whose training tickets it most resembles", what);
  // The invented citation still follows the statement it does not support.
  assert.equal(targets("technical-report/clean-2")["invented-citation"].after, "On our evaluation tickets, the keyword rules left nearly half of them to that person");
});

test("note/clean-1: ICU is expanded at first use and the R11 and R17 splits are stated as inferred", () => {
  const t = read("note/clean-1");
  const what = "note/clean-1";
  // C-R6 (real flaw): ICU expanded at its first use, in Evidence; Limitations, the generic-limitations paragraph, stays.
  once(t, "Each `summary.json` also records the Node.js and ICU (International Components for Unicode) versions the run used.", what);
  assert.ok(t.indexOf("ICU (International Components for Unicode)") === t.indexOf("ICU"), `${what}: the expansion is at the first use`);
  once(t, targets("note/clean-1")["generic-limitations"].from, `${what}: the Limitations anchor paragraph`);
  // C-R4 (contestable, listed): where Intl.Segmenter split is inferred from the count, not recorded.
  never(t, "It split R11 after", what);
  once(t, "Its extra count points to a split in R11 after \"approx.\", and in R17 after a question quoted inside a longer sentence.", what);
});
