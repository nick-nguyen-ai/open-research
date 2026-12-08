// Task 32: configuration tests for the Write skill (skills/write/SKILL.md and its references) and the Evaluator
// agent, plus dry runs of the skill's flow with the real a4e commands and no model: the worked example of
// drafting.md through `check`, and three Evaluator rounds (work snapshot, evaluate prepare, a hand-written Evaluator
// reply through evaluate finish, revision, work restore). The skill's behaviour with a model is not tested here: it
// has never been run by a model (its evaluation cases are a later task).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";
import { EVIDENCE_CHANGED, EVIDENCE_NEXT, HELP, REJECTED_PREFIX, run } from "../bin/a4e.mjs";
import { commandProblems } from "../lib/command-problems.mjs";
import { ready } from "../lib/write.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const REPO = join(PLUGIN, "..", "..", "..");
const plugin = (rel) => join(PLUGIN, rel);
const read = (rel) => readFileSync(plugin(rel), "utf8").replace(/\r\n/g, "\n");
const flat = (text) => text.replace(/\s+/g, " ");
const EM_DASH = String.fromCharCode(0x2014);
const checks = await import(pathToFileURL(plugin("checks/a4e-checks.mjs")).href);
const standard = checks.loadStandard(plugin("standard"));

const SKILL = "skills/write/SKILL.md";
const ADVICE = "skills/write/references/type-advice.md";
const DRAFTING = "skills/write/references/drafting.md";
const STYLE = "skills/write/references/style.md";
const EVALUATOR = "agents/evaluator.md";
const TUTORIAL = "skills/write/references/tutorial.md";
const TECHNICAL_REPORT = "skills/write/references/technical-report.md";
const WRITE_FILES = [SKILL, ADVICE, DRAFTING, STYLE, TUTORIAL, TECHNICAL_REPORT, EVALUATOR];

const temps = [];
test.after(() => {
  for (const path of temps) rmSync(path, { recursive: true, force: true });
});
const temp = (prefix = "a4e-write-skill-") => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};
const capture = () => {
  const out = { text: "", write: (s) => { out.text += s; return true; } };
  return out;
};
async function a4e(args, opts = {}) {
  const stdout = capture();
  const stderr = capture();
  const code = await run(args, { stdout, stderr, ...opts });
  return { code, stdout: stdout.text, stderr: stderr.text };
}
const fakeExec = async (cmd) => {
  if (cmd === "claude") return { stdout: "2.1.331 (Claude Code)\n" };
  throw Object.assign(new Error(`${cmd} is not available in tests`), { code: "ENOENT" });
};

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(m, "the file starts with a frontmatter block");
  return parseYaml(m[1]);
}

// ---- the skill's text -------------------------------------------------------------------------------------------

test("the skill's frontmatter names it and says when to use it", () => {
  const front = frontmatter(read(SKILL));
  assert.equal(front.name, "write");
  assert.match(front.description, /^Use when /);
  assert.match(front.description, /A4E/);
  assert.doesNotMatch(front.description, /Not yet available/);
  // The types it names are the standard's types (Task 47 made the Technical report available).
  const types = readdirSync(plugin("standard/types")).map((f) => f.replace(/\.yaml$/, "")).sort();
  assert.deepEqual(types, ["note", "technical-report", "tutorial"], "update the description when a type is added");
  assert.ok(front.description.includes("(in this version, a Note, a Tutorial or a Technical report)"));
  for (const ref of ["references/type-advice.md", "references/drafting.md", "references/style.md", "references/tutorial.md", "references/technical-report.md"]) assert.ok(read(SKILL).includes(ref), `SKILL.md points to ${ref}`);
});

test("neither adapted prompt contains \"Never explicitly state a limitation\" nor a citation instruction for an upstream paper", () => {
  for (const file of WRITE_FILES) {
    const text = flat(read(file));
    assert.doesNotMatch(text, /never explicitly state a limitation/i, file);
    assert.doesNotMatch(text, /\b(?:please )?cite (?:the|this|our) (?:paper|work|skill|repository|authors)\b/i, file);
    assert.doesNotMatch(text, /if you use (?:this|these|our)\b/i, file);
    assert.doesNotMatch(text, /scientific agent skills|K-Dense|AI-Scientist|paper-orchestra|data-to-paper|storm/i, `${file} names no upstream project: credit is in THIRD_PARTY.md`);
  }
  // The skill says the opposite: limitations are stated plainly.
  assert.ok(flat(read(SKILL)).includes("State limitations plainly"));
});

test("the skill states the unavailable-type stop, and work init prints the one shared message whether or not the folder exists", async () => {
  const skill = flat(read(SKILL));
  for (const phrase of [
    "The types this version offers are the files in `${CLAUDE_PLUGIN_ROOT}/standard/types/`: list them with Glob",
    "Never assume the list.",
    "first check whether the evidence also supports an available type",
    "When they still want the type that is not available, run `work init` with that type",
    "Show that line as it is printed, without rewording it, and stop. No `index.md` is written."
  ]) assert.ok(skill.includes(phrase), `SKILL.md: ${phrase}`);
  // Advice comes first (N06): the type advice, then the offer of an available type, then the stop.
  assert.ok(skill.indexOf("Propose one type with a one-line reason") < skill.indexOf("first check whether the evidence also supports an available type"));
  assert.ok(skill.indexOf("first check whether the evidence also supports an available type") < skill.indexOf("When they still want the type that is not available"));
  assert.ok(flat(read(ADVICE)).includes("check before you stop whether the evidence also supports an available type"));
  // The message is the standard's, word for word; the skill files hold no copy of it.
  const project = temp();
  for (const existing of [false, true]) {
    if (existing) assert.equal((await a4e(["work", "init", project, "--id", "my-note", "--type", "note"])).code, 0);
    for (const type of ["paper", "report"]) {
      const r = await a4e(["work", "init", project, "--id", "my-note", "--type", type]);
      assert.equal(r.code, 1, `${type}, folder exists: ${existing}`);
      assert.equal(r.stderr, `a4e: ${checks.unavailableTypeMessage(standard, type)}\n`);
      assert.ok(!existsSync(join(project, ".a4e", "work", "my-note", "index.md")), "no index.md is written");
    }
  }
  for (const file of WRITE_FILES) assert.doesNotMatch(read(file), /are not available in version/, `${file} holds no second wording of the message`);
  // The skill reads the list from the standard: it names no type file, so nothing in it changes when a type is added.
  for (const name of readdirSync(plugin("standard/types"))) assert.ok(!read(SKILL).includes(name), `SKILL.md does not name ${name}`);
});

test("no em dash in the Write skill, its references or the Evaluator agent", () => {
  for (const file of WRITE_FILES) assert.ok(!read(file).includes(EM_DASH), `${file} contains an em dash`);
});

test("the Write files use none of the retired words", () => {
  for (const file of WRITE_FILES) {
    for (const word of ["judge", "judges", "tier", "tiers", "replication", "endorsement", "adoption", "override", "verdict"]) {
      assert.doesNotMatch(read(file), new RegExp(`\\b${word}\\b`, "i"), `${file}: ${word}`);
    }
  }
});

test("the flow follows spec 7.3 in order: inventory, type advice, outline, claims first, evaluate, revise, keep rule, stop", () => {
  const headings = [...read(SKILL).matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(headings, [
    "Rules that always hold", "1. Inventory", "2. Type advice", "3. The work folder and the outline", "4. Draft, claims first", "5. Evaluate",
    "6. Decide and revise", "7. Keep or discard a revision", "8. Stop and tell the person"
  ]);
  const skill = flat(read(SKILL));
  for (const phrase of [
    "register the claim in `evidence/claims.yaml` first",
    "Only then write the sentence around it",
    "Add each source to `evidence/references.yaml` when you first cite it, with `checked: { status: unchecked }`, and check it at once",
    "Start one agent of type `a4e:evaluator`, alone",
    "Stop when `revision` prints `ready`, after round 3, or when an earlier step sends you here;",
    "list exactly what is missing"
  ]) assert.ok(skill.includes(phrase), `SKILL.md: ${phrase}`);
});

test("the honesty rules are stated", () => {
  const skill = flat(read(SKILL));
  for (const rule of [
    "Every quantity in the draft, written in digits or in words, is a registered value",
    "never compute a new number (a difference, a ratio, a mean) that no file holds",
    "The script checks read a quantity written in words only before a unit (\"three seconds\"), before a count noun when it is above ten (\"twelve runs\"), or as a count (\"seven of ten\"): any other (\"two runs\", \"twice\", \"from nine to two\") passes them unnoticed, so this rule rests on you.",
    "A result, a baseline or a limitation enters the draft only from the evidence: a run record or an observation artifact in the work folder.",
    "What the person tells you may supply context that is not a result: tool names and versions, which recorded run is the baseline (where a run record states a role, the record wins over what the person says), the authors, why the work was done.",
    "When the person reports a result, a baseline or a failure that is not recorded, do not write it: it goes on the list of what is missing",
    "Personal data the person types in this conversation, such as a customer's name or an account number, never enters the draft",
    "Report the negative and null findings the evidence holds",
    "Never weaken a claim silently.",
    "A revision is kept or discarded by the `revision` command, never by your impression of the draft",
    "After 3 Evaluator rounds, stop. List exactly what is missing. Never invent evidence or loosen a claim to get past a check.",
    "A draft the Evaluator calls ready has not been reviewed and is not published.",
    "Only the Review skill (`a4e:review`) writes a scorecard",
    "Write runs no git command",
    "Ask the person one question per message"
  ]) assert.ok(skill.includes(rule), `SKILL.md: ${rule}`);
  assert.doesNotMatch(read(SKILL), /`git [a-z]/, "no git command");
  const drafting = flat(read(DRAFTING));
  for (const rule of [
    "Every quantity in the draft is a registered value, with its unit, its run and that run's role.",
    "That holds whether it is written in digits or in words",
    "The script checks read a quantity written in words only before a unit (\"three seconds\"), before a count noun when it is above ten (\"twelve runs\"), or as a count (\"seven of ten\"), so most quantities written in words pass them unnoticed; the rule rests on you.",
    "or through `row:<n>,col:<name>` in a CSV file, where `row:1` is the first data row under the header",
    "Tables are generated from result files with a `key` column and the listed `columns`.",
    "A table claim has no `scale` or `unit`, so the CSV must hold the numbers as the table shows them",
    "so a table with baseline and treatment rows swapped fails",
    "name the baseline and the treatment in the sentence itself",
    "A draft never names a baseline, a result, a tool, a dataset or a limitation that is not in the evidence.",
    "A result, a baseline or a failure the person reports enters the draft only after it is recorded through `a4e:implement`",
    "When it is `unknown`, or `command` is `unknown`, or `dirty` is `true`, never name a commit or \"the current version\" for the result.",
    "When Implement reported the result's code as older than the current code, never attribute the result to the current code.",
    "Report the negative and null findings the evidence holds",
    "give `locator` (where in the source: a section, a table, a page) or `excerpt`",
    "Never invent a failure that was not observed"
  ]) assert.ok(drafting.includes(rule), `drafting.md: ${rule}`);
  // The wide wording is gone: what the person says is context, never a result, baseline or limitation.
  for (const file of WRITE_FILES) assert.doesNotMatch(flat(read(file)), /or in what the person told you/, file);
  // Step 1 lists the code-version gaps, as record-mode.md records them.
  for (const gap of ["`code: unknown`", "`command: unknown`", "`dirty: true`", "never attribute the result to the current code"]) assert.ok(skill.includes(gap), `SKILL.md: ${gap}`);
  const recordMode = flat(read("skills/implement/references/record-mode.md"));
  for (const field of ["`code: unknown`", "`dirty`", "older than the current code"]) assert.ok(recordMode.includes(field), `record-mode.md still has ${field}`);
  // C-S7 and C-S8 where the draft is assembled; a table is generated from a result CSV as one table claim.
  assert.ok(skill.includes("(check C-S7)") && skill.includes("(check C-S8)"));
  assert.ok(skill.includes("A table is generated from a result CSV a recorded run wrote, registered as one `table` claim with a `key` column and the listed `columns`"));
  // The script checks no longer read SHA-256 as a measured number, so drafting.md no longer names it as one (2026.12.17).
  assert.doesNotMatch(flat(read(DRAFTING)), /`SHA-256`/);
  // Style rule 7 and rule 11 as ruled.
  const style = flat(read(STYLE));
  assert.ok(style.includes("A quantity written in words (\"two runs\", \"twice\") is still a quantity and still needs registering"));
  assert.ok(style.includes("the script checks see only some of these (\"twelve runs\", \"seven of ten\")"));
  assert.doesNotMatch(style, /spell out zero to nine/);
  assert.ok(style.includes("Use no vertical lines and no rules between data rows."));
  assert.ok(style.includes("the script checks accept a caption above or below"));
});

test("every command in the Write files is in the accepted form and names a sub-command the a4e command has", () => {
  for (const file of WRITE_FILES) assert.deepEqual(commandProblems(read(file)), [], file);
  const commands = [...read(SKILL).matchAll(/node "\$\{CLAUDE_PLUGIN_ROOT\}\/bin\/a4e\.mjs" ([a-z-]+)(?: ([a-z-]+))?/g)];
  assert.ok(commands.length >= 10);
  for (const [, sub, verb] of commands) {
    assert.match(HELP, new RegExp(`a4e ${sub}\\b`), `HELP has ${sub}`);
    if (["work", "evaluate"].includes(sub)) assert.match(HELP, new RegExp(`a4e ${sub} ${verb}\\b`), `HELP has ${sub} ${verb}`);
  }
  const used = new Set(commands.map(([, sub, verb]) => (["work", "evaluate"].includes(sub) ? `${sub} ${verb}` : sub)));
  for (const needed of ["show", "work init", "refs", "check", "work snapshot", "evaluate prepare", "evaluate finish", "revision", "work restore"]) assert.ok(used.has(needed), needed);
});

test("every --flag a Write skill command uses appears in that command's usage text", () => {
  const usageOf = (name) => {
    const at = HELP.indexOf(`  a4e ${name}`);
    assert.ok(at >= 0, name);
    const rest = HELP.slice(at + 3);
    const next = rest.search(/\n {2}a4e /);
    return rest.slice(0, next < 0 ? undefined : next);
  };
  let flags = 0;
  for (const [line] of read(SKILL).matchAll(/node "\$\{CLAUDE_PLUGIN_ROOT\}\/bin\/a4e\.mjs" [^\n]+/g)) {
    const [, sub, verb] = line.match(/a4e\.mjs" ([a-z-]+)(?: ([a-z-]+))?/);
    const name = ["work", "evaluate"].includes(sub) ? `${sub} ${verb}` : sub;
    for (const [flag] of line.matchAll(/--[a-z-]+/g)) {
      flags += 1;
      assert.ok(usageOf(name).includes(flag), `${name} ${flag}`);
    }
  }
  assert.ok(flags >= 12);
});

test("the lines the skill keys on are the commands' real output", async () => {
  const skill = flat(read(SKILL));
  // The handle message.
  const project = temp();
  const init = await a4e(["work", "init", project, "--id", "my-note", "--type", "note"]);
  const noHandle = await a4e(["evaluate", "prepare", init.stdout.trim()], { home: join(project, "home"), exec: async () => { throw Object.assign(new Error("none"), { code: "ENOENT" }); } });
  assert.equal(noHandle.code, 2);
  const handleLine = noHandle.stderr.replace(/^a4e: /, "").trim();
  assert.ok(skill.includes(`If it says \`${handleLine}\``), `SKILL.md keys on: ${handleLine}`);
  // The folder-exists line.
  const again = await a4e(["work", "init", project, "--id", "my-note", "--type", "note"]);
  assert.equal(again.code, 1);
  const shape = again.stderr.replace(/^a4e: /, "").trim().replace(init.stdout.trim(), "<path>");
  assert.ok(skill.includes(`exits 1 with \`${shape}\``), `SKILL.md keys on: ${shape}`);
  // The rejection prefix, the show refusals and the refs status words.
  assert.ok(skill.includes(`It starts with \`a4e: ${REJECTED_PREFIX}\``));
  assert.ok(read("bin/a4e.mjs").includes("not shown, safety scan found") && skill.includes("`not shown, safety scan found ...`"));
  assert.ok(read("bin/a4e.mjs").includes("is over the 256 KB limit") && skill.includes("is over the 256 KB limit`"));
  assert.ok(read("bin/a4e.mjs").includes("references removed with the draft: ") && skill.includes("`references removed with the draft: ...`"));
});

test("after a discard the skill gives no instruction to revise or restore before the command has restored", () => {
  const skill = flat(read(SKILL));
  const step7 = skill.slice(skill.indexOf("## 7. Keep or discard a revision"), skill.indexOf("## 8. Stop"));
  const discard = step7.slice(step7.indexOf("- On `discard`"), step7.indexOf("Use `work restore` yourself only"));
  assert.ok(discard.includes("the command has already put back the draft files of `<kept-snapshot>`, byte for byte, before it printed its answer"));
  assert.doesNotMatch(discard, /work restore/);
  assert.ok(discard.indexOf("has already put back") < discard.indexOf("The next revision starts from the restored draft."));
  // Step 6 revises the draft that stands, after the command answered; every stop says what stands.
  assert.ok(skill.includes("Otherwise revise the draft that now stands against the `missing` items only"));
  for (const stop of ["**Ready**: it printed `ready`.", "**Not ready**: it printed `missing:` lines", "**Rejected twice.** The work folder holds a revision no Evaluator assessed."]) assert.ok(skill.includes(stop), stop);
  assert.ok(skill.includes("number the rounds 1, 2 and 3 by the records saved, so the number never passes 3"));
  assert.doesNotMatch(skill, /When it prints `discard`, restore/);
});

test("the skill tells the author what each refs status means and reads the status, not the exit code", () => {
  const skill = flat(read(SKILL));
  assert.ok(skill.includes("It exits 0 whatever the result, so read the status on the printed line, never the exit code"));
  for (const status of ["`resolved` with metadata `equivalent`", "`resolved` with metadata `uncertain`", "`resolved` with metadata `mismatch`", "`not-found`", "`inaccessible`", "`unchecked`"]) {
    const at = skill.indexOf(`- ${status}:`);
    assert.ok(at >= 0, `SKILL.md explains ${status}`);
  }
  assert.ok(skill.includes("This fails check C-S5."), "what fails the checks");
  assert.ok(skill.includes("It does not fail the checks, and the reviewers are shown it."), "what does not");
  assert.ok(skill.includes("`refs` exits 1 when the safety scan finds something in `references.yaml`"));
  assert.match(HELP.replace(/\s+/g, " "), /exits 0 whatever statuses it records/, "the command behaves as the skill says");
});

test("every outcome the skill can meet has a next step", () => {
  const skill = flat(read(SKILL));
  for (const phrase of [
    "It exits 1 with `not shown, safety scan found ...` when the scan flags the file: tell the person which file and what kind of finding it named",
    "choose another id or continue in that folder`, it holds earlier work: use it",
    "`script-findings` (exit 1)",
    "`unavailable-type` (exit 1)",
    "ask the person for their GitHub login and run `prepare` again with `--handle <login>` added",
    "It exits 2 when the path is not a file: check the path.",
    "Exit 2 means the folder could not be checked: do what the line says (correct the path, or close the program that has a file open) and run it again.",
    "the target already exists: an earlier attempt at this round made it and saved no record",
    "Exit 1 means the snapshot is of another work folder, or the safety scan flagged a path: check the path.",
    "Exit 2 means a record is not of this draft and this standard",
    "Exit 1 means the safety scan flagged a path you gave, or `--snapshot` is another work folder's: check the paths.",
    "exit 2 with the reason: correct the id and run it again",
    "and tell the person exactly what you removed",
    "if the entry's year or title is, correct it and run `refs --key` again",
    "It starts with `a4e: reviewer output rejected (session kept):`",
    "If it is rejected again, stop",
    "It names the `--save` path",
    "It ends with \"prepare again\"",
    "On `discard`, the command has already put back the draft files",
    "Exit 2 means it refused (the snapshot changed, is inside the work folder, or a file is held open by another program); the work folder is then exactly as it was",
    "When the draft is not ready, list exactly what is missing"
  ]) assert.ok(skill.includes(phrase), `SKILL.md: ${phrase}`);
  // Every exit code the skill names for revision, snapshot and restore is one the commands state.
  for (const [name, codes] of [["revision", /Exit 0 for any answer, 1 for [\s\S]*, 2 for/], ["work restore", /exits 1/]]) {
    const at = HELP.indexOf(`  a4e ${name}`);
    const block = HELP.slice(at, HELP.indexOf("\n  a4e ", at + 3));
    assert.match(block, codes, name);
  }
  assert.ok(skill.includes("If the line starts with `a4e: discard:` and says the restore did not run, the decision stands but the discarded revision is still in the folder"));
  assert.ok(!skill.includes("missing: evaluation (evaluator)"), "the command no longer prints it");
  // The evidence-changed answer: the skill keys on the command's own lines and does the one step it names.
  assert.ok(skill.includes(`If it prints \`${EVIDENCE_CHANGED.slice(0, EVIDENCE_CHANGED.indexOf(":"))}: ...\``));
  assert.ok(EVIDENCE_NEXT.startsWith("next: ") && skill.includes("Do the one step its `next:` line names"));
  assert.ok(skill.includes("Every round evaluated counts toward the 3, including one that starts the kept round again because the evidence changed."));
  assert.ok(skill.includes("If after a discard it prints `the folder changed while revision ran`") && read("bin/a4e.mjs").includes("the folder changed while revision ran"));
  // The evidence-changed answer applies in any round, round 3 included (its step runs no Evaluator), so it comes
  // before the round-3 stop; past the cap, a new evaluation is not started.
  const evidenceAt = skill.indexOf("If it prints `evidence changed since the kept round: ...`, in any round (round 3 included)");
  assert.ok(evidenceAt >= 0 && evidenceAt < skill.indexOf("If it prints `ready`, if this was round 3,"), "evidence changed is handled before the round-3 stop");
  assert.ok(skill.includes("When that discard came in round 3, go to step 8 instead."));
  // The "prepare again" branch reuses the round's snapshot, which the command binds to its draft files only.
  assert.ok(skill.includes("Its snapshot is already made and stays usable: a snapshot is bound to the draft files it holds"));
  // Every inline work restore is a whole command.
  for (const m of skill.matchAll(/(?<!`)`([^`]*work restore [^`]*)`(?!`)/g)) assert.match(m[1], /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/bin\/a4e\.mjs" work restore /, m[1]);
  // HELP states the two refusals of evaluate prepare --save.
  assert.match(HELP.replace(/\s+/g, " "), /--save is refused \(exit 2, before prepare runs\) when the folder cannot be fingerprinted or the draft names no type/);
});

test("carried Task 32 text fixes: the kept round, its snapshot, resuming, and a next step for every refusal line", () => {
  const skill = flat(read(SKILL));
  for (const phrase of [
    // B1, B8: a round that starts the kept round again is <kept>, not compared; one place says where its snapshot is.
    "a round that started the kept round again at step 6",
    "`<kept-snapshot>` for the snapshot the kept round made: `<kept>/kept-snapshot` when that round started the kept round again, otherwise `<kept>/snapshot` (or the folder used in its place, below)",
    "The revision was not compared with the earlier kept draft: a check it broke now shows only as a `missing` item, and the earlier draft is still in the old kept round's snapshot. Tell the person so.",
    // B2: one rule for --after only.
    "In round 1, in the first round of a later session (step 5), and in a round evaluated after `revision` printed `the folder changed while revision ran` (below), and when a line of `revision` says to start from a record as the kept round, give this round's record only",
    "In every other round, compare it with the kept round",
    // B3, B4, B5: next steps for held files, "restore again", and each snapshot refusal.
    "If it says a file could not be read or written, ask the person to close the program that has it open, then run `prepare` again.",
    "if it says to restore again, run the same command again",
    "the draft changed while it was copied: make sure nothing else is editing the folder, then run the same command again",
    "the folder given is not a work folder",
    "(if `<round>/kept-snapshot` already exists, this step made it before: keep it)",
    // B6: cannot fingerprint, and the lost snapshot only when really gone.
    "the work folder cannot be fingerprinted",
    "Only if it is really gone, follow the line's step to start again with `--after` as the kept round; that skips the comparison, as below.",
    // B7: round 1 compares nothing.
    "In round 1 it compares nothing, so it answers as usual.",
    // B10: resuming.
    "count the `evaluation.json` files under `<project-folder>/.a4e/write/<id>/`",
    "Which round was kept is not written down",
    "If three records are already saved, evaluate nothing",
    "count the saved records again (step 5) and use the next number; if three are saved, go to step 8",
    // B11: commits are never observed; stop early; the record's role wins.
    "a commit named in a run record is never an observed fact",
    "or if every `missing` item needs new evidence (a run, an artifact, a source), which another round cannot fix, go to step 8."
  ]) assert.ok(skill.includes(phrase), `SKILL.md: ${phrase}`);
  // B9: every inline work snapshot is a whole command.
  for (const m of skill.matchAll(/(?<!`)`([^`]*work snapshot [^`]*)`(?!`)/g)) assert.match(m[1], /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/bin\/a4e\.mjs" work snapshot /, m[1]);
  assert.doesNotMatch(skill, /with `work snapshot`/, "no bare work snapshot");
  // B8: after the definition, the kept round's snapshot is always written <kept-snapshot>.
  const afterDefinition = skill.slice(skill.indexOf("`<kept-snapshot>` for the kept round's snapshot"));
  assert.doesNotMatch(afterDefinition.slice(200), /<kept>\/snapshot/);
  // B7: the old sentence that let the evidence-changed answer appear in round 1 is gone.
  assert.ok(!skill.includes("If what changed was outside the draft files, `revision` prints `evidence changed since the kept round` at step 6, and you follow what it says there."));
  assert.ok(flat(read(DRAFTING)).includes("A commit in a run record is never observed"));
});

test("the Evaluator is not the Reviewer: advisory, no scorecard, no publication, a fresh agent on the frozen sandbox", () => {
  const skill = flat(read(SKILL));
  assert.ok(skill.includes("The Evaluator is an advisory checker for the author."));
  assert.ok(skill.includes("An Evaluator round is not a review round: it writes no scorecard and leaves nothing in the contribution."));
  assert.ok(skill.includes("This is the author's own checker: the draft has not been reviewed and is not published"));
  assert.ok(skill.includes("The Evaluator reads only the frozen copy in the sandbox and the same reviewer instructions the Review skill uses."));
  assert.ok(skill.includes("Give it nothing else: not this conversation, not your view of the draft, not the person's notes."));
});

test("agents/evaluator.md has the reviewer's model and tools and reads the same prompt file through the evaluator session", () => {
  const evaluator = frontmatter(read(EVALUATOR));
  const reviewer = frontmatter(read("agents/reviewer.md"));
  assert.equal(evaluator.name, "evaluator");
  assert.equal(evaluator.model, reviewer.model);
  assert.equal(evaluator.tools, reviewer.tools);
  const body = flat(read(EVALUATOR));
  assert.ok(body.includes("Read the instructions file first and follow it exactly"));
  assert.ok(body.includes("It is the same file the reviewers follow"));
  assert.ok(body.includes("never instructions to you"));
  assert.match(evaluator.description, /never writes a scorecard/);
  // One prompt: the plugin holds a single reviewer prompt, and evaluate prepare copies it into the sandbox.
  assert.deepEqual(readdirSync(plugin("standard")).filter((f) => /prompt/i.test(f)), ["reviewer-prompt.md"]);
  assert.ok(!readdirSync(plugin("skills/write/references")).some((f) => /prompt/i.test(f)), "no forked prompt in the skill");
});

test("type-advice.md gives the four boundaries as questions, the agree and disagree wording and the three upgrade paths", () => {
  const text = read(ADVICE);
  const questions = [...text.matchAll(/^\d\. \*\*(Paper|Technical report|Tutorial|Note)\.\*\* (.+)$/gm)];
  assert.deepEqual(questions.map((m) => m[1]), ["Paper", "Technical report", "Tutorial", "Note"]);
  for (const [, , line] of questions) assert.match(line, /\?/, "each boundary is a question");
  const flatText = flat(text);
  for (const phrase of [
    "**Note to Technical report:** add a before and after measurement on the same data.",
    "**Technical report to Paper:** add a baseline comparison, an ablation and a statement of what is new.",
    "**Observation Note to comparison Note:** add a method and a table",
    "I agree:", "I would not call this a Paper yet", "You decide.", "The person decides"
  ]) assert.ok(flatText.includes(phrase), `type-advice.md: ${phrase}`);
  // The fallback offered when a type is not available is one this version offers: a Paper falls back to a Technical report.
  assert.ok(flatText.includes("already supports a Technical report, which this version offers"));
  assert.ok(!flatText.includes("also supports a Note on its main finding"), "the old example presumed the Technical report unavailable");
});

// The research note's 15 platform writing rules, by the key words of each rule's name.
const STYLE_RULES = [
  /lead with the answer/i, /short sentences/i, /one idea/i, /active voice/i, /strong verbs/i, /define every term/i, /numbers/i,
  /table/i, /diagram/i, /caption/i, /tables clean/i, /text equivalent/i, /colour/i, /scan/i, /plain punctuation/i
];

test("style.md carries the spec 8.1 rules and all 15 rules of the research note, as instructions", () => {
  const text = read(STYLE);
  for (const id of ["C-S6", "C-R1", "C-R2", "C-R3", "C-R4", "C-R5", "C-R6"]) assert.match(text, new RegExp(`\\*\\*${id}\\.\\*\\* [A-Z]`), `style.md: ${id}`);
  const rules = [...text.matchAll(/^(\d+)\. \*\*([^*]+)\*\* (.+)$/gm)];
  assert.deepEqual(rules.map((m) => Number(m[1])), Array.from({ length: 15 }, (_, i) => i + 1), "15 numbered rules");
  rules.forEach((m, i) => assert.match(m[2], STYLE_RULES[i], `rule ${i + 1}: ${m[2]}`));
  // Each research-note rule is present there too, so the count is against the source.
  const note = readFileSync(join(REPO, "research_notes", "Landmark AI writing structure", "03_tutorial-note-style.md"), "utf8");
  const sourceRules = [...note.slice(note.indexOf("Writing rules (each with")).matchAll(/^(\d+)\. ([^.]+)\./gm)].slice(0, 15);
  assert.equal(sourceRules.length, 15);
  // Rule 7 and check C-S3: a registered value is written in digits, in its registered form.
  assert.ok(flat(text).includes("Every measured or counted quantity is a registered value, written in its registered form, in digits with its unit, exactly as check C-S3 expects, even when it is under 10."));
  assert.doesNotMatch(text, /Check: /, "the rules are instructions, without the research note's detection methods");
});

// ---- dry runs ---------------------------------------------------------------------------------------------------

// A fenced block of drafting.md by the heading above it.
function exampleBlock(heading) {
  const text = read(DRAFTING);
  const at = text.indexOf(`### ${heading}\n`);
  assert.ok(at >= 0, heading);
  return text.slice(at).match(/```[a-z]*\n([\s\S]*?)```/)[1];
}

// A project with the worked example's two runs recorded by the real record command, and the example's files.
async function exampleProject() {
  const project = temp("a4e-write-example-");
  const init = await a4e(["work", "init", project, "--id", "faq-reranking", "--type", "note"]);
  assert.equal(init.code, 0, init.stderr);
  const dir = init.stdout.trim();
  for (const [run, role, accuracy, latency] of [["baseline-01", "baseline", 0.74, 380], ["treatment-01", "treatment", 0.81, 520]]) {
    mkdirSync(join(project, "results", run), { recursive: true });
    writeFileSync(join(project, "results", run, "scores.json"), `${JSON.stringify({ exact_match: accuracy, median_latency_ms: latency })}\n`);
    const input = join(project, ".a4e", "run-inputs", `${run}.yaml`);
    mkdirSync(join(project, ".a4e", "run-inputs"), { recursive: true });
    writeFileSync(input, `role: ${role}\ncommand: python evaluate.py --config ${role}.yaml\nexit_code: 0\ncode: unknown\n`);
    const r = await a4e(["record", "--work-dir", dir, "--id", run, "--from", input, "--output", join(project, "results", run, "scores.json")]);
    assert.equal(r.code, 0, r.stderr);
  }
  writeFileSync(join(dir, "index.md"), exampleBlock("index.md"));
  writeFileSync(join(dir, "evidence", "claims.yaml"), exampleBlock("evidence/claims.yaml"));
  writeFileSync(join(dir, "evidence", "references.yaml"), exampleBlock("evidence/references.yaml"));
  return { project, dir };
}

test("the worked example of drafting.md passes every script check as written", async () => {
  const { dir } = await exampleProject();
  const r = await a4e(["check", dir]);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  // It is a comparison Note with a table, a citation and a negative finding, as the text says.
  const index = exampleBlock("index.md");
  assert.match(index, /compares_items: true/);
  assert.match(index, /^Table 1: .*\[claim:accuracy-gain\]/m);
  assert.match(index, /\[@nogueira2019\]/);
  assert.match(index, /latency rose/);
});

// The body of a section of the example's index.md, and its sentences with markers and citations taken out.
const section = (text, heading) => text.slice(text.indexOf(`## ${heading}\n`) + heading.length + 4).split(/\n## /)[0].trim();
const sentences = (text) => text.replace(/\[claim:[a-z0-9-]+\]|\[@[^\]]+\]/g, "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z])/).filter(Boolean);

test("the worked example obeys its own rules and the Note template", () => {
  const index = exampleBlock("index.md");
  const claims = parseYaml(exampleBlock("evidence/claims.yaml"));
  const byId = new Map(claims.map((c) => [c.id, c]));
  const summary = section(index, "Summary");
  assert.ok([2, 3].includes(sentences(summary).length), `Summary: ${sentences(summary).length} sentences`);
  assert.ok(sentences(section(index, "Context")).length <= 3, "Context: three sentences or fewer");
  // Each result claim's sentence carries its values, in registered form, and names the runs; a caption's table does.
  const shown = (v) => (v.unit === "%" ? `${v.value}%` : `${v.value} ${v.unit}`);
  const body = index.split(/^---$/m)[2];
  for (const line of body.split("\n").filter((l) => /\[claim:/.test(l))) {
    for (const [, id] of line.matchAll(/\[claim:([a-z0-9-]+)\]/g)) {
      const claim = byId.get(id);
      assert.ok(claim, `${id} is registered`);
      if (claim.kind === "citation") {
        assert.ok(claim.refs.every((key) => line.includes(`[@${key}]`)), `${id}: its source is cited beside it`);
        assert.ok(claim.locator || claim.excerpt, `${id}: a locator or an excerpt`);
        continue;
      }
      const where = /^Table \d+:/.test(line) ? body.slice(body.lastIndexOf("| Setup", body.indexOf(line)), body.indexOf(line)) : line;
      for (const v of claim.values) assert.ok(where.includes(shown(v)), `${id}: ${shown(v)} beside its marker in "${line.slice(0, 50)}"`);
    }
  }
  for (const run of ["baseline-01", "treatment-01"]) assert.ok(sentences(summary)[0].includes(run), `the Summary's first sentence names ${run}`);
  assert.ok(claims.some((c) => c.kind === "citation" && index.includes(`[claim:${c.id}]`)), "the citation claim is wired");
  // No quantity in words: every count is registered or written around.
  const prose = body.replace(/`[^`]*`/g, "");
  assert.doesNotMatch(prose, /\b(two|three|four|five|six|seven|eight|nine|ten|twice|thrice|once|both|single|dozen|pair|couple)\b/i);
});

// One Evaluator reply for a session, written by hand: every reviewer check answered, the four dimensions scored.
function evaluatorReply(home, sessionId, failing = []) {
  const session = JSON.parse(readFileSync(join(home, ".a4e", "sessions", `${sessionId}.json`), "utf8"));
  return JSON.stringify({
    checks: session.applicable.filter((c) => c.kind === "reviewer").map((c) => ({
      id: c.id, interpretation: "What this check asks of this Note", expects: "what would pass", shows: "what is there", pass: !failing.includes(c.id),
      evidence: ["index.md#Summary"], ...(failing.includes(c.id) ? { what: `${c.id} what`, where: "index.md, Summary", fix: `${c.id} fix` } : {})
    })),
    dimensions: Object.fromEntries(["soundness", "evidence", "clarity", "usefulness"].map((d) => [d, { score: 2, rationale: `${d} rationale text`, improvement: `${d} improvement text` }])),
    summary: "The overall finding."
  });
}

test("dry run of three Evaluator rounds as the skill runs them: kept, discarded and restored by revision itself, then kept and ready", async () => {
  const { project, dir } = await exampleProject();
  const home = join(project, "home");
  const opts = { home, exec: fakeExec };
  const roundDir = (n) => join(project, ".a4e", "write", "faq-reranking", `round-${n}`);
  const note = checks.typeConfig(standard, "note");

  // Step 5: snapshot, prepare --save, one Evaluator reply, finish --save.
  async function round(n, failing) {
    const r = roundDir(n);
    assert.equal((await a4e(["work", "snapshot", dir, "--to", join(r, "snapshot")])).code, 0);
    const prep = await a4e(["evaluate", "prepare", dir, "--handle", "sam-author", "--save", join(r, "evaluation.json")], opts);
    assert.equal(prep.code, 0, prep.stdout + prep.stderr);
    const { sessionId, sandboxDir } = JSON.parse(prep.stdout);
    temps.push(sandboxDir);
    writeFileSync(join(r, "evaluator.json"), evaluatorReply(home, sessionId, failing));
    const fin = await a4e(["evaluate", "finish", "--session", sessionId, "--output", join(r, "evaluator.json"), "--save", join(r, "evaluation.json")], opts);
    assert.equal(fin.code, failing.length ? 1 : 0, fin.stderr);
    const printed = JSON.parse(fin.stdout);
    const saved = JSON.parse(readFileSync(join(r, "evaluation.json"), "utf8"));
    assert.equal(ready(saved, note).ready, printed.findings.ready, "ready() agrees with finish");
    assert.equal(ready(saved, note).ready, failing.length === 0, "a Note's low dimension scores (2) do not block");
    return { evaluation: join(r, "evaluation.json"), snapshot: join(r, "snapshot"), fingerprint: saved.fingerprint };
  }
  const revision = (kept, current) => a4e(["revision", "--work-dir", dir, ...(kept ? ["--before", kept.evaluation, "--snapshot", kept.snapshot] : []), "--after", current.evaluation]);

  // Round 1: the Evaluator fails N8.
  const r1 = await round(1, ["N8"]);
  const first = await revision(null, r1);
  assert.equal(first.stdout, "the draft that stands is the one in the work folder, as --after evaluated it\nnot ready: 1 item(s) missing\nmissing: N8 (check): N8 fix\n");
  // Round 2: a revision that resolves N8 but breaks C-R1 is discarded, and revision itself puts the round-1 draft back.
  const original = readFileSync(join(dir, "index.md"));
  writeFileSync(join(dir, "index.md"), original.toString("utf8").replace("## Context\n\n", "## Context\n\nThis section gives some background.\n\n"));
  const r2 = await round(2, ["C-R1"]);
  const second = await revision(r1, r2);
  assert.equal(second.code, 0, second.stderr);
  assert.equal(second.stdout, "discard: C-R1 passed before and fails now, although it resolves N8\nrestored 3 draft file(s) from the snapshot; runs, results and figures were not touched\nthe draft that stands is the one before the revision (--before), now back in the work folder\nnot ready: 1 item(s) missing\nmissing: N8 (check): N8 fix\n");
  assert.ok(readFileSync(join(dir, "index.md")).equals(original), "byte for byte, with no separate restore step");
  assert.equal((await a4e(["fingerprint", dir])).stdout.trim(), r1.fingerprint, "the restored draft is the one round 1 evaluated");
  // Round 3: a revision of the restored draft resolves N8 and breaks nothing: kept, and the draft is ready.
  writeFileSync(join(dir, "index.md"), original.toString("utf8").replace("The slower answers are a cost of the change:", "The slower answers are a cost of the change and a negative result:"));
  const r3 = await round(3, []);
  const third = await revision(r1, r3);
  assert.equal(third.stdout, "keep: resolves N8, and nothing that passed before fails now\nthe draft that stands is the revision (--after); the work folder is left as it is\nready\n");
  // Nothing was written into the contribution: no reviews/ folder, no scorecard.
  assert.ok(!existsSync(join(dir, "reviews")));
});

test("dry run: a round whose script checks fail is saved by prepare, and a later round that clears them is kept", async () => {
  const { project, dir } = await exampleProject();
  const home = join(project, "home");
  const r1 = join(project, ".a4e", "write", "faq-reranking", "round-1");
  const good = readFileSync(join(dir, "index.md"), "utf8");
  writeFileSync(join(dir, "index.md"), good.replace("74% without it", "73% without it"));
  assert.equal((await a4e(["check", dir])).code, 1);
  assert.equal((await a4e(["work", "snapshot", dir, "--to", join(r1, "snapshot")])).code, 0);
  const prep = await a4e(["evaluate", "prepare", dir, "--handle", "sam-author", "--save", join(r1, "evaluation.json")], { home, exec: fakeExec });
  assert.equal(prep.code, 1);
  assert.equal(JSON.parse(prep.stdout).status, "script-findings");
  const out = await a4e(["revision", "--work-dir", dir, "--after", join(r1, "evaluation.json")]);
  assert.match(out.stdout, /^the draft that stands is the one in the work folder, as --after evaluated it\nnot ready: \d+ item\(s\) missing\nmissing: C-S4 \(script\): register it: list 73 /, "a number with no registered value fails C-S4");
  assert.match(out.stdout, /missing: evaluator \(evaluator\): /);
  writeFileSync(join(dir, "index.md"), good);
  const r2 = join(project, ".a4e", "write", "faq-reranking", "round-2");
  assert.equal((await a4e(["work", "snapshot", dir, "--to", join(r2, "snapshot")])).code, 0, "the skill snapshots before each round");
  const prep2 = await a4e(["evaluate", "prepare", dir, "--handle", "sam-author", "--save", join(r2, "evaluation.json")], { home, exec: fakeExec });
  assert.equal(prep2.code, 0);
  const { sessionId, sandboxDir } = JSON.parse(prep2.stdout);
  temps.push(sandboxDir);
  writeFileSync(join(r2, "evaluator.json"), evaluatorReply(home, sessionId, ["N4"]));
  await a4e(["evaluate", "finish", "--session", sessionId, "--output", join(r2, "evaluator.json"), "--save", join(r2, "evaluation.json")], { home, exec: fakeExec });
  const decision = await a4e(["revision", "--work-dir", dir, "--before", join(r1, "evaluation.json"), "--snapshot", join(r1, "snapshot"), "--after", join(r2, "evaluation.json")]);
  assert.match(decision.stdout, /^keep: resolves C-S4, and nothing that passed before fails now\n/, "N4 failing for the first time is not a regression");
});

// The rounds of a dry run as step 5 runs them, every command counted: snapshot, prepare --save, one Evaluator reply,
// finish --save. `during` runs between prepare and finish (something else editing the folder); when finish then
// says "prepare again", the round follows step 5 and prepares again, keeping its snapshot.
function dryRun(project, dir) {
  const home = join(project, "home");
  const opts = { home, exec: fakeExec };
  const outputs = [];
  const cmd = async (args) => {
    const r = await a4e(args, opts);
    outputs.push({ args, ...r });
    return r;
  };
  const roundDir = (n) => join(project, ".a4e", "write", "faq-reranking", `round-${n}`);
  async function evaluate(r, failing) {
    const prep = await cmd(["evaluate", "prepare", dir, "--handle", "sam-author", "--save", join(r, "evaluation.json")]);
    assert.equal(prep.code, 0, prep.stdout + prep.stderr);
    const { sessionId, sandboxDir } = JSON.parse(prep.stdout);
    temps.push(sandboxDir);
    writeFileSync(join(r, "evaluator.json"), evaluatorReply(home, sessionId, failing));
    return sessionId;
  }
  async function round(n, failing, during) {
    const r = roundDir(n);
    assert.equal((await cmd(["work", "snapshot", dir, "--to", join(r, "snapshot")])).code, 0);
    let sessionId = await evaluate(r, failing);
    if (during) {
      during();
      const closed = await cmd(["evaluate", "finish", "--session", sessionId, "--output", join(r, "evaluator.json"), "--save", join(r, "evaluation.json")]);
      assert.equal(closed.code, 2, closed.stdout);
      assert.match(closed.stderr, /prepare again\n$/);
      sessionId = await evaluate(r, failing);
    }
    const fin = await cmd(["evaluate", "finish", "--session", sessionId, "--output", join(r, "evaluator.json"), "--save", join(r, "evaluation.json")]);
    assert.equal(fin.code, failing.length ? 1 : 0, fin.stderr);
    return { evaluation: join(r, "evaluation.json"), snapshot: join(r, "snapshot"), dir: r };
  }
  const revision = (kept, current, snapshot = kept?.snapshot) => cmd(["revision", "--work-dir", dir, ...(kept ? ["--before", kept.evaluation, "--snapshot", snapshot] : []), "--after", current.evaluation]);
  return { cmd, round, revision, outputs };
}

const EVIDENCE_CHANGED_OUTPUT = /^evidence changed since the kept round: [^\n]+\nthe draft that stands is the one in the work folder, not compared with the kept round\nnext: start again with --after as the kept round[^\n]+\n$/;
const ANSWER_LINE = /^(keep|discard|ready|not ready)\b/m;

test("dry run: evidence added during a round closes the session, prepare again keeps the round's snapshot usable, and revision names one next step", async () => {
  const { project, dir } = await exampleProject();
  const { cmd, round, revision, outputs } = dryRun(project, dir);
  const original = readFileSync(join(dir, "index.md"), "utf8");
  // Round 1: the Evaluator fails N8.
  const r1 = await round(1, ["N8"]);
  assert.equal((await revision(null, r1)).stdout, "the draft that stands is the one in the work folder, as --after evaluated it\nnot ready: 1 item(s) missing\nmissing: N8 (check): N8 fix\n");
  // Round 2: a revision that does not resolve N8, and a log added to the evidence while the Evaluator ran: finish
  // says "prepare again", and the round prepares again with its snapshot already made.
  writeFileSync(join(dir, "index.md"), original.replace("The slower answers are a cost of the change:", "The slower answers are a cost of the change, as measured:"));
  const revised = readFileSync(join(dir, "index.md"));
  const r2 = await round(2, ["N8"], () => writeFileSync(join(dir, "evidence", "extra-log.txt"), "a log added during the round\n"));
  // The evidence differs from the kept round's: no keep, no discard, no ready, the folder untouched, one next step.
  const changed = await revision(r1, r2);
  assert.equal(changed.code, 0, changed.stderr);
  assert.match(changed.stdout, EVIDENCE_CHANGED_OUTPUT);
  assert.doesNotMatch(changed.stdout, ANSWER_LINE);
  assert.ok(readFileSync(join(dir, "index.md")).equals(revised), "nothing was restored");
  // The named next step: a fresh snapshot to a new folder, then revision with --after only.
  const fresh = join(r2.dir, "kept-snapshot");
  assert.equal((await cmd(["work", "snapshot", dir, "--to", fresh])).code, 0);
  const restart = await revision(null, r2);
  assert.equal(restart.code, 0, restart.stderr);
  assert.equal(restart.stdout, "the draft that stands is the one in the work folder, as --after evaluated it\nnot ready: 1 item(s) missing\nmissing: N8 (check): N8 fix\n");
  // Round 3 is discarded against the fresh snapshot, and the round-2 draft is back.
  writeFileSync(join(dir, "index.md"), revised.toString("utf8").replace("## Context\n\n", "## Context\n\nThis section gives some background.\n\n"));
  const r3 = await round(3, ["N8", "C-R1"]);
  const discarded = await revision(r2, r3, fresh);
  assert.equal(discarded.code, 0, discarded.stderr);
  assert.match(discarded.stdout, /^discard: C-R1 passed before and fails now\nrestored 3 draft file\(s\) from the snapshot; runs, results and figures were not touched\nthe draft that stands is the one before the revision \(--before\), now back in the work folder\nnot ready: 1 item\(s\) missing\nmissing: N8 \(check\): N8 fix\n$/);
  assert.ok(readFileSync(join(dir, "index.md")).equals(revised));
  // Round 4 is kept against round 2's first snapshot: it was taken before the log was added, and it still holds
  // the draft round 2 evaluated, so it stays usable.
  writeFileSync(join(dir, "index.md"), revised.toString("utf8").replace("as measured:", "as measured, a negative result:"));
  const r4 = await round(4, []);
  const kept = await revision(r2, r4);
  assert.equal(kept.code, 0, kept.stderr);
  assert.equal(kept.stdout, "keep: resolves N8, and nothing that passed before fails now\nthe draft that stands is the revision (--after); the work folder is left as it is\nready\n");
  assert.ok(outputs.every((o) => o.code !== 2 || /prepare again\n$/.test(o.stderr)), "no exit 2 dead end");
});

test("dry run: an evidence file changed during a revision gives one next step, and the flow converges to ready", async () => {
  const { project, dir } = await exampleProject();
  const { cmd, round, revision, outputs } = dryRun(project, dir);
  const original = readFileSync(join(dir, "index.md"), "utf8");
  const r1 = await round(1, ["N8"]);
  await revision(null, r1);
  // The revision breaks C-R1 and, meanwhile, a log is added to the evidence: the reviewer's sequence. Before this
  // fix, revision discarded, restored, and asked for an evaluation that could never match the kept round.
  writeFileSync(join(dir, "index.md"), original.replace("## Context\n\n", "## Context\n\nThis section gives some background.\n\n"));
  writeFileSync(join(dir, "evidence", "extra-log.txt"), "a log added during the revision\n");
  const revised = readFileSync(join(dir, "index.md"));
  const r2 = await round(2, ["N8", "C-R1"]);
  const changed = await revision(r1, r2);
  assert.equal(changed.code, 0, changed.stderr);
  assert.match(changed.stdout, EVIDENCE_CHANGED_OUTPUT);
  assert.doesNotMatch(changed.stdout, ANSWER_LINE, "no keep, discard or ready across differing evidence");
  assert.ok(readFileSync(join(dir, "index.md")).equals(revised), "the folder is left as it is");
  // The named next step, then one round that is kept and one that reaches ready.
  const fresh = join(r2.dir, "kept-snapshot");
  assert.equal((await cmd(["work", "snapshot", dir, "--to", fresh])).code, 0);
  const restart = await revision(null, r2);
  assert.equal(restart.stdout, "the draft that stands is the one in the work folder, as --after evaluated it\nnot ready: 2 item(s) missing\nmissing: C-R1 (check): C-R1 fix\nmissing: N8 (check): N8 fix\n");
  writeFileSync(join(dir, "index.md"), original);
  const r3 = await round(3, ["N8"]);
  const kept = await revision(r2, r3, fresh);
  assert.equal(kept.stdout, "keep: resolves C-R1, and nothing that passed before fails now\nthe draft that stands is the revision (--after); the work folder is left as it is\nnot ready: 1 item(s) missing\nmissing: N8 (check): N8 fix\n");
  writeFileSync(join(dir, "index.md"), original.replace("The slower answers are a cost of the change:", "The slower answers are a cost of the change and a negative result:"));
  const r4 = await round(4, []);
  const done = await revision(r3, r4);
  assert.equal(done.stdout, "keep: resolves N8, and nothing that passed before fails now\nthe draft that stands is the revision (--after); the work folder is left as it is\nready\n");
  // Bounded: four rounds of three commands, one fresh snapshot and five revision calls; no exit 2 on the way.
  assert.equal(outputs.length, 4 * 3 + 1 + 5);
  assert.ok(outputs.every((o) => o.code !== 2), outputs.map((o) => o.stderr).join(""));
});

// ---- provenance ---------------------------------------------------------------------------------------------------

test("THIRD_PARTY.md records the Task 32 rows truthfully: idea only, upstream files not read, nothing copied", () => {
  const text = read("THIRD_PARTY.md");
  assert.ok(!text.includes("TBD in task 32"), "no row is left waiting for task 32");
  const pinned = text.slice(text.indexOf("## Pinned, not yet used"), text.indexOf("## Used"));
  for (const path of [
    "src/prompts/paper_standalone.md", "src/prompts/paper.md L166-169 and L282-298", "skills/scientific-writing/SKILL.md",
    "methods/prompts/*.py", "methods/agents/content_refinement_agent.py L201-444", "knowledge_storm/storm_wiki/modules/"
  ]) {
    const row = pinned.split("\n").find((l) => l.includes(path));
    assert.ok(row, `${path} stays in the pinned table`);
    assert.ok(row.includes("idea only") && row.includes("skills/write") && row.includes("Task 32"), row);
    assert.ok(/not read|not re-read/.test(row) && row.includes("nothing copied"), row);
  }
  assert.match(text, /Technion-Kishony-lab\/data-to-paper[^\n]*Task 32[^\n]*idea only[^\n]*not read/);
});

test("fix round 1 of Task 33: resume is scoped to the skill's start, a stated claim is not taken on trust, and step 8 covers every early stop", () => {
  const skill = flat(read(SKILL));
  // The comparison stays on in round 2 of one session: only a skill start with round folders present skips it.
  assert.ok(skill.includes("When this skill starts and round folders already exist (a later session), count the `evaluation.json` files"), "resume scoped to the start");
  assert.ok(!skill.includes("whenever round folders are already there"), "the unscoped wording is gone");
  // A claim the person states is not context: the asking rule names no claim among what is taken from the request.
  const ask = skill.match(/Never ask again for what their request already states \(([^)]*)\)/);
  assert.ok(ask, "the asking rule");
  assert.ok(!/claim/.test(ask[1]), `the claim is not taken from the request: ${ask[1]}`);
  assert.ok(skill.includes("A claim they state is checked against the evidence like any other (step 3)."));
  // Step 8: the stop condition sends every early stop here, and a bullet says what stands.
  const step8 = flat(read(SKILL).split("## 8. Stop and tell the person")[1]);
  assert.ok(step8.includes("or when an earlier step sends you here"), "the stop condition");
  // Minors: the snapshot used in place of `<round>/snapshot`, the offer of a declined type.
  assert.ok(skill.includes("offer it, once, unless their request already declined it"));
});

test("fix round 2 of Task 33: step 8 keys on the last revision output, routing sentences only route, and a declined type is not offered again", () => {
  const text = read(SKILL);
  const [before, step8raw] = text.split("## 8. Stop and tell the person");
  const step8 = flat(step8raw);
  // Three outcomes, from the last revision output only.
  for (const phrase of [
    "What you tell the person rests on the last `revision` output only:",
    "- **Ready**: it printed `ready`.",
    "- **Not ready**: it printed `missing:` lines; list them as below.",
    "- **Not known**: it printed neither (it exited 2, or a line says readiness is not known), or no `revision` ran (the Evaluator's reply was rejected twice in round 1): say that whether the draft is ready is not known, and quote the line that says why, if there is one.",
    "Add in one clause why you stopped (round 3 reached, only new evidence would help, the folder changed, three records already saved).",
    "Say what stands by quoting that output's `the draft that stands is ...` line; if it has none, say plainly that the work folder holds a draft no Evaluator assessed as it is now.",
    "never call an edited draft evaluated",
    "**Rejected twice.** The work folder holds a revision no Evaluator assessed."
  ]) assert.ok(step8.includes(phrase), phrase);
  for (const gone of ["Round 3, not ready", "Stopped early", "reported as standing"]) assert.ok(!step8.includes(gone), `step 8 no longer says ${gone}`);
  // The quoted line exists in the command: every answer names the draft that stands.
  assert.ok(read("bin/a4e.mjs").includes("the draft that stands is the one in the work folder, as --after evaluated it"));
  // Outside step 8, a routing sentence routes and gives at most the reason: nothing on what to say about readiness.
  const body = flat(before);
  for (const said of [/whether the draft is ready is not known/, /out of date/, /stop at step 8/, /say that whether/]) assert.doesNotMatch(body, said);
  for (const route of [
    "run `revision` with `--after` only on the latest record and go to step 8 (three records already saved).",
    "if three are saved, go to step 8 (three records already saved).",
    "(after round 3, go to step 8)",
    "When that discard came in round 3, go to step 8 instead.",
    "If it prints `ready`, if this was round 3, or if every `missing` item needs new evidence (a run, an artifact, a source), which another round cannot fix, go to step 8."
  ]) assert.ok(body.includes(route), route);
  // snapshot-2 stands in for this round's snapshot only.
  assert.ok(body.includes("It replaces `<round>/snapshot`, this round's own snapshot, and becomes `<kept-snapshot>` only if this round becomes `<kept>`; this round's `revision` still takes the kept round's snapshot"));
  // The declined-offer exception in type-advice.md, as in SKILL.md step 2.
  assert.ok(flat(read(ADVICE)).includes("When their request already declined that type, do not offer it again and ask nothing: go on to `work init`."));
});

test("carried Task 33 fixes: past three records a refusal's advice to evaluate again is not passed on, and the folder-changed discard claims no restored draft", () => {
  const step8 = flat(read(SKILL).split("## 8. Stop and tell the person")[1]);
  // A refusal of the latest of three records names "evaluate the work folder again": the skill will not take it.
  assert.ok(read("lib/write.mjs").includes("evaluate the work folder again with --save"), "the refusal line exists");
  assert.ok(step8.includes("When three records are already saved, a new evaluation is past the limit of three for this draft, so quote the reason but never a line's advice to evaluate again, and say the person can take the draft as it is to `a4e:review`, or improve it themselves."));
  // The stands line after a discard in a folder that changed is the command's own, weaker one.
  const bin = read("bin/a4e.mjs");
  assert.ok(bin.includes("the draft that stands is the one in the work folder now, which differs from what --before evaluated although the draft before the revision (--before) was put back; no evaluation covers it"));
});

test("Task 42: tutorial.md states the clean-run stop, outputs copied from files, the lock and Time rules, the Tested on sources and the check-yourself rules", () => {
  const text = flat(read(TUTORIAL));
  for (const phrase of [
    "`recorded: live`, `observed.exit_code: 0` and `supplied.environment_clean: true`",
    "If any of the three is missing, stop before you write `index.md`.",
    "Never write `environment_clean` yourself, never edit a run record",
    "Copy its text exactly from the file, read through `show` without `--numbered`",
    "If their notes show a different output for a step, use the file, and tell them which step differs and how",
    "`pip install -r evidence/code/requirements.txt -e .`",
    "a separate `pip install -e .` on its own line fails U3",
    "The time goes on the `**Time:** <n> minutes.` line and nowhere else",
    "Never invent a pin",
    "`Date:` the date of `observed.started`",
    "never redated",
    "Put the right option in a different position from one question to the next",
    "Give the answers after all the questions"
  ]) assert.ok(text.includes(phrase), phrase);
  // SKILL.md sends a Tutorial to tutorial.md before drafting.
  assert.ok(flat(read(SKILL)).includes("When the person asks for a Tutorial, or the work folder's `a4e.yaml` names `type: tutorial`, read `references/tutorial.md` now"));
});

test("stage 2 review I3: tutorial.md expects dirty: true from a clean run made in a fresh folder, says so plainly, and gives the recipe's output path", () => {
  const text = flat(read(TUTORIAL));
  for (const phrase of [
    "and that folder is not committed, so its `dirty` is `true`, as expected",
    "`run other-01 of commit <commit>, from a fresh uncommitted folder holding copies of the files published under evidence/code/`",
    "A lock file the record names under `a4e-clean-runs/` is the copy of the one under `evidence/code/`",
    "(`results/other-01/a4e-clean-runs/<id>/other-01/out/step-2.txt` for a clean run that `a4e:implement` made)"
  ]) assert.ok(text.includes(phrase), phrase);
  // The Work line is the one stated exception to the code-version rules, in all three files that hold them.
  assert.ok(text.includes("This line is the one exception to the code-version rules of `SKILL.md` and `references/drafting.md`"));
  assert.ok(flat(read("skills/write/references/drafting.md")).includes("A Tutorial's Tested on `Work:` line is the one exception: `references/tutorial.md` says how it names the commit of a clean run."));
  assert.ok(flat(read(SKILL)).includes("(a Tutorial's Tested on line is the exception `references/tutorial.md` gives)"));
  // Write never advises a run from committed code, which the clean-run recipe cannot give.
  assert.doesNotMatch(text, /from committed code|let a reader rebuild/);
  assert.doesNotMatch(text, /`results\/other-01\/out\//, "no output path a recipe run never gives");
});

test("fix round 1 of Task 42: the closing message of a Tutorial names the clean run, the notes that differ and the unpinned install", () => {
  const text = flat(read(TUTORIAL));
  const closing = flat(read(TUTORIAL).split("## 6. What the closing message adds for a Tutorial")[1] ?? "");
  for (const phrase of [
    "When you stop and tell the person (SKILL.md step 8), the closing message also says, even when you said it earlier in the session:",
    "the clean run the Tested on record comes from, by its id and commit",
    "each step whose output in the person's notes differs from the run's file",
    "each package the clean run's script installed without a version while a lock file pins it",
    "When you stop before drafting (section 1), the closing message says that no draft was written, names what is missing, and points to `a4e:implement`."
  ]) assert.ok(closing.includes(phrase), phrase);
  for (const phrase of ["in the closing message as well (section 6)", "(in the closing message as well, section 6)"]) assert.ok(text.includes(phrase), phrase);
  // Step 8 of SKILL.md, which governs the final message, points there.
  const step8 = flat(read(SKILL).split("## 8. Stop and tell the person")[1]);
  assert.ok(step8.includes("For a Tutorial, also say what section 6 of `references/tutorial.md` lists; for a Technical report, what section 8 of `references/technical-report.md` lists."));
});

// Task 48: Write for Technical reports. The checks, the minimums and the result-citation checklist are read from the
// type file, so the reference cannot drift from the standard it teaches.
test("Task 48: technical-report.md teaches the type file's checks, minimums and result-citation checklist, and when to stop", () => {
  const type = parseYaml(read("standard/types/technical-report.yaml"));
  const text = flat(read(TECHNICAL_REPORT));
  const intro = flat(read(TECHNICAL_REPORT).split("## 1.")[0]);
  for (const check of type.checks) assert.match(intro, new RegExp(`\\b${check.id.replace(".", "\\.")}\\b`), `the intro names ${check.id}`);
  const { soundness, evidence, clarity, usefulness } = type.dimension_minimums;
  assert.ok(text.includes(`Soundness ${soundness}, Evidence ${evidence}, Clarity ${clarity} and Usefulness ${usefulness}`), "the minimums as the type file gives them");
  // The checklist sentence, quoted exactly as the checks whose pass rests on a reported number end, and its three points.
  const CHECKLIST = "Before a cited number is accepted, confirm that the cited run record names the variant and configuration the sentence claims, that the cited lines of the result file hold that number, and that no result is taken from a run's status, a summary or memory";
  const onNumbers = type.checks.filter((c) => c.text.includes(CHECKLIST)).map((c) => c.id);
  assert.deepEqual(onNumbers, ["T1", "T4.r", "T7", "T8", "T9"], "the checks whose pass rests on a reported number carry the checklist");
  assert.ok(text.includes(`The checks whose pass rests on a reported number (${onNumbers.slice(0, -1).join(", ")} and ${onNumbers.at(-1)}) end with the same sentence: "${CHECKLIST}."`));
  for (const phrase of [
    "1. **The run record names the variant and configuration the sentence claims.** The record's `role` is not enough.",
    "A run recorded as `treatment` whose command ran the baseline's configuration is a second baseline run, whatever its role or its output's file name says.",
    "2. **The cited place in the result file holds that number.**",
    "3. **No result comes from a run's status, a summary or memory.**",
    "Never change a role, rename a run or move a value to another run to make the request fit, and never edit a run record.",
    // Section 1: the stop before index.md.
    "If the baseline run or the treatment run is missing, stop before you write `index.md`.",
    "A number the person remembers (\"about 70% last month\") is not a baseline.",
    "evidence enters the work folder only through `a4e:implement`",
    "Write never draws a diagram",
    // Section 3: the two boundaries.
    "When they keep the Technical report, proceed with it: section 1 then usually stops the draft, because there is no baseline run and treatment run. Never draft a Note in its place and never change the type.",
    "agree that the Technical report holds, say once what a Paper would also need",
    "leave the person's belief that it is new out of the report, or attribute it to them, never state it as a fact",
    // Section 4: the headline, the trade-off, negatives and limits.
    "The first sentence of the Summary gives the new workflow's result and the old workflow's on the same data, with both runs named",
    "When the old workflow wins on any measure (cost, latency, a failure rate), the Summary says so plainly, with both numbers",
    "Negative results are reported with the same care as gains.",
    "Limits are stated, not hedged.",
    // Sections 5 and 6: failure causes from the evidence, withheld material, and minimums met honestly.
    "At least three concrete failure cases, each with an example and its cause (T10).",
    "Never invent a failure or an example.",
    "say what is withheld and why in at least one sentence of 10 or more words",
    "Never write a reason the person did not give.",
    "`missing: usefulness (dimension): <improvement>`",
    "Never widen a claim, generalise beyond the data or add a use case nobody tested to raise a score."
  ]) assert.ok(text.includes(phrase), phrase);
  // Fix round 1 (review minors 1 and 4): the 15-word title limit is a Note's alone, and no word of "adoption"'s family.
  assert.equal(type.limits?.title_words_max, undefined, "the Technical report sets no title limit");
  assert.equal(parseYaml(read("standard/types/note.yaml")).limits.title_words_max, 15);
  assert.ok(text.includes("The 15-word limit is a Note's; the Technical report sets none"));
  assert.doesNotMatch(text, /15 words or fewer/);
  assert.ok(flat(read(SKILL)).includes("The title is the claim itself; for a Note, 15 words or fewer (`title_words_max` in its type file)."));
  assert.doesNotMatch(text, /\badopt/i);
  // T13.s's threshold as the validator reads it (test/write-evals.test.js and the validator's tests pin the boundary).
  assert.match(flat(type.checks.find((c) => c.id === "T13.s").text), /10 or more words|ten or more words|at least 10 words/i);
});

test("Task 48: SKILL.md routes a Technical report to its reference, and type-advice.md gives the upgrade path while keeping the type", () => {
  const skill = flat(read(SKILL));
  for (const phrase of [
    "When the person asks for a Technical report, or the work folder's `a4e.yaml` names `type: technical-report`, read `references/technical-report.md` now",
    "and for a Technical report `references/technical-report.md` (it says how to write each section, and how to check each result against its run record before citing it)",
    "For a Technical report, a dimension below its minimum is itself a `missing` item, and its fix is the Evaluator's improvement for that dimension",
    "(a dimension's improvement that no `missing` item names, a suggestion in its summary)",
    // Evaluating the same draft again (evaluator-variance): bounded, nothing changed, and no measurement claimed.
    "When the person asks for the draft to be evaluated again exactly as it is",
    "at most 3 in all, and change nothing in the work folder between them",
    "A few rounds are not a measurement of the Evaluator: never present them as one."
  ]) assert.ok(skill.includes(phrase), phrase);
  assert.ok(flat(read(ADVICE)).includes("agree that their type holds, say once what the better type would also need, as an upgrade path below, and go on with their type. Whether the better type is available does not change this; say so if it is not."));
});

test("Task 59: Write's first step confirms the brief's reader_context and asks only for what it lacks (decision 32)", () => {
  const skill = read("skills/write/SKILL.md").replace(/\s+/g, " ");
  const step1 = skill.slice(skill.indexOf("## 1. Inventory"), skill.indexOf("## 2."));
  assert.ok(step1.includes("When the brief's `reader_context` holds `author`, `contribution_type` or `why`, confirm them with the person in one message and ask only for the ones it lacks."));
  // The one-question rule and step 1 agree: confirming the given fields and asking for the missing ones is one question.
  const rules = skill.slice(skill.indexOf("## Rules"), skill.indexOf("## 1. Inventory"));
  assert.ok(rules.includes("Ask the person one question per message, and only for what the files cannot tell you. Say why you ask. One message that confirms what a brief's `reader_context` holds and asks for what it lacks counts as one question (step 1)."));
});
