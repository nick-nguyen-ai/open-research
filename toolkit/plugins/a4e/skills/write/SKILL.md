---
name: write
description: Use when someone asks to write, draft or improve an A4E contribution (in this version, a Note) from their context brief, recorded runs or results. Advises on the type, drafts the claims before the prose with every number registered, checks each reference as it is added, then checks the draft with the script checks and the Evaluator and revises it until it is ready, or says exactly what is missing.
---

# Write

This skill turns a person's evidence into a contribution: `index.md`, `evidence/claims.yaml` and `evidence/references.yaml` in their work folder, `.a4e/work/<id>/`. The person may not be a specialist in writing papers. You guide them in plain words, ask one question at a time, and do the careful work for them.

The draft is only as strong as its evidence, and it says so. A Note that states less but is true is worth more than one that reads well and claims what nobody observed. Write only writes: it does no research of its own, runs no experiment and runs none of the person's code. When the evidence is too thin, Write says what is missing and points to `a4e:read` or `a4e:implement`.

## Rules that always hold

Honesty comes first. Each rule below holds in every step, in every round, and under any pressure to make the draft pass.

- Every number in the draft is a registered value: it is in `evidence/claims.yaml` with its unit and, for a result, its run and the file that holds it, and the run's role (baseline, treatment or other) is the one its run record states. Never write a number that is not registered, never round or convert one in your head, and never compute a new number (a difference, a ratio, a mean) that no file holds.
- Never name a baseline, a result, a tool, a source or a limitation that is not in the evidence or in what the person told you. Never invent an experiment, a run, a citation or a quotation.
- Report the negative and null findings the evidence holds: a run that did worse, an item that failed, a result that went the other way. Leaving one out is a failure of the draft (check N8), not a way to make it pass.
- State limitations plainly, from what the evidence shows and covers (see `references/drafting.md`).
- Never weaken a claim silently. If a claim must be narrowed because the evidence does not support it as written, narrow it and tell the person what changed and why.
- A revision is kept or discarded by the `revision` command, never by your impression of the draft (step 7).
- After 3 Evaluator rounds, stop. List exactly what is missing. Never invent evidence or loosen a claim to get past a check.
- The Evaluator is an advisory checker for the author. A draft the Evaluator calls ready has not been reviewed and is not published. Only the Review skill (`a4e:review`) writes a scorecard, and only the platform publishes.
- Read the person's files only through `show`, which runs the safety scan first. Never open a project file with Read, Grep, `cat`, an editor or a script of your own. This skill's own files and the plugin's standard and template are read normally. Write runs no git command: history comes from a brief or from `history`.
- Write changes only files in the work folder (`index.md`, `evidence/claims.yaml`, `evidence/references.yaml`) and its own round files under `<project-folder>/.a4e/write/<id>/`. Evidence files enter the work folder only through `a4e:implement`, whose `record` command scans and copies them; Write never copies or retypes an evidence file. It never edits `a4e.yaml`, a run record or a result file.
- Ask the person one question per message, and only for what the files cannot tell you. Say why you ask.

Run every command from the folder Claude Code was started in, and give paths as they are from there.

## 1. Inventory

Find what to write from:

- a context brief the Read skill wrote, `.a4e/briefs/<slug>.md`. Its paths are relative to the repository's top level, which `history` prints;
- a work folder, `.a4e/work/<id>/`, with runs `a4e:implement` recorded under `evidence/runs/` and their outputs under `evidence/results/<run-id>/`;
- files the person points to directly. A brief is not required.

If none is named and there is exactly one work folder or brief, use it and say so. If there are several, ask which one.

Read each file through `show`:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show --numbered <file>
```

`show` refuses a file the safety scan flags. Tell the person which file and what kind of finding it named, and use nothing from that file. Take no number from a brief on trust: a brief is a list of pointers, so read each file it names again.

Then tell the person, in a short list:

- each run: its id, its role and whether its exit code is 0 (from `evidence/runs/<run-id>.yaml`);
- each result and the file and place that holds it;
- each observation and its artifact (a command, prompt, data sample, screenshot or chart);
- each source they cite;
- the gaps: a result with no run record, a run whose exit code is not 0 or is `unknown` (it cannot back a result value), a missing artifact, missing tool versions, a source without an identifier.

If the evidence cannot support even one claim (no artifact and no recorded run), stop here: say what is missing and point to `a4e:implement` to record the run or the artifact, or `a4e:read` to take stock of the project. A result file that is not recorded yet is recorded through `a4e:implement` before it is used.

## 2. Type advice

Read `references/type-advice.md`. The types this version offers are the files in `${CLAUDE_PLUGIN_ROOT}/standard/types/`: list them with Glob, and treat each file's name (without `.yaml`) as an available type. Never assume the list.

Propose one type with a one-line reason drawn from the evidence, and ask the person to confirm. If they prefer another type, say whether you agree and why, using the boundary questions, and offer the upgrade path when the work sits near a boundary. The person decides.

When the type they decide on is not available, run `work init` with that type, exactly as they named it in lower case with hyphens (for example `technical-report`):

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work init <project-folder> --id <id> --type <type>
```

The command checks the type before anything else, writes nothing and exits 1 with one line: the standard's own message saying the type is not available and which types are. Show that line as it is printed, without rewording it, and stop. No `index.md` is written. If the person later decides on an available type, they can start this skill again.

## 3. The work folder and the outline

The work folder is `<project-folder>/.a4e/work/<id>/`, where the project folder is the repository's top level that `history` prints, or the folder Claude Code was started in when there is no repository. The id is the name the person gives, or the last part of the folder their evidence is in, in lower case with hyphens.

- If Implement already made the work folder, use it. Its `a4e.yaml` names the type.
- Otherwise create it with `work init` and the decided type, as in step 2. It prints the new folder.
- If `work init` says the folder already exists, it holds earlier work: use it, and tell the person. If it already has an `index.md`, this is an existing draft: read it through `show` and continue from step 4 with that draft. If the person asks to start over, first keep a copy with `work snapshot` (step 5) to a folder of its own, so nothing is lost.

Make the outline from the type's template, `${CLAUDE_PLUGIN_ROOT}/standard/templates/<type>.md`, read normally. Keep its frontmatter keys and section headings exactly. For a Note that compares two or more items on one measure, set `compares_items: true` and keep the Method and Results sections. Fill the frontmatter from the evidence and the person: `id` equals the work folder's name; `authors` holds each author's name and GitHub handle (ask if you do not know them); `tools` lists every tool and model with its exact version, or `tools_not_applicable` gives the reason no version applies; `created` and `updated` are today's date.

Show the person the outline in a few lines: the claim you will put in the title, and what goes in each section, each pointing at an evidence item from step 1. Ask whether the claim says what they mean. The title is the claim itself, 15 words or fewer.

## 4. Draft, claims first

Read `references/drafting.md` and `references/style.md` before writing.

For each statement that rests on evidence, register the claim in `evidence/claims.yaml` first, pointing at its run, file and value. Only then write the sentence around it in `index.md`, with its marker `[claim:<id>]` and each registered value written beside the marker exactly in its registered form.

Add each source to `evidence/references.yaml` when you first cite it, with `checked: { status: unchecked }`, and check it at once:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" refs <work-folder> --key <key>
```

`refs --key` reads and safety-scans the whole file, checks only that entry and records the result in its `checked` block, leaving the other entries as they are. It exits 0 whatever the result, so read the status on the printed line, never the exit code:

- `resolved` with metadata `equivalent`: the source exists and its title and year match. Nothing to do.
- `resolved` with metadata `uncertain`: the source exists, but the title or year match only in part (the printed detail says what the registry has). Compare it with the person's copy. If the entry is wrong, correct its title or year and run `refs --key` again; if it is right, keep it: the reviewers see a notice and decide for themselves.
- `resolved` with metadata `mismatch`: the identifier points at a different work. This fails check C-S5. Ask the person for the right identifier, or remove the citation and every statement that rests on it.
- `not-found`: no registry knows the identifier. This fails check C-S5. Check it for a typing error with the person; if it cannot be fixed, remove the citation and what rests on it.
- `inaccessible`: the registry or page did not answer (too many requests, an error, a timeout). It does not fail the checks, and the reviewers are shown it. Run `refs --key` again later; if it stays, tell the person.
- `unchecked`: the address or registry is not on the deployment's list of hosts the plugin may contact, or the identifier holds characters the check does not send. It does not fail the checks, and the reviewers are shown it. Tell the person that nobody has confirmed the source exists.

`refs` exits 1 when the safety scan finds something in `references.yaml`, and then sends nothing: tell the person what kind of finding and where, and remove it. It exits 2 for a problem in the file, such as an entry that does not match the references format or a key no entry has: read the message, correct the file, and run it again.

When the draft is written, run the script checks:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check <work-folder>
```

Exit 0 means every script check passes; exit 1 lists findings, each with a file, a line and a fix. Fix each one honestly: register a number the evidence holds, or remove a number it does not; shorten a sentence; add a missing section. A finding that only the person's evidence can fix (a missing artifact, a run that did not succeed) goes on the list of what is missing. Run `check` again until it passes or only such findings remain.

## 5. Evaluate

An Evaluator round checks the draft as it is now. Rounds are numbered 1, 2 and 3. Each round's files go in `<project-folder>/.a4e/write/<id>/round-<n>/`, outside the work folder; below, `<round>` stands for that folder of the current round, and `<kept>` for the folder of the round whose draft was last kept (round 1, or the latest round whose revision was kept). An Evaluator round is not a review round: it writes no scorecard and leaves nothing in the contribution.

First, keep a copy of the draft as it is:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work snapshot <work-folder> --to <round>/snapshot
```

Then prepare the Evaluator's session:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" evaluate prepare <work-folder> --save <round>/evaluation.json
```

`prepare` runs the script checks again and prints one JSON object. Act on its `status`:

- `script-findings` (exit 1): a script check fails, so the Evaluator is not started. The findings are saved as this round's evaluation record (`saved` names the file). Go to step 6.
- `unavailable-type` (exit 1): show `message` as it is and stop. This happens only when `type` in `index.md` was changed to a type this version does not offer.
- `ready` (exit 0): the session is open, and nothing is saved yet. Keep `sessionId`, `sandboxDir` and `promptPath`.
- Exit 2 with one line: if it says no handle was found, ask the person for their GitHub login and run `prepare` again with `--handle <login>` added. If it says the `--save` file already exists, you are repeating a round number: use the next one. Otherwise show the line and stop.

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

`finish` checks the work folder, the sandbox and the standard are unchanged since `prepare`, checks the reply, and prints `{ "mode", "findings", "saved" }`. Exit 0 means the Evaluator found the draft ready; exit 1 means it is not ready. Neither is an error. The session is closed either way, so every round prepares again.

Exit 2 means nothing was saved. Read the line:

- It starts with `a4e: reviewer output rejected (session kept):`. The Evaluator's reply was unusable: a failed execution, not a round. Start one fresh `a4e:evaluator` with the same prompt, save its reply as `evaluator-retry.json` beside the first, and run `finish` again with that file. If it is rejected again, stop: say the evaluation could not be completed, show the line, and list what the draft still needs from the last round that completed.
- It names the `--save` file (inside the work folder or the sandbox, or already there): the session is still open. Correct the path and run `finish` again.
- It ends with "prepare again": the session is closed, because the work folder, the sandbox or the standard changed, or the session is older than 24 hours. If the work folder was edited since `prepare`, restore this round's snapshot with `work restore` (step 7, with `<round>` in place of `<kept>`). Make sure nothing else is editing the folder, then run `prepare` again for this round; its snapshot is already made.
- Any other line: show it and stop.

## 6. Decide and revise

Read the round's result with the `revision` command. In round 1:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" revision --after <round>/evaluation.json
```

From round 2, compare it with the evaluation of the draft last kept (the latest round whose revision was kept, or round 1):

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" revision --before <kept>/evaluation.json --after <round>/evaluation.json
```

It prints `keep: <reason>` or `discard: <reason>` (only with `--before`), which draft stands, then `ready` or `not ready: <n> item(s) missing` with one `missing: <id> (<kind>): <fix>` line per item. It reads the must-pass checks and the type's configuration from the standard, so a low dimension score blocks only a type with dimension minimums; a Note has none. Exit 2 means a file is not an evaluation record or the two are of different drafts: check the paths you gave.

If it prints `ready`, go to step 8.

Otherwise revise the draft against the `missing` items only, most serious first, and the Evaluator's `what`, `where` and `fix` for each (in the round's `evaluation.json`, under `failed`). For each item, do one of these:

- change the text so it says what the evidence shows, and nothing more;
- add what the evidence already holds and the draft left out, a negative result included;
- ask the person for what only they know (a tool version, which run is the baseline), one question at a time;
- if only new evidence would fix it (a run, an artifact, a source), do not fix it: it goes on the list of what is missing.

Never fix an item by inventing a number, a run, a source or a limitation, and never by deleting a true statement the evidence supports. Then run `check` as in step 4 and start the next round at step 5.

## 7. Keep or discard a revision

`revision --before ... --after ...` decides. A revision is kept when no must-pass check that passed before fails now and at least one failed item is resolved. Otherwise it is discarded.

When it prints `discard`, restore the draft last kept, byte for byte:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work restore <work-folder> --from <kept>/snapshot
```

`restore` checks the snapshot is unchanged, makes the work folder hold exactly its files (removing any file the revision added) and checks the result. Exit 2 means it refused, and its line says why; the work folder is then as the revision left it, so tell the person and stop. After a restore, tell the person the revision was discarded and quote the reason line, for example that a check which passed before now fails. The next round compares against the same kept round.

## 8. Stop and tell the person

Stop when `revision` prints `ready`, or after round 3, whichever comes first. A round whose Evaluator output was rejected twice does not count, but stop then too.

When the draft is ready, say in plain words:

- the Evaluator found every script check and every must-pass reviewer check passing. This is the author's own checker: the draft has not been reviewed and is not published;
- the dimension scores and the Evaluator's summary, briefly, from the round's `evaluation.json` (for a Note the scores are advice, not a condition);
- each reference that is not `resolved` with `equivalent`, and what that means for the reader;
- any claim you narrowed, and why;
- the next step: run `a4e:review` in a new session, which writes the round's scorecard, then `a4e:contribute` to submit.

When the draft is not ready after round 3, list exactly what is missing: each `missing` line of the last `revision` output, in plain words, with what would fix it and who can supply it. Usually that is evidence only the person can give: a recorded run with exit code 0, an artifact, a tool version, a source's identifier. Point to `a4e:implement` for runs and artifacts and `a4e:read` for taking stock. Say that the draft states only what the evidence supports, and that you did not invent anything to pass.

In both cases tell the person where the draft is (the work folder) and where the round files are (`<project-folder>/.a4e/write/<id>/`).
