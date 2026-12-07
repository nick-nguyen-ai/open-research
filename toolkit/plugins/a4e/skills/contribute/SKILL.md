---
name: contribute
description: Use when someone asks to submit, contribute or publish a finished A4E contribution (in this version, a Note, a Tutorial or a Technical report) from their work folder. Checks everything CI will check, in order (inventory, safety scan, references, script checks, review), reports every problem at once with its fix, and then opens a pull request on the platform repository from the person's clone of it.
---

# Contribute

This skill takes a finished contribution from the person's work folder, `.a4e/work/<id>/`, to a pull request on the platform repository, with no surprises in CI. The person should not need to know about fingerprints, scorecards, branch names or CI scope: you run the checks in order, explain what they find in plain words, and submit only when the person's work is ready.

You never edit the contribution, never fix a problem yourself and never write or change a scorecard: the Write skill (`a4e:write`) fixes, the Review skill (`a4e:review`) reviews. You run no git or gh command yourself and read no file of the platform clone. Every command below is the plugin's own, run from the folder Claude Code was started in. A command that fails prints one line starting `a4e:` on standard error.

In the pilot, `docs/pilot-note.md` in the platform repository says what happens when a check fails, how to appeal and who the editors are.

## The order never changes

The steps run in this order, and each runs only when the one before it passed: inventory, safety scan, reference check, script checks, review, submit. Nothing is sent to a model or the network after the safety scan finds something: no reference check, no reviewer, no pull request. A safety scan finding cannot be appealed; the person removes what it found.

## 0. Find the work folder and the platform clone

Use the work folder the person names. Otherwise look for `.a4e/work/<id>/` folders holding an `a4e.yaml`: one is the folder; several, ask which one; none, say that Contribute submits a work folder made by the Write skill and stop.

Then check that a platform clone is configured:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" config get
```

If it prints `platform: (not set)`, ask the person once, in one message, for the folder where they cloned the platform repository, with one sentence saying why: the pull request is made from that clone, and the answer is remembered, so they are asked only this once. Do not name any file, folder, setting or variable the plugin uses to remember it, and do not guess a path. When they answer, store it:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" config set platform <their folder>
```

If that exits 2, show its line (the folder is not a clone with an origin, or not its top level) and ask again. If they have no clone yet, say they need one, cloned from the platform repository with push access, and stop.

## 1. Inventory

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" submit <work folder> --dry-run
```

It plans the submission, changes nothing and makes no network call. Exit 0 prints the plan as JSON: `files` (the submission inventory: every file that will be submitted, scorecards included, never `a4e.yaml`), `branch`, `handle`, `handle_from`, `steps` and `body` (the pull request description). Show the person the files and the branch in a short list.

A dry run makes no network call, so `handle` comes only from `--handle` or `git config a4e.handle`, and `handle_from` says which. Without either, `handle` is null and `handle_from` says that `submit` will ask the signed-in gh user: that is expected, not a problem. The `@` names in `body` are the authors listed in `index.md`, not the handle.

Exit 1 is a refusal; show its line and act on it:

- `the safety scan found`: go to step 2, which lists every finding, and stop there.
- `is a symbolic link`: show the line; the person replaces each link with a regular file or deletes it. Stop.
- `is pending`: show the line; a run waits for a summary of an output too large to copy. The person records it with the `run finish` command, or deletes the pending file to drop the run. Stop.
- `a4e.yaml names the contribution`: show the line; the person makes the two ids the same. Stop.
- `already has a pull request`: this version opens a new pull request only. Updating one arrives in a later release; until then the person pushes changes to that pull request's branch by hand. Stop.
- `already published`: the contribution is on main. Revising it arrives in a later release. Stop.

Exit 2: show the line and explain it in plain words, then stop.

## 2. Safety scan

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" scan <work folder>
```

It scans every file in the folder, scorecards included, for secrets, personal data, customer data and restricted-data markers, and prints only the file, the kind of finding and the line, never the text found. Exit 0 means nothing was found, and it prints one line saying so with the number of files scanned (`safety scan: nothing found in <n> files`, then `; <m> images not read (the scan reads text only)` when the folder holds images): tell the person that line. The count includes `a4e.yaml`, which the scan reads but `submit` never sends, so its count is usually one more than the inventory of step 1 (images are counted apart). Exit 1 means it found something: tell the person each file, line and kind, that a safety scan finding cannot be appealed, and that they must remove it from the file (and from any copy that left the machine, such as a key to revoke). Never open the file, quote the finding or guess what it is. Then stop: no reference check, no review, no submit.

## 3. Reference check

Show the reference list with `show`:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show <work folder>/evidence/references.yaml
```

A missing file means there are no references: go on. For each reference whose `checked` has `status: unchecked`, check it, one key at a time:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" refs <work folder> --key <key>
```

Never check again a reference that has a recorded status (`resolved`, `not-found`, `inaccessible`): its result stands, and step 4 checks it. A check changes the folder's content, which is why it comes before the review. If `refs` exits 1 or 2, show its line and stop.

## 4. Script checks

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check <work folder>
```

These are the script checks CI runs. Exit 0 (`content validation passed`) means they pass: go on. Exit 1 lists every problem at once. Tell the person all of them in one message, each with the file and line, what is wrong in plain words and its `fix`. Do not fix them, start no review and do not submit: recommend `a4e:write` to fix them, then running Contribute again. Stop. Exit 2: show the line and stop.

## 5. Review

Run the Review skill (`a4e:review`) on the work folder, from its step 2, through its step 5 (explain the result). Where the Review skill says what to explain for a cached round, to stop, or what to do next, this step decides instead: Contribute's order wins. When its prepare step prints `cached`, the latest round already reviewed exactly this content under this release of the standard: nothing new runs, and its scorecard is the one submitted. Review step 2 runs `review prepare` with `--short`, so a cached scorecard is printed cut to the fields its step 5 reads, never the whole scorecard. For `cached`, this replaces the Review skill's step 5: read only `scorecard.round`, `scorecard.decision`, `scorecard.failed` when the decision is not pass, and `scorecard.reviewer_version.claude_code_version`, and compare that version with `claude_code` in `${CLAUDE_PLUGIN_ROOT}/compat.json` as Review step 5 says (warn when they differ or it is `unknown`). Tell the person it is the existing round, and act on the decision below. Otherwise the Review skill runs a new round, writes it into the folder and explains it in its step 5.

- Decision pass: go on.
- Decision fail: tell the person the failed checks as the Review skill explains them, and recommend `a4e:write` and a new review, or an appeal (after five failed rounds the Review skill suggests one; the route is in the pilot note). They may still submit, and CI will then fail the same checks. Submit only when they say so.
- The review could not finish: say so and stop.

## 6. Submit

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" submit <work folder>
```

It scans again, checks push access, refuses a clone with uncommitted changes, fetches main, creates the branch `contribute/<id>` from it, copies the files, checks the copy, commits, pushes, opens the pull request, records it in `a4e.yaml` and switches the clone back. See `references/pull-request.md` for each step and every message.

- Exit 0 prints four lines: `pull request opened: <address>`, `branch contribute/<id>, commit <short hash>`, `recorded in a4e.yaml: pull_request number <n>`, and `the platform clone is back on <branch>`. Tell the person the address, that CI runs every check on the pull request and posts the result as a comment, and that when every check passes CI merges it, or says that it waits for an editor or the owner. It is not published until it is merged.
- Exit 1 is a refusal; nothing was changed or sent. Show the line, explain it and give its next step (`references/pull-request.md` lists each one). Stop.
- Exit 2, a line with `nothing was pushed: the branch contribute/<id> was deleted and the platform clone is back on`: a step failed before the push, and the clone is as it was. Show the reason and its next step, then stop.
- Exit 2, a line with `nothing was pushed, but undoing the local steps did not finish`: nothing left the machine, but the clone may still be on the branch `contribute/<id>`. Show the line and tell the person to look at the platform clone (`git status` there) before running Contribute again. Stop.
- Exit 2, a line with `the branch was pushed but the submission did not finish`: show the `done:` list and the `finish with` command exactly as printed. The command is for a POSIX shell (Git Bash on Windows) and every value in it is single-quoted. The person runs it themselves in the platform clone; you do not run it or retry the submission. Stop.
- Any other exit 2 line: show it, explain it in plain words and stop.

## What this version does not do

Updating a pull request that is already recorded, revising a contribution already on main, reading the CI result back, and submitting from a fork all arrive in later releases. Say so plainly when the person asks for one.
