import test from "node:test";
import assert from "node:assert/strict";
import { fmtDate, readTime, typeLabel, authorLabel, firstSentence, slugifyHeading, citationLine } from "../src/lib/format.mjs";

test("fmtDate long and short from string and Date", () => {
  assert.equal(fmtDate("2026-07-13", "long"), "July 2026");
  assert.equal(fmtDate("2026-06-30", "short"), "30 Jun");
  assert.equal(fmtDate(new Date("2026-07-13T00:00:00Z"), "long"), "July 2026");
  assert.equal(fmtDate("2026-06-30", "full"), "30 June 2026");
});

test("readTime floors at 1 minute, 220 wpm", () => {
  assert.equal(readTime("word ".repeat(10)), "1 min read");
  assert.equal(readTime("word ".repeat(900)), "4 min read");
});

test("typeLabel maps all four types", () => {
  assert.equal(typeLabel("technical-report"), "Technical report");
  assert.equal(typeLabel("paper"), "Paper");
  assert.equal(typeLabel("tutorial"), "Tutorial");
  assert.equal(typeLabel("note"), "Note");
});

test("authorLabel omits the parentheses for an author without a team", () => {
  assert.equal(authorLabel({ name: "Ann", team: "Payments" }), "Ann (Payments)");
  assert.equal(authorLabel({ name: "Ann", handle: "ann" }), "Ann");
});

test("firstSentence stops at first terminator, caps at 200 chars", () => {
  assert.equal(firstSentence("One two. Three four."), "One two.");
  assert.equal(firstSentence("No terminator here"), "No terminator here");
  assert.equal(firstSentence("x".repeat(300)).length, 200);
});

test("slugifyHeading matches Astro's github-slugger for our headings", () => {
  assert.equal(slugifyHeading("You'll need"), "youll-need");
  assert.equal(slugifyHeading("How to replicate"), "how-to-replicate");
  assert.equal(slugifyHeading("Steps"), "steps");
});

test("firstSentence ends after a closing quote or bracket, and a cut ends at a word with an ellipsis", () => {
  assert.equal(firstSentence('It says "Never state a limitation." In our copy.'), 'It says "Never state a limitation."');
  assert.equal(firstSentence("It ends here (as shown.) Next."), "It ends here (as shown.)");
  const long = firstSentence(`${"word ".repeat(60)}end.`);
  assert.ok(long.length <= 200, long);
  assert.match(long, /word…$/);
});

test("citationLine names the platform as the venue, then type/category and the month", () => {
  const fm = { authors: [{ name: "Ada Example", team: "Evaluation" }, { name: "Ben" }], title: "A finding",
    type: "technical-report", category: "prompting", updated: "2026-12-07" };
  assert.equal(citationLine(fm, "A4E"), `${fm.authors.map(authorLabel).join(", ")}. A finding. A4E, technical report/prompting, December 2026.`);
});
