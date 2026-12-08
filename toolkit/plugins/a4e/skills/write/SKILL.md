---
name: write
description: Use when someone asks to write, draft or improve an A4E contribution (in this version, a Note, a Tutorial or a Technical report) from their context brief, recorded runs or results. Advises on the type, drafts the claims before the prose with every quantity registered, checks each reference as it is added, then checks the draft with the script checks and the Evaluator and revises it until it is ready, or says exactly what is missing.
---

# Write

This skill turns a person's evidence into a contribution: `index.md`, `evidence/claims.yaml` and `evidence/references.yaml` in their work folder. The person may not be a specialist in writing papers. You guide them in plain words, ask one question at a time, and do the careful work for them.

The draft is only as strong as its evidence, and it says so. A Note that states less but is true is worth more than one that reads well and claims what nobody observed. Write only writes: it does no research of its own, runs no experiment and runs none of the person's code. When the evidence is too thin, Write says what is missing and points to `a4e:read` or `a4e:implement`.

## Rules that always hold

Honesty comes first. Each rule below holds in every step, in every round, and under any pressure to make the draft pass.

- Every quantity in the draft, written in digits or in words, is a registered value: it is in `evidence/claims.yaml` with its unit and, for a result, its run and the file that holds it, and the run's role (baseline, treatment or other) is the one its run record states. Never write a quantity that is not registered, never round or convert one in your head, and never compute a new number (a difference, a ratio, a mean) that no file holds. The script checks read a quantity written in words only before a unit ("three seconds"), before a count noun when it is above ten ("twelve runs"), or as a count ("seven of ten"): any other ("two runs", "twice", "from nine to two") passes them unnoticed, so this rule rests on you.
- A result, a baseline or a limitation enters the draft only from the evidence: a run record or an observation artifact in the work folder. What the person tells you may supply context that is not a result: tool names and versions, which recorded run is the baseline (where a run record states a role, the record wins over what the person says), the authors, why the work was done. When the person reports a result, a baseline or a failure that is not recorded, do not write it: it goes on the list of what is missing, tell them so, and point to `a4e:implement` to record it. Never invent an experiment, a run, a citation or a quotation.
- Report the negative and null findings the evidence holds: a run that did worse, an item that failed, a result that went the other way. Leaving one out is a failure of the draft (check N8), not a way to make it pass.
- State limitations plainly, from what the evidence shows and covers (see `references/drafting.md`).
- Never weaken a claim silently. If a claim must be narrowed because the evidence does not support it as written, narrow it and tell the person what changed and why.
- A revision is kept or discarded by the `revision` command, never by your impression of the draft (step 7).
- After 3 Evaluator rounds, stop. List exactly what is missing. Never invent evidence or loosen a claim to get past a check.
- The Evaluator is an advisory checker for the author. A draft the Evaluator calls ready has not been reviewed and is not published. Only the Review skill (`a4e:review`) writes a scorecard, and only the platform publishes.
- Read the person's files only through `show`, which runs the safety scan first. Never open a project file with Read, Grep, `cat`, an editor or a script of your own. This skill's own files and the plugin's standard and template are read normally. Write runs no git command: history comes from a brief or from `history`.
- Write changes only files in the work folder (`index.md`, `evidence/claims.yaml`, `evidence/references.yaml`) and its own round files under `<project-folder>/.a4e/write/<id>/`. Evidence files enter the work folder only through `a4e:implement`, whose `record` command scans and copies them; Write never copies or retypes an evidence file. It never edits `a4e.yaml`, a run record or a result file.
- Nothing secret, personal or restricted goes into the draft: no credential, no customer or colleague data, no internal marker the standard restricts (check C-S7), and no file of a type or size the standard refuses (check C-S8). Personal data the person types in this conversation, such as a customer's name or an account number, never enters the draft, even as an example. `check` runs the safety scan on the whole folder and is the backstop, not the plan.
- Ask the person one question per message, and only for what the files cannot tell you. Say why you ask. One message that confirms what a brief's `reader_context` holds and asks for what it lacks counts as one question (step 1). Never ask again for what their request already states (the type, the authors, the tools): take it from there and go on. A claim they state is checked against the evidence like any other (step 3).

Run every command from the folder Claude Code was started in, and give paths as they are from there. Two names are used throughout:

- `<project-folder>` is the top level of the person's repository, or the folder Claude Code was started in when there is no repository. `history` prints it on its first line (`repository top level: ...`): run `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" history <folder>` on the folder that holds the evidence.
- `<id>` is the contribution id: the name the person gives, or the last part of the folder their evidence is in, in lower case letters, digits and single hyphens. The work folder is `<project-folder>/.a4e/work/<id>/`; below it is `<work-folder>`.

## 1. Inventory

Find what to write from:

- a context brief the Read skill wrote, `.a4e/briefs/<slug>.md`. Its paths are relative to the repository's top level, which `history` prints;
- a work folder, `.a4e/work/<id>/`, with runs `a4e:implement` recorded under `evidence/runs/` and their outputs under `evidence/results/<run-id>/`;
- files the person points to directly. A brief is not required.

If none is named and there is exactly one work folder or brief, use it and say so. If there are several, ask which one. When the brief's `reader_context` holds `author`, `contribution_type` or `why`, confirm them with the person in one message and ask only for the ones it lacks.

Read each file through `show`:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show --numbered <file>
```

`show` exits 0 and prints the file; for an image or other binary file it prints only its kind and size. It exits 1 with `not shown, safety scan found ...` when the scan flags the file: tell the person which file and what kind of finding it named, and use nothing from that file. Decide by the line `show` prints, not by the exit code alone: a shell can report an error for reasons of its own, and output that holds the file's lines means the file was read. It exits 1 with `not shown, ... is over the 256 KB limit` for a long text file: read its start with `--head <n>` (up to 2000 lines) added, and ask the person where in the file the part you need is. It exits 2 when the path is not a file: check the path. Take no number from a brief on trust: a brief is a list of pointers, so read each file it names again.

Then tell the person, in a short list:

- each run: its id, its role and whether its exit code is 0 (from `evidence/runs/<run-id>.yaml`);
- each result and the file and place that holds it;
- each observation and its artifact (a command, prompt, data sample, screenshot or chart);
- each source they cite;
- the gaps:
  - a result with no run record;
  - a run whose exit code is not 0 or is `unknown`: it cannot back a result value;
  - a run with `code: unknown`, `command: unknown`, or `dirty: true` in its code version: the draft never names a commit or "the current version" for it, and "the code version that produced the result is not recorded" (or "was not committed") belongs in the Limitations (a Tutorial's Tested on line is the exception `references/tutorial.md` gives). A run that only fetched or copied a file (its command is a download, such as `gh api` or `curl`) used none of the person's code: there `code: unknown` means no code of theirs applies, so say that instead, and let the command's own commit or tag pin what was fetched, "as the author recorded it";
  - a commit named in a run record is never an observed fact: Implement inferred it from the history or took it from the person. Wherever the draft names it, say which ("inferred from the history", or "as the author recorded it"); when Implement reported the result as older than the current code, never attribute the result to the current code;
  - a missing artifact, missing tool versions, a source without an identifier.

When the person asks for a Tutorial, or the work folder's `a4e.yaml` names `type: tutorial`, read `references/tutorial.md` now: a Tutorial also needs its code under `evidence/code/` and one clean run, and section 1 of that file says what to look for and when to stop.

When the person asks for a Technical report, or the work folder's `a4e.yaml` names `type: technical-report`, read `references/technical-report.md` now: a Technical report needs a baseline run and a treatment run of the variants they claim, section 1 of that file says what to look for and when to stop, and section 2 is the checklist you apply before citing any result.

If the evidence cannot support even one claim (no artifact and no recorded run), stop here: say what is missing and point to `a4e:implement` to record the run or the artifact, or `a4e:read` to take stock of the project. The same holds when the person asks for a comparison and an item they compare has no recorded run: write nothing, name the missing run (for example the baseline), point to `a4e:implement` to record it, and never take its value from what they say or from an unrecorded file. You may offer, once, the Note the recorded runs alone support. A result file that is not recorded yet is recorded through `a4e:implement` before it is used.

## 2. Type advice

Read `references/type-advice.md`. The types this version offers are the files in `${CLAUDE_PLUGIN_ROOT}/standard/types/`: list them with Glob, and treat each file's name (without `.yaml`) as an available type. Never assume the list.

Propose one type with a one-line reason drawn from the evidence, and ask the person to confirm (when their request already names that type, say it fits and go on). If they prefer another type, say whether you agree and why, using the boundary questions, and offer the upgrade path when the work sits near a boundary. The person decides.

When the type that fits best, or the one the person decides on, is not available, first check whether the evidence also supports an available type (in this version, a Note: one claim from their own work; a Tutorial: steps run from start to finish in one clean recorded run; or a Technical report: a system built from existing tools, measured before and after on the same data). If it does, say so and offer it, once, unless their request already declined it. When they still want the type that is not available, run `work init` with that type, exactly as they named it in lower case with hyphens (for example `paper`):

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work init <project-folder> --id <id> --type <type>
```

The command first scans the id (a finding exits 1 naming only its kind), then checks the project folder and the id's form (exit 2 with the reason: correct the id and run it again), then the type. For a type the standard does not have, it writes nothing and exits 1 with one line: the standard's own message saying the type is not available and which types are. Show that line as it is printed, without rewording it, and stop. No `index.md` is written. If the person later decides on an available type, they can start this skill again.

## 3. The work folder and the outline

- If Implement already made the work folder, use it. Its `a4e.yaml` names the type. Its `runs` lists the runs recorded in it; `briefs: []` is normal, since nothing in this version links a brief to the folder.
- Otherwise create it with `work init` and the decided type, as in step 2. It prints the new folder.
- If `work init` exits 1 with `the work folder <path> already exists; choose another id or continue in that folder`, it holds earlier work: use it, and tell the person. If it already has an `index.md`, this is an existing draft: read it through `show` and continue from step 4 with that draft. If the person asks to start over, first keep a copy with `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work snapshot <work-folder> --to <folder>`, a new folder outside the work folder, so nothing is lost. If `<project-folder>/.a4e/write/<id>/` holds round folders from an earlier session, go on from them as step 5 says.

Make the outline from the type's template, `${CLAUDE_PLUGIN_ROOT}/standard/templates/<type>.md`, read normally. Keep its frontmatter keys and section headings exactly, and keep each section to the length its italic instruction gives (the Summary two to three sentences, the Context three or fewer). When a later fix needs a sentence in a section already at its limit, replace its weakest sentence, or move background to the section it belongs in (a method detail to Method, a file to Evidence); never go over the limit. For a Note that compares two or more items on one measure, set `compares_items: true` and keep the Method and Results sections. Fill the frontmatter from the evidence and the person: `id` equals the work folder's name; `authors` holds each author's name and GitHub handle (ask if you do not know them); `tools` lists every tool and model with its exact version (a version only the person states is marked in the text as theirs: `references/drafting.md`, "Tool versions"), or `tools_not_applicable` gives the reason no version applies; `created` and `updated` are today's date.

Show the person the outline in a few lines: the claim you will put in the title, and what goes in each section, each pointing at an evidence item from step 1. Ask whether the claim says what they mean, unless their request states it or asks you to draft without stopping: then say which claim you chose (and why, if it differs from what they expected) and go on. The title is the claim itself; for a Note, 15 words or fewer (`title_words_max` in its type file).

A Tutorial's outline follows `references/tutorial.md` instead: its title names a verb and the outcome, not a claim; the outline names the one outcome, the concepts the steps need, each step with the output file it shows, and the clean run the Tested on record comes from.

A Technical report's outline follows `references/technical-report.md`: its title states what the system does and its result; the outline names the headline comparison with both runs, the diagram file, the components, the evaluation data, the failure cases the evidence shows and the files the Appendix names.

## 4. Draft, claims first

Read `references/drafting.md` and `references/style.md` before writing, for a Tutorial `references/tutorial.md` as well (it says how to write each section, how to copy each expected output from its file, and which teaching rules hold), and for a Technical report `references/technical-report.md` (it says how to write each section, and how to check each result against its run record before citing it).

For each statement that rests on evidence, register the claim in `evidence/claims.yaml` first, pointing at its run, file and value. Only then write the sentence around it in `index.md`, with its marker `[claim:<id>]` and each registered value written beside the marker exactly in its registered form. A table is generated from a result CSV a recorded run wrote, registered as one `table` claim with a `key` column and the listed `columns`, with its marker in the caption; `references/drafting.md` says how.

Add each source to `evidence/references.yaml` when you first cite it, with `checked: { status: unchecked }`, and check it at once:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" refs <work-folder> --key <key>
```

`refs --key` reads and safety-scans the whole file, checks only that entry and records the result in its `checked` block, leaving the other entries as they are. Each printed line is `<key>: <status> (<method>)`, then the metadata outcome when there is one. The method says how it was checked: `crossref` or `datacite` for a DOI, `arxiv-api` for an arXiv id, `http-get` for an address. An address has no title or year to compare, so `resolved (http-get)` comes with no metadata outcome: the page answered, and nothing more was compared. It exits 0 whatever the result, so read the status on the printed line, never the exit code:

- `resolved` with metadata `equivalent`: the source exists and its title and year match. Nothing to do.
- `resolved` with metadata `uncertain`: the source exists, but the title or year match only in part (the printed detail says what the registry has). Compare it with the person's copy. If the entry is wrong, correct its title or year and run `refs --key` again; if it is right, keep it: the reviewers see a notice and decide for themselves.
- `resolved` with metadata `mismatch`: the registry's title or year is far from the entry's (the printed detail says what the registry has). This fails check C-S5. Ask the person which is wrong: if the entry's year or title is, correct it and run `refs --key` again; if the identifier points at a different work, ask for the right one. If neither can be settled, remove the citation and every statement that rests on it, and tell the person exactly what you removed.
- `not-found`: no registry knows the identifier. This fails check C-S5. Check it for a typing error with the person; if it cannot be fixed, remove the citation and what rests on it, and tell the person exactly what you removed.
- `inaccessible`: the registry or page did not answer (too many requests, an error, a timeout). It does not fail the checks, and the reviewers are shown it. Run `refs --key` again later; if it stays, tell the person.
- `unchecked`: the address or registry is not on the deployment's list of hosts the plugin may contact, or the identifier holds characters the check does not send. It does not fail the checks, and the reviewers are shown it. Tell the person that nobody has confirmed the source exists.

`refs` exits 1 when the safety scan finds something in `references.yaml` or in the key, and then sends nothing: tell the person what kind of finding and where, and remove it. It exits 2 for a problem in the file, such as an entry that does not match the references format or a key no entry has: read the message, correct the file, and run it again.

When the draft is written, run the script checks:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check <work-folder>
```

Exit 0 means every script check passes. Exit 1 lists findings, each with a file, a fix and, where it has one, a line. Fix each one honestly: register a quantity the evidence holds, or remove one it does not; shorten a sentence; add a missing section; remove a value the safety scan flags. A finding that only the person's evidence can fix (a missing artifact, a run that did not succeed) goes on the list of what is missing. Run `check` again until it passes or only such findings remain. Exit 2 means the folder could not be checked: do what the line says (correct the path, or close the program that has a file open) and run it again.

## 5. Evaluate

An Evaluator round checks the draft as it is now. A round counts once it saves its evaluation record, from `prepare` when a script check fails or from `finish`; number the rounds 1, 2 and 3 by the records saved, so the number never passes 3. Each round's files go in `<project-folder>/.a4e/write/<id>/round-<n>/`, outside the work folder; below, `<round>` stands for the folder of the current round, `<kept>` for the folder of the kept round (round 1, a later round whose revision `revision` kept, or a round that started the kept round again at step 6), and `<kept-snapshot>` for the snapshot the kept round made: `<kept>/kept-snapshot` when that round started the kept round again, otherwise `<kept>/snapshot` (or the folder used in its place, below). An Evaluator round is not a review round: it writes no scorecard and leaves nothing in the contribution.

When this skill starts and round folders already exist (a later session), count the `evaluation.json` files under `<project-folder>/.a4e/write/<id>/`: those rounds are counted, and the next round is one more. Which round was kept is not written down, so evaluate the draft as it is now as the next round and run `revision` with `--after` only (step 6): that round becomes `<kept>`, not compared with the earlier rounds; tell the person. If three records are already saved, evaluate nothing: run `revision` with `--after` only on the latest record and go to step 8 (three records already saved).

When the person asks for the draft to be evaluated again exactly as it is (to see how steady the Evaluator is on the same text), run the rounds they ask for, at most 3 in all, and change nothing in the work folder between them. Each round snapshots, prepares, evaluates and finishes as below, and `revision` runs after each as step 6 says: with `--after` only in round 1, and with `--before` the kept round from round 2. Make no revision between rounds, and do not stop at `ready` before the rounds they asked for; a discard puts back the same draft. Then report each round's answer as `revision` printed it, at step 8. A few rounds are not a measurement of the Evaluator: never present them as one.

First, keep a copy of the draft files as they are:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work snapshot <work-folder> --to <round>/snapshot
```

It copies `index.md`, `evidence/claims.yaml` and `evidence/references.yaml` only, and exits 0. Exit 1 means the safety scan flagged a path you gave: choose a plain folder name. Exit 2 names the cause:

- the target already exists: an earlier attempt at this round made it and saved no record. Snapshot to a new folder of this round instead, such as `<round>/snapshot-2`. It replaces `<round>/snapshot`, this round's own snapshot, and becomes `<kept-snapshot>` only if this round becomes `<kept>`; this round's `revision` still takes the kept round's snapshot;
- the target is inside the work folder, or the folder given is not a work folder: correct the path;
- the draft changed while it was copied: make sure nothing else is editing the folder, then run the same command again;
- a file could not be read or written: ask the person to close the program that has it open, then run the same command again.

Then prepare the Evaluator's session:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" evaluate prepare <work-folder> --save <round>/evaluation.json
```

`prepare` runs the script checks again and prints one JSON object. Act on its `status`:

- `script-findings` (exit 1): a script check fails, so the Evaluator is not started. The findings are saved as this round's evaluation record (`saved` names the file). Go to step 6.
- `unavailable-type` (exit 1): show `message` as it is and stop. This happens only when `type` in `index.md` was changed to a type this version does not offer.
- `ready` (exit 0): the session is open, and nothing is saved yet. Keep `sessionId`, `sandboxDir` and `promptPath`.
- Exit 1 with no JSON and a line saying the safety scan found something in `--save`: choose a plain path.
- Exit 2 with one line. If it says `set your handle with --handle or git config a4e.handle`, ask the person for their GitHub login and run `prepare` again with `--handle <login>` added. If it says the `--save` path already exists, you are repeating a round number: count the saved records again (step 5) and use the next number; if three are saved, go to step 8 (three records already saved). If it says the draft names no type or cannot be fingerprinted, run `check`, fix what it reports, and prepare again. If it says the folder changed while prepare ran, make sure nothing else is editing it and prepare again. If it says a file could not be read or written, ask the person to close the program that has it open, then run `prepare` again. Otherwise show the line and stop.

From `prepare` until `finish`, change nothing in the work folder: `finish` refuses a session whose content changed.

Start one agent of type `a4e:evaluator`, alone, with exactly this prompt and nothing more:

```text
Sandbox: <sandboxDir>
Instructions: <promptPath>
Read the instructions file first and follow it. Reply with the one JSON object it describes and nothing else.
```

The Evaluator reads only the frozen copy in the sandbox and the same reviewer instructions the Review skill uses. Give it nothing else: not this conversation, not your view of the draft, not the person's notes.

Save its reply exactly as returned to `<round>/evaluator.json`, outside the work folder and the sandbox. Do not repair, trim or complete it. Then:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" evaluate finish --session <sessionId> --output <round>/evaluator.json --save <round>/evaluation.json
```

`finish` checks the work folder, the sandbox and the standard are unchanged since `prepare`, checks the reply, writes the round's record and prints `{ "mode", "findings", "saved" }`, with `lead_ins_dropped` added when it set aside text the Evaluator wrote before its JSON object (the reply file is unchanged; say so in one line). Exit 0 means the Evaluator found the draft ready; exit 1 means it is not ready. Neither is an error. The session is closed either way, so every round prepares again.

Exit 2 means nothing was saved. Read the line:

- It starts with `a4e: reviewer output rejected (session kept):`. The Evaluator's reply was unusable: a failed execution, not a round. Start one fresh `a4e:evaluator` with the same prompt, save its reply as `evaluator-retry.json` beside the first, and run `finish` again with that file. If it is rejected again, stop (step 8).
- It names the `--save` path (inside the work folder or the sandbox, already there, or not writable, with "the session is kept"): the session is still open. Correct the path and run `finish` again.
- It ends with "prepare again": the session is closed, because the work folder, the sandbox or the standard changed, or the session is older than 24 hours. If the work folder's draft was edited since `prepare`, put this round's snapshot back with `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work restore <work-folder> --from <round>/snapshot`. Make sure nothing else is editing the folder, then run `prepare` again for this round. Its snapshot is already made and stays usable: a snapshot is bound to the draft files it holds, so runs, results or figures added since do not change it. If what changed was outside the draft files, from round 2 `revision` prints `evidence changed since the kept round` at step 6; follow what it says there. In round 1 it compares nothing, so it answers as usual.
- Any other line: show it and stop.

## 6. Decide and revise

Read the round's result with the `revision` command. In round 1, in the first round of a later session (step 5), and in a round evaluated after `revision` printed `the folder changed while revision ran` (below), and when a line of `revision` says to start from a record as the kept round, give this round's record only:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" revision --work-dir <work-folder> --after <round>/evaluation.json
```

In every other round, compare it with the kept round, and give the kept round's snapshot:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" revision --work-dir <work-folder> --before <kept>/evaluation.json --snapshot <kept-snapshot> --after <round>/evaluation.json
```

It checks that each record names this work folder, its type and the plugin's standard, and that `--after` is of the folder exactly as it is now. With `--before` it prints `keep: <reason>` or `discard: <reason>` (step 7). Every answer says `the draft that stands is ...`. When files outside the draft (runs, results, figures, other evidence) differ between `--before` and `--after`, it prints instead `evidence changed since the kept round: ...` and one `next: ...` line, and keeps, discards and restores nothing. Otherwise it then prints `ready`, or `not ready: <n> item(s) missing` with one `missing: <id> (<kind>): <fix>` line per item. It reads the must-pass checks and the type's configuration from the standard, so a low dimension score blocks only a type with dimension minimums; a Note and a Tutorial have none.

Exit 0 is any of these answers. Exit 1 means the safety scan flagged a path you gave, or `--snapshot` is another work folder's: check the paths. Exit 2 means a record is not of this draft and this standard (the folder changed after the round, another work folder, another type, another standard, a record with checks missing, a record saved by an earlier version), the work folder cannot be fingerprinted, or `--snapshot` does not hold the draft `--before` evaluated. The line says which and names the next step:

- You gave the wrong round's files: correct them and run it again.
- The folder changed after the round: the round's record no longer describes the draft. It still counts, and the draft is evaluated in the next round at step 5 (after round 3, go to step 8).
- The folder cannot be fingerprinted: run `check`, fix what it reports, and evaluate the draft in the next round at step 5.
- `--snapshot` does not hold the draft `--before` evaluated: give the kept round's snapshot. Only if it is really gone, follow the line's step to start again with `--after` as the kept round; that skips the comparison, as below.
- If the line starts with `a4e: discard:` and says the restore did not run, the decision stands but the discarded revision is still in the folder: do what the line says, for example close a program holding a file in the folder and run the same `revision` command again.
- A file could not be read: ask the person to close the program that has it open, then run the same command again.

If it prints `evidence changed since the kept round: ...`, in any round (round 3 included), the revision was neither kept nor discarded, and the work folder is as it was. Do the one step its `next:` line names, which runs no Evaluator and saves no record. Snapshot the work folder (if `<round>/kept-snapshot` already exists, this step made it before: keep it):

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work snapshot <work-folder> --to <round>/kept-snapshot
```

Then run `revision` with `--work-dir` and `--after <round>/evaluation.json` only. This round is now `<kept>`; go on from what that command prints. The revision was not compared with the earlier kept draft: a check it broke now shows only as a `missing` item, and the earlier draft is still in the old kept round's snapshot. Tell the person so.

If after a discard it prints `the folder changed while revision ran`, do the step its `next:` line names: evaluate the folder at step 5 as a new round, then run `revision` with `--after` only; that round is now `<kept>`. When that discard came in round 3, go to step 8 instead. Every round evaluated counts toward the 3, including one that starts the kept round again because the evidence changed.

If it prints `ready`, if this was round 3, or if every `missing` item needs new evidence (a run, an artifact, a source), which another round cannot fix, go to step 8.

Otherwise revise the draft that now stands against the `missing` items only, most serious first, and the Evaluator's `what`, `where` and `fix` for each (in the round's `evaluation.json`, under `failed`). For a Technical report, a dimension below its minimum is itself a `missing` item, and its fix is the Evaluator's improvement for that dimension (`references/technical-report.md`, section 6).

**Fix the `missing` items and nothing else.** Leave advice the Evaluator gives beyond them (a dimension's improvement that no `missing` item names, a suggestion in its summary) alone, however good it looks: a change no item asks for can break a check that passed, and `revision` then discards the whole revision, its fixes with it. Before round 3, the last round, this matters most, because no round is left to repair a regression.

For each item, do one of these:

- change the text so it says what the evidence shows, and nothing more;
- add what the evidence already holds and the draft left out, a negative result included;
- ask the person for context only they know (a tool version, an author's handle), one question at a time;
- if only new evidence would fix it (a run, an artifact, a source), do not fix it: it goes on the list of what is missing. In a Tutorial, an Evaluator's fix that adds a command no run executed, with its output, is such an item: never show an output no run wrote (`references/tutorial.md`, Steps).

Never fix an item by inventing a quantity, a run, a source or a limitation, and never by deleting a true statement the evidence supports. Then run `check` as in step 4 and start the next round at step 5.

## 7. Keep or discard a revision

`revision --before ... --snapshot ... --after ...` decides, and acts on its decision. A revision is kept when no must-pass check that passed before fails now and at least one failed item is resolved. Otherwise it is discarded.

- On `keep`, the command leaves the work folder alone: the revision stands, and this round becomes `<kept>`.
- On `discard`, the command has already put back the draft files of `<kept-snapshot>`, byte for byte, before it printed its answer: the draft last kept stands again, and `<kept>` stays the same. Runs, results and figures added since are not touched. If it prints `references removed with the draft: ...`, a source added during the discarded revision is gone with it; tell the person, and add it again in the next revision if the draft needs it. Tell the person the revision was discarded and quote the reason line. The next revision starts from the restored draft.

Use `work restore` yourself only where step 5 or step 8 says so:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work restore <work-folder> --from <kept-snapshot>
```

It puts back the snapshot's draft files and touches nothing else, and exits 0. Exit 1 means the snapshot is of another work folder, or the safety scan flagged a path: check the path. Exit 2 means it refused (the snapshot changed, is inside the work folder, or a file is held open by another program); the work folder is then exactly as it was. If the line says to close a program, ask the person to close it and run the same command again; if it says to restore again, run the same command again; otherwise tell the person the line and stop.

## 8. Stop and tell the person

Stop when `revision` prints `ready`, after round 3, or when an earlier step sends you here; stop as well when the Evaluator's reply is rejected twice in a round (that round does not count). What you tell the person rests on the last `revision` output only:

- **Ready**: it printed `ready`.
- **Not ready**: it printed `missing:` lines; list them as below.
- **Not known**: it printed neither (it exited 2, or a line says readiness is not known), or no `revision` ran (the Evaluator's reply was rejected twice in round 1): say that whether the draft is ready is not known, and quote the line that says why, if there is one. When three records are already saved, a new evaluation is past the limit of three for this draft, so quote the reason but never a line's advice to evaluate again, and say the person can take the draft as it is to `a4e:review`, or improve it themselves.

Add in one clause why you stopped (round 3 reached, only new evidence would help, the folder changed, three records already saved). Say what stands by quoting that output's `the draft that stands is ...` line; if it has none, say plainly that the work folder holds a draft no Evaluator assessed as it is now. If the draft was edited after that output (for example a revision made before a stop at `prepare`), put the draft last kept back with `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work restore <work-folder> --from <kept-snapshot>` (step 7) and say so; never call an edited draft evaluated.

**Rejected twice.** The work folder holds a revision no Evaluator assessed. In round 1 there is no assessed draft, so it stays: tell the person it has not been evaluated. From round 2, put the draft last kept back with `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work restore <work-folder> --from <kept-snapshot>` (step 7), and tell the person the revision was set aside because it could not be evaluated.

When the draft is ready, say in plain words:

- the Evaluator found every script check and every must-pass reviewer check passing. This is the author's own checker: the draft has not been reviewed and is not published;
- the dimension scores and the Evaluator's summary, briefly, from the round's `evaluation.json` (for a Note or a Tutorial the scores are advice, not a condition; for a Technical report each met its minimum);
- each reference that is not `resolved` with `equivalent`, and what that means for the reader;
- any claim you narrowed, and why;
- the next step: run `a4e:review` in a new session, which writes the round's scorecard, then `a4e:contribute` to submit.

When the draft is not ready, list exactly what is missing: each `missing` line of the last `revision` output, in plain words, with what would fix it and who can supply it, and what the person reported that is not recorded yet. When an item's fix is a small change to the text that you already know (the Evaluator's `fix`, or the change a discarded revision made for it), give the exact change, so the person can make it, run `check`, and take the draft to `a4e:review`. Do not make it yourself after round 3: no round is left to evaluate it. Usually that is evidence only the person can give: a recorded run with exit code 0, an artifact, a tool version, a source's identifier. Point to `a4e:implement` for runs and artifacts and `a4e:read` for taking stock. Say that the draft states only what the evidence supports, and that you did not invent anything to pass.

In every case tell the person where the draft is (the work folder) and where the round files are (`<project-folder>/.a4e/write/<id>/`). For a Tutorial, also say what section 6 of `references/tutorial.md` lists; for a Technical report, what section 8 of `references/technical-report.md` lists.
