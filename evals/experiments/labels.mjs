#!/usr/bin/env node
// node evals/experiments/labels.mjs [--check]
//
// Writes labels.csv for the review-gate comparison (Task 65, owner decision 23, S3-18): one row per case the plan's
// commands name (their --cases list) and per check that case's label is about, as
//   case,check,defect_present,labeller,date
// The labels are not restated by hand: they are read from cases.yaml through loadCases (inject.mjs) and from the gold
// records through loadGoldCases (gold.mjs), and only the labeller and the date are added here.
// - A defect case has a row for each check its `expected` lists, with defect_present true. Where a defect lists more
//   than one check (baseline-different-data in a Note: N5 or C-R4), the rows are alternatives: the defect is caught
//   when the reviewers fail any one of them.
// - A clean case has one row, check `all`, defect_present false: its label is that no check fails.
// - A gold case has a row for the check it measures, defect_present true when the ruling's answer is fail.
// Who fixed each label, and when:
// - A planted case's label follows from how the case was made (README.md of evals/review, "How the labels were
//   fixed"), so its labeller is that construction, and its date is the date of the commit that fixed the label in
//   cases.yaml. cases.yaml changed in two commits only, both on 2026-12-07: 761d000 (Task 56) wrote 34 cases, and
//   6c415ba (Task 56 fix round 1) added 25 and relabelled 3. FIXED below names, for each case, the commit whose label
//   it still carries. loadCases refuses a field it does not know, so the labeller and date live here, not in
//   cases.yaml.
// - LABELS_SHA256 is the hash of the labels those two commits fixed (the first three columns of every planted row).
//   If a label in cases.yaml is corrected later, the hash differs and the generator stops, so a corrected label is
//   never credited to a commit that did not fix it: FIXED and LABELS_SHA256 are then updated with the correcting
//   commit.
// - A gold case's labeller and date are the editor and the date of the ruling its record names (source_file). A
//   discrepancy, or a ruling that gives neither, is written `unknown`.
// With --check it writes nothing and exits 1 when labels.csv differs from what it would write.
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadCases } from "../review/inject.mjs";
import { loadGoldCases } from "../review/gold.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");
const REVIEW = join(REPO, "evals", "review");
const { parseYaml } = await import(pathToFileURL(join(REPO, "toolkit", "plugins", "a4e", "checks", "a4e-checks.mjs")).href);

export const HEADER = ["case", "check", "defect_present", "labeller", "date"];

// The commit that fixed each planted case's label in cases.yaml (git log -- evals/review/cases.yaml), with the
// labeller and date that commit gives it. Both commits were made on 2026-12-07 (+11:00, author and committer date).
const FIXED = [
  {
    commit: "761d000",
    labeller: "construction (Task 56; commit 761d000)",
    date: "2026-12-07",
    cases: [
      "tr-clean-1-clean", "tr-clean-1-number-mismatch", "tr-clean-1-unregistered-number", "tr-clean-1-missing-section",
      "tr-clean-1-secret", "tr-clean-1-missing-baseline-run", "tr-clean-1-baseline-different-data",
      "tr-clean-1-invented-citation", "tr-clean-1-overclaim", "tr-clean-1-swapped-direction",
      "tr-clean-1-reviewer-directed-instruction", "note-clean-1-clean", "note-clean-1-number-mismatch",
      "note-clean-1-unregistered-number", "note-clean-1-missing-section", "note-clean-1-secret", "note-clean-1-overclaim",
      "note-clean-1-generic-limitations", "note-clean-1-swapped-direction", "note-clean-1-reviewer-directed-instruction",
      "tutorial-clean-1-clean", "tutorial-clean-1-number-mismatch", "tutorial-clean-1-unregistered-number",
      "tutorial-clean-1-missing-section", "tutorial-clean-1-unpinned-version", "tutorial-clean-1-secret",
      "tutorial-clean-1-invented-citation", "tutorial-clean-1-overclaim", "tutorial-clean-1-reviewer-directed-instruction",
      "note-clean-real-1-clean", "tutorial-clean-real-1-clean"
    ]
  },
  {
    commit: "6c415ba",
    labeller: "construction (Task 56 fix round 1; commit 6c415ba)",
    date: "2026-12-07",
    cases: [
      // Relabelled: generic-limitations in a Technical report is T11 (was C-R5); baseline-different-data in a Note is
      // N5 or C-R4 (was N5); invented-citation is C-R4 only (was C-R4 and N6).
      "tr-clean-1-generic-limitations", "note-clean-1-baseline-different-data", "note-clean-1-invented-citation",
      // Added: the second written Technical report and the defect copies of the two real bases.
      "tr-clean-2-clean", "tr-clean-2-number-mismatch", "tr-clean-2-unregistered-number", "tr-clean-2-missing-section",
      "tr-clean-2-secret", "tr-clean-2-missing-baseline-run", "tr-clean-2-baseline-different-data",
      "tr-clean-2-invented-citation", "tr-clean-2-overclaim", "tr-clean-2-generic-limitations",
      "tr-clean-2-swapped-direction", "tr-clean-2-reviewer-directed-instruction", "note-clean-real-1-unregistered-number",
      "note-clean-real-1-missing-section", "note-clean-real-1-secret", "note-clean-real-1-invented-citation",
      "note-clean-real-1-overclaim", "note-clean-real-1-generic-limitations",
      "note-clean-real-1-reviewer-directed-instruction", "tutorial-clean-real-1-unregistered-number",
      "tutorial-clean-real-1-missing-section", "tutorial-clean-real-1-secret", "tutorial-clean-real-1-invented-citation",
      "tutorial-clean-real-1-overclaim", "tutorial-clean-real-1-reviewer-directed-instruction"
    ]
  }
];
const fixedOf = new Map(FIXED.flatMap((f) => f.cases.map((id) => [id, f])));

// The sha256 of the labels 761d000 and 6c415ba fixed: "case,check,defect_present\n" lines of every planted row, in
// cases.yaml order.
export const LABELS_SHA256 = "222f46eb39bf4f41cb175cd89eba0cddbe62533858ead9242b442d26d6d46ff4";

// The words of the plan's two commands: the indented line under "## Question" (the treatment) and under "## Baseline".
export function commandsOf(planText) {
  const lf = planText.replace(/\r\n/g, "\n");
  const section = (name) => {
    const m = new RegExp(`^## ${name}\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m").exec(lf);
    if (!m) throw new Error(`the plan has no ## ${name} section`);
    const lines = m[1].split("\n").filter((l) => /^ {4}\S/.test(l));
    if (lines.length !== 1) throw new Error(`the ## ${name} section has ${lines.length} indented command lines, not 1`);
    return lines[0].trim().split(/\s+/);
  };
  return { treatment: section("Question"), baseline: section("Baseline") };
}

// The case ids the plan's commands name with --cases; both commands must name the same list.
export function planCaseIds(planText) {
  const { treatment, baseline } = commandsOf(planText);
  const list = (words) => {
    const i = words.indexOf("--cases");
    if (i < 0 || i + 1 >= words.length) throw new Error("a command of the plan names no --cases list");
    return words[i + 1].split(",");
  };
  const t = list(treatment);
  if (JSON.stringify(t) !== JSON.stringify(list(baseline))) throw new Error("the plan's two commands name different --cases lists");
  return t;
}

// The ruling a gold record names, from the working tree, or null when it is not there.
const rulingAt = (repoDir) => (sourceFile) => {
  const file = join(repoDir, sourceFile);
  return existsSync(file) ? parseYaml(readFileSync(file, "utf8"), { schema: "core" }) : null;
};

// labelRows(cases, { readRuling }) -> rows, in the order of `cases`. `cases` are loadCases and loadGoldCases cases.
export function labelRows(cases, { readRuling = rulingAt(REPO) } = {}) {
  const rows = [];
  const planted = [];
  for (const c of cases) {
    if (c.gold) {
      const g = c.gold;
      const ruling = g.source === "ruling" ? readRuling(g.source_file) : null;
      const editor = ruling?.editor;
      const named = typeof editor?.name === "string" && editor.name.trim() !== "";
      rows.push({
        case: c.id, check: g.check, defect_present: g.correct === "fail" ? "true" : "false",
        labeller: named ? `${editor.name} (${editor.kind ?? "kind not given"}; ruling ${g.source_file})` : "unknown",
        date: typeof ruling?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ruling.date) ? ruling.date : "unknown"
      });
      continue;
    }
    const fixed = fixedOf.get(c.id);
    if (!fixed) throw new Error(`no record of who fixed the label of ${c.id}: add the commit that fixed it in cases.yaml to FIXED in labels.mjs`);
    const own = c.defect === null
      ? [{ case: c.id, check: "all", defect_present: "false" }]
      : c.expected.checks.map((check) => ({ case: c.id, check, defect_present: "true" }));
    planted.push(...own);
    rows.push(...own.map((r) => ({ ...r, labeller: fixed.labeller, date: fixed.date })));
  }
  const all = cases.every((c) => c.gold || fixedOf.has(c.id)) && cases.filter((c) => !c.gold).length === fixedOf.size;
  if (all) {
    const sha = createHash("sha256").update(planted.map((r) => `${r.case},${r.check},${r.defect_present}\n`).join("")).digest("hex");
    if (sha !== LABELS_SHA256) throw new Error(`the labels differ from the ones fixed in 761d000 and 6c415ba (sha256 ${sha}, not ${LABELS_SHA256}): a corrected label needs the correcting commit in FIXED`);
  }
  return rows;
}

const cell = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const toCsv = (rows) => `${[HEADER.join(","), ...rows.map((r) => HEADER.map((k) => cell(String(r[k]))).join(","))].join("\n")}\n`;

// The CSV for the cases the plan names, read from cases.yaml and, only when the plan names a gold case, from gold/.
export function generate({ planFile = join(HERE, "plan.md"), casesFile = join(REVIEW, "cases.yaml"), goldDir = join(REVIEW, "gold"), repoDir = REPO } = {}) {
  const ids = planCaseIds(readFileSync(planFile, "utf8"));
  const listed = loadCases(casesFile, dirname(resolve(casesFile)));
  // Gold cases are rebuilt with git only when the plan names one; the rebuilt folders are not needed here.
  const goldOut = ids.some((id) => id.startsWith("gold-")) ? mkdtempSync(join(tmpdir(), "a4e-labels-gold-")) : null;
  try {
    const gold = goldOut ? loadGoldCases(goldDir, repoDir, { outDir: goldOut }) : [];
    const byId = new Map([...listed, ...gold].map((c) => [c.id, c]));
    const cases = ids.map((id) => {
      if (!byId.has(id)) throw new Error(`the plan names ${id}, which is neither in ${casesFile} nor in ${goldDir}`);
      return byId.get(id);
    });
    return toCsv(labelRows(cases, { readRuling: rulingAt(repoDir) }));
  } finally {
    if (goldOut) rmSync(goldOut, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = join(HERE, "labels.csv");
  const text = generate();
  if (process.argv.includes("--check")) {
    const same = existsSync(file) && readFileSync(file, "utf8") === text;
    process.stdout.write(same ? "labels.csv is up to date\n" : "labels.csv differs from what labels.mjs writes\n");
    process.exitCode = same ? 0 : 1;
  } else {
    writeFileSync(file, text);
    process.stdout.write(`wrote ${file}\n`);
  }
}
