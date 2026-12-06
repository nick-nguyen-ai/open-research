# Skill feedback: the first real Note (Stage 1)

Task 38 ran the five skills end to end, each as a fresh subagent following its `SKILL.md`, to publish the first real Note (pull request #3). This page records every place a skill was slow or confusing, every question it could have answered itself, and every rule the author had to know, with what was done about each. It is a usability observation, not part of the timing measurement (Task 39). The full run rows are in `evals/end-to-end/stage-1-log.md`.

Kinds: **slow** (the skill took a longer path than it needed), **confusing** (the text left the reader to guess), **question** (something the skill could have answered itself), **rule** (a rule the author had to know).

Paths below are under `toolkit/plugins/a4e/` unless they start with `docs/` or `content/`. The plugin changes ship as release `2026.12.13`.

## Evaluations owed

Skill evaluations cannot run on native Windows: the evaluation sandbox refuses there (checked 2026-12-03). The evaluation sets of all five skills changed here (`evals/read`, `evals/implement`, `evals/write`, `evals/review`, `evals/contribute`) are owed until a Linux or WSL sandbox exists. No case or grader text was made wrong by these changes; the three fixture scorecards and the scaffolds were made again for the new release, and `test/*-skill.test.js` and `test/evals.test.js` pass.

## Read

1. **`history` refused a single file** ("is not a folder", exit 2), so it had to run on the parent folder. Kind: slow. Fixed in `bin/a4e.mjs` (`history` takes a file and lists that file alone, second line `file: <path>`), `skills/read/SKILL.md` step 2 and `skills/read/references/reading-your-own-work.md`.
2. **No slug rule for a single-file source.** Kind: question. Fixed in `skills/read/SKILL.md` step 6 and `skills/read/references/brief-format.md` (the file's name without its extension).
3. **No slot for the author, the contribution type or why the work was done**, so facts given up front had nowhere to go. Kind: confusing. Partly fixed in `skills/read/SKILL.md` step 7 (tell the person to give these to `a4e:write`). Owed: a slot in the brief. The brief format is a contract the Write skill reads, so a new frontmatter key needs an owner decision and a change to both skills; it belongs in `skills/read/references/brief-format.md` and Write step 1.
4. **The Code version column assumed the person's own code**, not third-party code read at a pinned commit. Kind: confusing. Fixed in `skills/read/references/brief-format.md` (the column stays the project's version of the backing file; the pinned commit goes in What was done).
5. **The inventory assumed numeric findings**; a sentence in a file fitted badly. Kind: confusing. Fixed in `skills/read/references/brief-format.md` (a textual finding gets a row, its Value the quoted words).
6. **No slot for scope** (what was and was not read). Kind: confusing. Fixed in `skills/read/references/brief-format.md` ("Not covered" starts with what was read).
7. **No targeted search**: finding one sentence in a large file meant paging through `show`. Kind: slow. Owed: a search inside `show` (after the whole-file scan, printing matching lines with their numbers) would relax the Read and Implement rule "no content search over the project's files", which is a design decision for the owner. Paging is now cheaper with `show --lines` (item 8). It belongs in `bin/a4e.mjs` `show` and the two skills' rules.
8. **`show` output for large files (83 KB, 51 KB) exceeded the tool's output limit** and could not be paged. Kind: slow. Fixed in `bin/a4e.mjs` (`show --lines <from>-<to>`, at most 2000 lines, true line numbers, also for a file over 256 KB), `skills/read/SKILL.md` step 4 and `skills/read/references/reading-your-own-work.md`.
9. **A coordinator's re-check of a line number did not count as evidence**, so the brief left an L83/L84 conflict open. Kind: rule. This is the rule working as meant: a brief holds only what files read in the session show. Made explicit in `skills/read/references/brief-format.md` (Conflicts: name the outside file that would settle it, so the person can allow it or record it with `a4e:implement`, as happened here).
10. **Read asked whether it might open the A4E standard**, outside the named paths, to locate the stated-limitations rule (from the log). Kind: rule. The rule held: Read asks before reading outside the named folders. No change to Read: a rule of the standard is a source the Write skill cites, and `skills/write/references/drafting.md` now says how (Write item 8).
11. **Rule slips** (from the log): one read-only `git status` after the brief was written, and a search for em dashes in the brief itself. Kind: rule. No change: the rules are stated in `skills/read/SKILL.md` ("Rules that always hold"); a slip is a model following the text loosely, which the owed evaluation set measures.

## Implement

1. **Record mode assumed a script run**; fetched evidence (a `gh api` download) fitted `role`, `code`, `started` and `runtime` badly. Kind: confusing. Fixed in `skills/implement/references/record-mode.md` (new section "A fetch or a download") and `skills/implement/SKILL.md` step 4.
2. **No documented path for an observation artifact** (an excerpt of a fetched file); `--output` plus `--derived-from` was found by probing. Kind: question. Fixed in `skills/implement/SKILL.md` step 7 and `skills/implement/references/record-mode.md`.
3. **What `runtime` means was unclear, and the run record has no tool-version field** (gh 2.96.0 had nowhere to go). Kind: confusing. Fixed in `skills/implement/references/record-mode.md`: `runtime` is the program that ran the command with its version (`gh 2.96.0`), not a duration, so the fetching tool's version does have a place. Owed: a field for the versions of other tools and models. That changes `content/schemas/run-record.schema.json`, which is out of scope for skill fixes; it belongs with the run record schema and spec 5.4.
4. **`--help` exited 2** (`a4e record --help`). Kind: slow. Fixed in `bin/a4e.mjs` (`--help` or `-h` after any command prints the help and exits 0).
5. **`history` read git-ignored files as clean.** Kind: confusing. Fixed in `bin/a4e.mjs` (ignored files and folders are listed as `!!` in the not-committed list; a file inside an ignored folder, such as a fetched file under `.a4e/`, shows as that folder), `skills/implement/SKILL.md` step 2 and the Read skill's texts.
6. **`work init` was silent about whether `.a4e/` was already in `.gitignore`.** Kind: question. Fixed in `skills/implement/SKILL.md` step 6 (after exit 0 in a repository, `.a4e/` is listed either way; tell the person that). The command's stdout stays one line, because callers read it as the folder's path.
7. **`show` had no line range.** Kind: slow. Fixed in `bin/a4e.mjs` (`--lines`) and `skills/implement/SKILL.md` step 3.
8. **Two questions were not asked, and a cautious answer was taken** (from the log): the fetch run's role (recorded `other`) and its code version (recorded `unknown`, since no project code ran). Kind: question. Fixed with item 1: `skills/implement/references/record-mode.md` now says a fetch is usually `other` (offer it in one question) and that `code: unknown` is right for a run that used none of the person's code.
9. **Rule slips** (from the log): read-only `git` commands and `ls` before the skill was read, a search over the plugin's evaluations for `runtime`, and `sha256sum` on the fetched file. Kind: rule. No change to the rules, which are stated; item 3 removes the reason for the `runtime` search. The owed evaluation set measures slips.

## Write

1. **The `history` command it should run was not shown.** Kind: question. Fixed in `skills/write/SKILL.md` (the names section gives the command).
2. **The rule for `code: unknown` on fetch runs was not explained.** Kind: rule. Fixed in `skills/write/SKILL.md` step 1 and `skills/write/references/drafting.md` ("The code version").
3. **`briefs: []` in `a4e.yaml` was unexplained.** Kind: question. Fixed in `skills/write/SKILL.md` step 3 (normal: nothing links a brief in this version).
4. **`references/drafting.md` had no example of an observation claim.** Kind: question. Fixed in `skills/write/references/drafting.md` (a short `kind: observation` example).
5. **C-S4 flagged "SHA-256" and "Apache License, Version 2.0" as measured numbers**; the run worked around it with inline code. Kind: rule. The workaround is now stated in `skills/write/references/drafting.md` (write such a name as inline code; never hide a quantity that way). Owed: C-S4 reading digits inside names. That is a change to a check and the standard (`content/validator/src/rules/numbers.js`, `standard/numbers.yaml`, governance C-S4), out of scope here.
6. **The `refs` outcome `resolved (http-get)` was not described.** Kind: question. Fixed in `skills/write/SKILL.md` step 4 (each method, and that an address has no metadata to compare).
7. **A Limitations section of 1 to 4 sentences was tight** for a Note with several unobserved points. Kind: confusing. Fixed as guidance in `skills/write/references/drafting.md` (join points of one kind; tell the person what was dropped). Owed: whether the limit should be longer is a template question (`standard/templates/note.md`) for the owner.
8. **No way to cite the A4E standard itself** (an N6 risk) until the author gave the governance address. Kind: question. Fixed in `skills/write/references/drafting.md` (cite `docs/governance.md` at a fixed commit by its address, with an excerpt). Owed: a stable, citable identifier for each standard release; it belongs with `standard/releases.json` and the deployment.
9. **N4 treated the frontmatter `tools` version as unsupported**, because the run record has no tool-version field. Kind: rule. Fixed in `skills/write/references/drafting.md` (new "Tool versions": a run record's `runtime` backs the fetching tool; a version only the author states is marked "as the author declared it") and `skills/write/SKILL.md` step 3. Owed: the tool-version field (Implement item 3).
10. **Spelling out short terms (C-R6) easily broke the 26-word limit.** Kind: confusing. Fixed in `skills/write/references/style.md` rule 6 (drop a term the sentence does not need, or split it).
11. **A citation claim with only a locator passed the script checks with a notice but failed N4** when the source was not bundled. Kind: rule. Fixed in `skills/write/references/drafting.md` (give the excerpt as well whenever you have the source's words).
12. **The 3-sentence Context limit pushed a needed sentence out** when a fix needed one. Kind: confusing. Fixed as guidance in `skills/write/SKILL.md` step 3 (replace the weakest sentence or move background to its section). Owed with item 7: the limit itself is the template's.
13. **Step 8 treated "round 3 reached" as a hard stop** even when the last missing item was a one-line fix already made in a round that `revision` discarded for unrelated regressions. Kind: confusing. The stop stays (three rounds is a rule). Fixed in `skills/write/SKILL.md` step 8: give the person the exact change when it is known, so they make it, run `check` and go to `a4e:review`.
14. **Step 6's rule "revise against the `missing` items only" was right, but easy to miss**; taking advisory suggestions in round 3 caused the regression. Kind: rule. Fixed in `skills/write/SKILL.md` step 6 (a bold rule, with why, and that it matters most before round 3).
15. **The author had to say what "A4E" stands for** (from the log), to define it on first use (C-R6). Kind: question. Fixed in `skills/write/references/drafting.md` (A4E stands for AI for Everyone). Owed: the governance document does not state the expansion; once it does (`docs/governance.md`, owner), drafting.md can point to it.
16. **Write read `lib/refs.mjs` and the bundled checks** to learn the observation-claim schema and how an address is checked (from the log). Kind: question. Fixed by items 4 and 6: the example and the methods are now in the skill.
17. **Other rule slips** (from the log): the draft was read with `grep` and compared with `cmp` against snapshots, edits were made with `sed` and `python` rather than the Edit tool, and `docs/governance.md` was read from a saved copy of `show` output. Kind: rule. No change: the rules are stated in `skills/write/SKILL.md`; the owed evaluation set measures slips.

## Review

1. **`prepare` did not name the handle it used or its source.** Kind: question. Fixed in `bin/a4e.mjs` and `lib/config.mjs` (`findHandle`; every status object prints `handle` and `handle_from`) and `skills/review/SKILL.md` step 2.
2. **Step 1's author check meant opening `index.md`**, which shows body text; there was no frontmatter-only command. Kind: slow. Fixed in `skills/review/SKILL.md` step 1 (`show --numbered --head 30`, read only to the closing `---`).
3. **Step 3 assumed the runner can start agents**, with no hand-off path. Kind: confusing. This came from the test setup, not the skill. `skills/review/SKILL.md` step 3 now says to stop, leaving the session open, rather than answer the checks itself.
4. **Step 3 did not say to create `.a4e/review-outputs/<sessionId>/`.** Kind: question. Fixed in `skills/review/SKILL.md` step 3.
5. **`finish` printed the whole scorecard**, and step 5 gave no way to pull the decision, failed items, scores and summaries. Kind: slow. Fixed in `skills/review/SKILL.md` step 5 (the exact fields to read). Owed: a short form of the output. Reshaping what `prepare` and `finish` print would change a contract other callers read; it belongs in `bin/a4e.mjs` with an owner decision.
6. **Step 6's count of failed rounds had no command.** Kind: question. Fixed in `skills/review/SKILL.md` step 6 (below round 5 no count is needed; from round 5 read each round's `decision`).
7. **The skill did not say the sandbox is removed after `finish`.** Kind: question. Fixed in `skills/review/SKILL.md` step 4.
8. **Review ran extra commands** (`git status`, `find`, `stat`, `sha256sum`, a `grep` that printed one line of the body) to confirm the frozen content held the author's last fix (from the log). Kind: question. Fixed in `skills/review/SKILL.md` step 5: compare `scorecard.fingerprint` with `a4e fingerprint <folder>`; equal means the same content.

## Contribute

1. **Step 5 hands off to Review, whose `cached` branch says "stop"**, while Contribute must go on; which stop wins was unstated. Kind: confusing. Fixed in `skills/contribute/SKILL.md` step 5 (run Review through its step 5; Contribute's order wins).
2. **`review prepare` on `cached` printed the whole scorecard (about 300 lines)** just to give the decision. Kind: slow. Fixed in `skills/contribute/SKILL.md` step 5 (read only `round`, `decision` and `failed`). Owed: the short output form (Review item 5).
3. **`scan` printed nothing on exit 0.** Kind: confusing. Fixed in `bin/a4e.mjs` (`safety scan: nothing found in <n> files`) and `skills/contribute/SKILL.md` step 2.
4. **The skill said `submit` prints `pull request opened: <address>`**; it also prints the branch and commit, the `a4e.yaml` record and that the clone is back on main. Kind: confusing. Fixed in `skills/contribute/SKILL.md` step 6 and `skills/contribute/references/pull-request.md` (all four lines).
5. **The dry-run `handle` was null though gh was signed in**, while the planned body named the handle. Kind: confusing. A dry run makes no network call by design, so it never asks gh. Fixed in `bin/a4e.mjs` (`handle_from` follows `handle` and says why it is null) and `skills/contribute/SKILL.md` step 1 (the `@` names in the body are the authors in `index.md`).

## Found by the controller

1. **CI: six site tests assumed the published `content/` had no contributions**, so the first contribution failed `pr-tests`. Kind: slow. Fixed in pull request #4 (merge 8cc0e17), before this page.
2. **The fetched file has 85 lines by `wc -l`, but the Evaluator reported 86 in one round** (counting after the trailing newline). Kind: confusing. Harmless and left as it is: `show --numbered` and the scan count lines the same way, so locators taken from `show` are right.
