import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, CHECKS } from "../src/rules/template.js";
import { loadStandard, unavailableTypeMessage } from "../src/standard.js";
import { runValidation } from "../src/runner.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);
const ctx = { standard };

// A template without its frontmatter: the body a contribution of that type starts from.
const withoutFrontmatter = (text) => text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
const templateBody = withoutFrontmatter(readFileSync(join(STANDARD_DIR, "templates", "note.md"), "utf8"));
const tutorialBody = withoutFrontmatter(readFileSync(join(STANDARD_DIR, "templates", "tutorial.md"), "utf8"));
const reportBody = withoutFrontmatter(readFileSync(join(STANDARD_DIR, "templates", "technical-report.md"), "utf8"));

const noteFrontmatter = { id: "x", type: "note" };

function contribution(frontmatter, body) {
  return {
    root: "/fake",
    contributions: [{ dirName: "x", dir: "d", file: "f", frontmatter, body, raw: "" }],
    benchmarks: [], errors: []
  };
}

test("exports its check id", () => {
  assert.deepEqual(CHECKS, ["C-S2"]);
});

test("the Note template, loaded as a Note, gives no C-S2 finding", () => {
  assert.deepEqual(check(contribution(noteFrontmatter, templateBody), ctx), []);
});

test("the Tutorial template, loaded as a Tutorial, gives no C-S2 finding", () => {
  assert.deepEqual(check(contribution({ id: "x", type: "tutorial" }, tutorialBody), ctx), []);
  const findings = check(contribution({ id: "x", type: "tutorial" }, "No headings at all."), ctx);
  assert.deepEqual(findings.map((f) => f.message.match(/"## (.+?)"/)[1]),
    ["Outcome", "Prerequisites", "Setup", "Steps", "Verify", "Troubleshooting", "Tested on", "Next steps"]);
});

test("the Technical report template, loaded as a Technical report, gives no C-S2 finding", () => {
  assert.deepEqual(check(contribution({ id: "x", type: "technical-report" }, reportBody), ctx), []);
  const findings = check(contribution({ id: "x", type: "technical-report" }, "No headings at all."), ctx);
  assert.deepEqual(findings.map((f) => f.message.match(/"## (.+?)"/)[1]),
    ["Summary", "Problem", "System overview", "Components", "Evaluation setup", "Results", "Cost and latency", "Failure cases and limitations", "Lessons", "Appendix"]);
  // The optional sections are commented out, so the template does not hold them as written.
  assert.ok(!/^## What was tried and dropped/m.test(reportBody.replace(/<!--[\s\S]*?-->/g, "")));
});

test("removing Limitations gives one finding that names it", () => {
  const body = templateBody.replace("## Limitations", "## Caveats");
  const findings = check(contribution(noteFrontmatter, body), ctx);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].check, "C-S2");
  assert.equal(findings[0].rule, "template");
  assert.match(findings[0].message, /"## Limitations"/);
  assert.match(findings[0].message, /type "note"/);
  assert.ok(findings[0].fix.length > 0);
});

test("each missing section is its own finding", () => {
  const findings = check(contribution(noteFrontmatter, "No headings at all."), ctx);
  assert.deepEqual(findings.map((f) => f.message.match(/"## (.+?)"/)[1]),
    ["Summary", "Context", "Evidence", "Limitations", "References"]);
});

test("a Note that compares items needs Method and Results; the template's commented-out ones do not count", () => {
  const findings = check(contribution({ ...noteFrontmatter, compares_items: true }, templateBody), ctx);
  assert.deepEqual(findings.map((f) => f.message.match(/"## (.+?)"/)[1]), ["Method", "Results"]);
  // Uncommenting the two sections is what an author does for a comparison.
  const method = templateBody.replace(/<!-- Uncomment[^\r\n]*\r?\n\r?\n/, "").replace(/\r?\n-->\r?\n/, "\n");
  assert.deepEqual(check(contribution({ ...noteFrontmatter, compares_items: true }, method), ctx), []);
  const noMethod = method.replace("## Method", "## Steps");
  const missing = check(contribution({ ...noteFrontmatter, compares_items: true }, noMethod), ctx);
  assert.equal(missing.length, 1);
  assert.match(missing[0].message, /"## Method"/);
});

test("a section heading inside a code fence does not count", () => {
  const body = templateBody.replace("## Limitations", "```\n## Limitations\n```");
  const findings = check(contribution(noteFrontmatter, body), ctx);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /"## Limitations"/);
});

test("a type the standard does not have is skipped here: the schema rule reports it", () => {
  assert.deepEqual(check(contribution({ id: "x", type: "paper", paper_kind: "empirical" }, ""), ctx), []);
});

test("a body that is short but has every section gives no finding: length is not a template question", () => {
  const body = ["Summary", "Context", "Evidence", "Limitations", "References"].map((h) => `## ${h}\nx.`).join("\n");
  assert.deepEqual(check(contribution(noteFrontmatter, body), ctx), []);
});

test("the unavailable-type message names the plural type and lists what is available", () => {
  assert.equal(unavailableTypeMessage(standard, "paper"),
    `Papers are not available in version ${standard.version.criteria_version} of the A4E standard. Available types: Note, Tutorial, Technical report.`);
  const noteOnly = { ...standard, types: { note: standard.types.note } };
  assert.match(unavailableTypeMessage(noteOnly, "tutorial"), /^Tutorials are not available .* Available type: Note\.$/);
});

test("the unavailable-type message is grammatical for one or several available types and for a name that is not a type", () => {
  const v = standard.version.criteria_version;
  assert.equal(unavailableTypeMessage(standard, "nosuch"),
    `The type "nosuch" is not available in version ${v} of the A4E standard. Available types: Note, Tutorial, Technical report.`);
  const one = { ...standard, types: { note: standard.types.note } };
  assert.equal(unavailableTypeMessage(one, "paper"), `Papers are not available in version ${v} of the A4E standard. Available type: Note.`);
  assert.equal(unavailableTypeMessage(one, "nosuch"), `The type "nosuch" is not available in version ${v} of the A4E standard. Available type: Note.`);
});

// ---- through runValidation ---------------------------------------------------------------------

import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const validRoot = fileURLToPath(new URL("./fixtures/valid-root/", import.meta.url));

function withRoot(edit, fn) {
  const root = mkdtempSync(join(tmpdir(), "a4e-template-"));
  try {
    cpSync(validRoot, root, { recursive: true });
    const file = join(root, "contributions", "prompt-cache-evals", "index.md");
    writeFileSync(file, edit(readFileSync(file, "utf8")));
    return fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("through runValidation, a missing Limitations section gives the C-S2 finding with a fix", () => {
  withRoot((text) => text.replace("## Limitations", "## Caveats"), (root) => {
    const findings = runValidation(root, { standardDir: STANDARD_DIR });
    assert.equal(findings.length, 1);
    assert.equal(findings[0].check, "C-S2");
    assert.match(findings[0].message, /"## Limitations"/);
    assert.ok(findings[0].fix.length > 0);
  });
});

test("through runValidation, a paper gives exactly one finding: C-S1, the unavailable-type message", () => {
  withRoot((text) => text.replace("type: note", "type: paper\npaper_kind: empirical"), (root) => {
    const findings = runValidation(root, { standardDir: STANDARD_DIR });
    assert.equal(findings.length, 1);
    assert.equal(findings[0].check, "C-S1");
    assert.equal(findings[0].message, unavailableTypeMessage(standard, "paper"));
    assert.equal(findings[0].fix, "Choose an available type, or wait for a plugin release that adds it.");
  });
});
