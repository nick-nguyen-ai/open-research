---
name: review
description: Use when someone asks to review a contribution (a Note or a Tutorial) against the A4E standard, or to run the reviewers before submitting. Runs the script checks and independent read-only reviewer agents on a frozen copy, writes the round's scorecard and explains in plain words what failed and how to fix it.
---

# Review

This skill runs one round of review on one contribution folder and writes the round's scorecard, `reviews/round-NN.json`, into that folder. The reviewers are fresh agents that see only a frozen copy of the contribution and the reviewer instructions. You coordinate: you run the commands, start the reviewers, pass their replies on unchanged and explain the result. You never review the contribution yourself, never edit it during the review, and never write or change a scorecard.

Run every command from the folder Claude Code was started in. A command prints one JSON object on standard output, or one line starting `a4e:` on standard error when it fails.

## 1. Find the contribution folder

Use the folder the person names. Otherwise look for a contribution folder: one holding an `index.md` whose frontmatter has `type` and `id`, usually `.a4e/work/<id>/` in their project or `contributions/<id>/` in a clone of the platform repository. If there are several, ask which one. If there is none, say so and stop.

To see the authors without reading the text, show only the start of `index.md` and read no further than the frontmatter's closing `---` (if it is not among those lines, run the command again with a larger `--head`):

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show --numbered --head 30 <folder>/index.md
```

If the person is one of the contribution's authors (their handle is listed under `authors` in `index.md`) and this conversation was used to write or edit the contribution, recommend running the review in a new session, so the summary you give is not coloured by the drafting. The reviewers are isolated either way. This is advice: say it once and carry on without waiting for an answer.

## 2. Prepare the review

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" review prepare <folder> --short
```

`--short` changes only a `cached` answer: its `scorecard` holds just the fields step 5 reads, so the long scorecard is never printed.

`prepare` loads the standard shipped with the plugin, runs the script checks, and either stops with a reason or freezes the contribution into a session: a session file and a sandbox, a temporary copy of the contribution with the checks, the dimensions and the reviewer instructions. The handle comes from `git config a4e.handle` or the signed-in `gh` user. If `prepare` cannot find one, ask the person for their GitHub login and run it again with `--handle <login>` added. Every status object it prints names the handle the round runs as (`handle`) and where it came from (`handle_from`: `--handle`, `git config a4e.handle` or `the signed-in gh user`); say whose round it is in one clause.

Exit code 0 means `ready` or `cached`, 1 means `script-findings` or `unavailable-type`, and 2 means an error: show the error line and stop, unless it is the missing handle above. Act on the `status` field:

- `unavailable-type`: this version of the standard cannot review this type. Show `message` as it is and stop. The same status comes back when `type` in `index.md` is not a type at all, for example a misspelling, so suggest the person check that field.
- `script-findings`: one or more script checks failed, and reviewers are never started on such a contribution. List every item of `findings` in plain words: the file (and line when given), what is wrong and its `fix`. Then stop. Two rules need their own explanation:
  - rule `scorecard`: the latest scorecard in `reviews/` is not valid, so it can be neither reused nor built on. Scorecards are never edited by hand. Restore the file from the platform repository or the person's own copy.
  - rule `prepare`: the folder changed while the checks ran, so what was checked is not what would be reviewed. Wait until nothing is editing it, then run the review again.

  For other findings, recommend `a4e:write` to fix them, then a new review.
- `cached`: the latest round already reviewed exactly this content, under this release of the standard, with the same reviewer prompt and model. Its scorecard is returned as `scorecard`, and `file` is where it is. Nothing new is run. Explain the result as in step 5, reading only the fields it names, say that it is the existing round, and stop. When the Contribute skill runs this one, its step 5 says what to explain for a cached round and what comes next. A new round needs a change to the content or a new release of the standard.
- `ready`: the session is open. Keep `sessionId`, `sandboxDir`, `promptPath` and `reviewers` (how many reviewers this type needs) and go on.

## 3. Run the reviewers

Start `reviewers` agents of type `a4e:reviewer`, all in one message so that they run in parallel. Give each exactly this prompt, with the two paths filled in, and nothing more:

```text
Sandbox: <sandboxDir>
Instructions: <promptPath>
Read the instructions file first and follow it. Reply with the one JSON object it describes and nothing else.
```

No reviewer gets anything else: not this conversation, not your view of the contribution, not the author's notes, and not another reviewer's reply. Do not answer a reviewer's questions about the contribution. If you cannot start agents here, say so and stop, leaving the session open for a runner that can: never answer the checks yourself.

Save each reviewer's reply to its own file, `.a4e/review-outputs/<sessionId>/reviewer-<n>.json` (the folder does not exist yet: writing the first file with Write creates it), where `<n>` is 1, 2 and so on in the order you started them. If the folder Claude Code was started in is the contribution folder or inside it, put `.a4e/review-outputs/` in the folder that holds the contribution folder instead. A file inside the contribution changes its content, and a file inside the sandbox could be read by another reviewer; either way `finish` refuses the session. Write each reply exactly as the reviewer returned it. Do not repair, trim, reformat or complete it, even when it looks broken: `finish` decides whether it is usable.

A reviewer that returns nothing, stops early or times out is a failed execution, never a pass and never a round with fewer reviewers. Treat it as a rejected output in step 4.

## 4. Finish the round

Pass every reviewer's file, one `--output` per reviewer, in the order you started them:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" review finish --session <sessionId> --output <reviewer-1 file> --output <reviewer-2 file> --short
```

With `--short`, the printed `scorecard` holds only the fields step 5 reads; the round file it writes is the whole scorecard.

`finish` checks that the contribution, the sandbox and the standard are unchanged since `prepare`, validates each output, combines the answers by the type's rule and writes the scorecard. Exit 0 means the round is written and the decision is pass; exit 1 means the round is written and the decision is not pass. Both print `{ "mode", "scorecard", "file" }`: go to step 5. Once the round is written, the session and its sandbox are removed, so another round needs a new `prepare`.

Exit 2 means nothing was written. Read the error line:

- It starts with `a4e: reviewer output rejected (session kept):`. A reviewer's output was unusable, so the execution failed. This is not a round, nothing was recorded, and the session is still open. Say so, then retry once:
  - start a fresh reviewer for each output the message names by number ("reviewer output 2", "reviewer 2"), or for every reviewer when it names none, as in step 3;
  - save each new reply as `reviewer-<n>-retry.json` beside the first files;
  - run `finish` again with one file per reviewer, in reviewer order, each rejected file replaced by its retry and every other file kept.

  If `finish` rejects an output again, stop: say the review could not be completed, show the message and say that nothing was recorded.
- Any other exit 2 line: show it and explain it in plain words, then stop. When it ends with "prepare again", the session is closed and its sandbox removed: the contribution or the plugin's standard changed during the review, the session was older than 24 hours, or another session already wrote this round. The person can run the review again once nothing is editing the folder.

## 5. Explain the result

The whole scorecard is long (it holds the file manifest and every reviewer's answer to every check), which is why steps 2 and 4 ask for `--short`: the `scorecard` they print holds only `round`, `decision`, `failed` (each item's `id`, `kind`, `what`, `where` and `fix`), `combined.dimensions`, `reviewer_version.claude_code_version`, `fingerprint`, and for each reviewer `reviewers[<n>].summary` and `reviewers[<n>].dimensions.<name>.rationale` and `.improvement`. These are the fields to read; never open the round file or extract fields with a script of your own. The one exception is step 6's count of failed rounds from round 5, which reads each earlier round's `decision` with `show`. From them, tell the person in plain words, without pasting JSON:

- the decision (`pass`, `fail`, or `needs-editor` when reviewers split on a check and an editor must settle it), the round number and the scorecard's path (`file`);
- each item of `failed`, most serious first: the check's id and what it asks, then its `what`, `where` and `fix`. The check's text is the `text:` line under `- id: <id>` in `${CLAUDE_PLUGIN_ROOT}/standard/common.yaml` (ids starting `C-`) or `${CLAUDE_PLUGIN_ROOT}/standard/types/<type>.yaml` (the others); these are plugin files, so find the line with Grep for `id: <id>` and two lines after it. An item of kind `dimension` is a dimension scored below the type's minimum;
- the four dimension scores (`combined.dimensions`), each with the reviewer's rationale and improvement in a phrase (under `reviewers`). For a Note or a Tutorial the scores are published but do not decide the round;
- each reviewer's `summary`, briefly.

To confirm the round reviewed the folder as it is now (say, after a late fix), compare `scorecard.fingerprint` with what `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" fingerprint <folder>` prints: equal means the same content. No other command is needed.

Then compare `scorecard.reviewer_version.claude_code_version` with `claude_code` in `${CLAUDE_PLUGIN_ROOT}/compat.json` (a plugin file: open it with Read). If they differ, or the version is `unknown`, warn that the review ran on a Claude Code version this plugin was not tested with (name both) and that reviewer behaviour may differ. The scorecard still stands.

## 6. Recommend the next step

- Decision pass: the scorecard belongs to the contribution. Recommend `a4e:contribute` to submit it with the round files.
- Decision `needs-editor`: the reviewers split on a check, and only an editor can settle it. A Note and a Tutorial each have one reviewer, so this cannot happen in this version; if it ever appears, the person should keep the scorecard as it is and ask an editor through the route in `docs/pilot-note.md` in the platform repository.
- Decision fail: recommend `a4e:write` to fix each failed item, then running this review again, which records a new round. Every round, passed or failed, stays in the contribution's published record, so a round file is never edited, renamed or deleted.
- After five failed rounds (count the `reviews/round-NN.json` files whose decision is fail, this round included; while `round` is below 5 there cannot be five, so no count is needed, and from round 5 read each earlier round's `decision` with `show`, which prints the whole file): recommend an appeal, asking an editor to re-examine the checks the person believes were failed wrongly. In Stages 1 and 2, appeals follow the route in `docs/pilot-note.md` in the platform repository.

See `references/output-format.md` for the reviewer output format and what `finish` rejects.
