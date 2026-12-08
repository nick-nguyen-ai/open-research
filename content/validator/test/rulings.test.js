import { test } from "node:test";
import assert from "node:assert/strict";
import { activeRulings, bindingKey, caseKey, editorValidOn, rulingName, validActiveRulings } from "../src/rulings.js";

const FP = `v1:${"a".repeat(64)}`;
// A loaded ruling, as loadContent gives it: { file, seq, data }.
const ruling = (seq, data) => ({
  file: `/content/records/rulings/note-a--${String(seq).padStart(3, "0")}.yaml`,
  seq,
  data: { contribution: "note-a", item: "N2", trigger: "appeal", decision: "pass", ...data }
});

test("rulingName is the file name without .yaml, the form supersedes uses", () => {
  assert.equal(rulingName(ruling(7, {})), "note-a--007");
});

test("rulings on the author round and the independent round of one version share a caseKey but not a bindingKey", () => {
  const author = ruling(1, { scorecard: "reviews/round-02.json", fingerprint: FP, role: "author", round: 2 });
  const independent = ruling(2, { scorecard: "reviews/independent/round-01.json", fingerprint: FP, role: "independent", round: 1 });
  assert.equal(caseKey(author), caseKey(independent));
  assert.equal(caseKey(author), `note-a|${FP}|N2`);
  assert.notEqual(bindingKey(author), bindingKey(independent));
  assert.equal(bindingKey(author), "note-a|reviews/round-02.json|N2");
});

test("a contribution-level ruling binds to the contribution alone", () => {
  const misconduct = ruling(3, { item: "contribution", trigger: "misconduct", decision: "fail", sanction: "remove-stars" });
  assert.equal(bindingKey(misconduct), "note-a|contribution");
  assert.equal(caseKey(misconduct), "note-a|contribution");
});

test("a later ruling naming supersedes replaces the earlier", () => {
  const first = ruling(1, { scorecard: "reviews/round-01.json" });
  const second = ruling(2, { scorecard: "reviews/round-01.json", supersedes: "note-a--001" });
  const third = ruling(3, { scorecard: "reviews/round-01.json", supersedes: "note-a--002" });
  assert.deepEqual(activeRulings([first, second]), [second]);
  assert.deepEqual(activeRulings([first, second, third]), [third]);
});

test("activeRulings ignores a self-reference and tolerates rulings with no data", () => {
  const self = ruling(1, { supersedes: "note-a--001" });
  const empty = { file: "/content/records/rulings/note-a--002.yaml", seq: 2, data: null };
  assert.deepEqual(activeRulings([self, empty]), [self, empty]);
  assert.equal(typeof bindingKey(empty), "string");
});

test("activeRulings drops both members of a cycle; the records rule reports the cycle", () => {
  const a = ruling(1, { supersedes: "note-a--002" });
  const b = ruling(2, { supersedes: "note-a--001" });
  assert.deepEqual(activeRulings([a, b]), []);
});

const editors = [
  { handle: "ed-one", name: "Ed One", kind: "person", since: "2026-12-01", until: "2026-12-15" },
  { handle: "ed-one", name: "Ed One", kind: "person", since: "2027-02-01" },
  { handle: "a4e--ai-editor", name: "AI stand-in", kind: "ai-stand-in", since: "2026-12-05" }
];

test("editorValidOn: the since and until days are inside the membership, the days around them are not", () => {
  assert.equal(editorValidOn(editors, "ed-one", "2026-11-30"), false);
  assert.equal(editorValidOn(editors, "ed-one", "2026-12-01"), true);
  assert.equal(editorValidOn(editors, "ed-one", "2026-12-15"), true);
  assert.equal(editorValidOn(editors, "ed-one", "2026-12-16"), false);
});

test("editorValidOn: a handle may have several memberships; an open one has no end", () => {
  assert.equal(editorValidOn(editors, "ed-one", "2027-01-15"), false);
  assert.equal(editorValidOn(editors, "ed-one", "2027-02-01"), true);
  assert.equal(editorValidOn(editors, "ed-one", "2099-01-01"), true);
  assert.equal(editorValidOn(editors, "a4e--ai-editor", "2026-12-05"), true);
});

test("editorValidOn compares handles without case, as GitHub logins are", () => {
  assert.equal(editorValidOn(editors, "Ed-One", "2026-12-10"), true);
  assert.equal(editorValidOn(editors, "A4E--AI-EDITOR", "2026-12-10"), true);
});

test("editorValidOn: an unknown handle, a missing date or no editors is never valid", () => {
  assert.equal(editorValidOn(editors, "someone", "2026-12-10"), false);
  assert.equal(editorValidOn(editors, "ed-one", undefined), false);
  assert.equal(editorValidOn([], "ed-one", "2026-12-10"), false);
  assert.equal(editorValidOn(null, "ed-one", "2026-12-10"), false);
});

test("validActiveRulings keeps the rulings the schema accepts, then drops the superseded ones; an invalid ruling supersedes nothing", () => {
  const bound = (seq, over = {}) => ruling(seq, {
    scorecard: "reviews/round-01.json", fingerprint: FP, role: "author", round: 1,
    reason: "The editor read the evidence for this item and explains the ruling here.",
    editor: { handle: "ed-person", name: "Ed Person", kind: "person" }, date: "2026-12-10", ...over
  });
  const first = bound(1);
  const second = bound(2, { decision: "fail", supersedes: "note-a--001" });
  const invalid = bound(3, { reason: "too short", supersedes: "note-a--002" });
  assert.deepEqual(validActiveRulings([first, second, invalid]), [second]);
  assert.deepEqual(activeRulings([first, second, invalid]), [invalid], "activeRulings alone lets the invalid ruling drop the valid one");
  assert.deepEqual(validActiveRulings(undefined), []);
});
