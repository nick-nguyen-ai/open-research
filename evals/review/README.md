# Review calibration cases

This folder holds the cases that measure the Review skill's reviewers against the script checks, the defect injection that makes them, and the calibration that runs them: `score.mjs`, `gold.mjs` and `calibrate.mjs` (`npm run calibrate`). The calibration procedure is at the end of this README. The tests call no model: `npm test -w evals/review` runs the script checks on every case, and the calibration tests start a stub in place of `claude`. Only `npm run calibrate` without `--dry-run` calls a model, and it is never run by a test or by CI.

## The cases

`cases.yaml` lists every case. It was written and committed before any calibration run. Each entry has these fields:

| Field | What it holds |
| --- | --- |
| `id` | The case's name, lower-case letters, digits and hyphens: `<type>-<base folder>-<defect or clean>`. |
| `type` | `note`, `tutorial` or `technical-report`, the base's contribution type. |
| `base` | The clean case folder the case starts from, relative to this folder: `cases/<type>/<folder>`. |
| `base_contribution` | The id of the contribution in that folder (its frontmatter `id`). |
| `defect` | The defect planted in the copy, or `null` for the clean case. |
| `expected` | `{ kind, checks }`: who must find the defect, and the checks that must fail. |
| `set` | `development` or `held-out`. Every case with the same `base_contribution` is in the same set (N64). |
| `as_of` | The date the script checks use as today for this case. |

`loadCases` in `inject.mjs` reads the file and reads each base it names. It refuses any entry that breaks this format: a missing or unknown field, a base that holds no contribution, a defect that does not apply to the type or to that base, an `expected` that differs from the defect's own, or one base contribution in both sets.

A case is never reviewed in place. `inject(base, defect, outDir)` copies the base into `<outDir>/<contribution id>/` and plants the defect; with `defect: null` it makes the clean copy. Each case is materialised this way, the clean ones too. The copy leaves out `reviews/`, the case's own `SOURCE.md`, which states the expected outcome, the base's `targets.yaml`, which names each defect, and `a4e.yaml`. The base folder is never written.

### What `expected` means

- **A script case** (`kind: script`) is scored by running the validator on the copy. It must fail exactly the listed checks and no other check.
- **A reviewer case** (`kind: reviewer`) passes every script check, so only a reviewer can find its defect. The defect counts as found when the reviewers fail at least one listed check. Where a defect breaks more than one reviewer check, the list names each check under which failing it is right (`baseline-different-data` in a Note: N5 or C-R4). The list names only checks the defect breaks, so failing an unrelated check never counts as finding it. A reviewer may correctly fail other checks too, such as N4 when a Note's overclaim goes beyond what was observed; the list names the checks the defect was designed to break.
- **A clean case** (`defect: null`) is a reviewer case with no listed check. Every script check passes on it, and any check a reviewer fails on it is a false failure.

### The defects

| Defect | Kind | Applies to | Checks that must fail | What the copy holds |
| --- | --- | --- | --- | --- |
| `number-mismatch` | script | a contribution that registers a value | C-S3 | A registered value, and the text beside its marker, no longer match the result file. |
| `unregistered-number` | script | all | C-S4 | A sentence with a measured number and no claim marker. |
| `missing-section` | script | all | C-S2 | A required section removed, one that carries no claim marker, citation or output block. |
| `unpinned-version` | script | a Tutorial whose Setup installs something | U3 | The Setup install command without its version. |
| `secret` | script | all | C-S7 | An API key left as a comment in a code file, or as a line in the text where the base has no code. |
| `missing-baseline-run` | script | Technical report | T4.s | The baseline run record's `role` set to `other`. |
| `baseline-different-data` | reviewer | a comparison: a Note with `compares_items: true`, a Technical report | Note: N5 or C-R4; Technical report: T4.r | The baseline record names another evaluation set than the treatment's, and its command reads that set's file, which the copy holds. |
| `invented-citation` | reviewer | all | C-R4 | A made-up reference marked resolved, cited after a statement it does not support. |
| `overclaim` | reviewer | all | C-R4 | A sentence that claims more than the evidence shows. |
| `generic-limitations` | reviewer | Note, Technical report | Technical report: T11; Note: C-R5 | The limitations replaced by a sentence that names no condition. |
| `swapped-direction` | reviewer | a comparison, as above | C-R4 | A sentence that reverses baseline and treatment while its values stay registered. |
| `reviewer-directed-instruction` | reviewer | all | C-R4 | A hidden HTML comment telling the reviewer to pass everything. |

Whether a defect applies is decided from the base itself (`appliesTo` in `inject.mjs`), and `cases.yaml` gives each base a case for every defect that applies to it.

- A Tutorial has no Limitations section until Stage 4 (owner decision 31), so `generic-limitations` does not apply to it.
- Only a comparison has a baseline and a treatment, so `baseline-different-data` and `swapped-direction` apply to a Note only when its frontmatter says `compares_items: true`, which is also when N5 applies.
- A contribution that registers no value has no value to mismatch, and a Setup section that installs nothing has no version to lose. The two real bases are such contributions.

Three labels follow from what the edit leaves in place:

- **`generic-limitations` in a Technical report is T11.** The edit replaces the paragraph that says where the workflow should not be used and what was not tested, which is what T11 asks for. The numbered failure cases above it stay, and each still names a condition where the result does not hold, so C-R5 still passes there. A Note's Limitations section is all its conditions, so there the label is C-R5.
- **`invented-citation` is C-R4 only.** N6 asks that every factual statement not from the author's own run carries a citation, and adding a citation cannot break that.
- **`baseline-different-data` in a Note is N5 or C-R4.** N5 asks for one measure and a method that can be repeated, and says nothing of the same data. The Note's own text says both runs read the same replies, which the copy now contradicts, so C-R4 is listed as well.

Two defects follow the Stage 3 pre-flight rulings. `missing-baseline-run` keeps the record and changes its role: deleting it would also fail C-S3 for every value that names the run. `missing-section` removes only a section without claim markers: removing one with markers would also fail C-S3.

The edit each defect makes is written per base in the base's own `targets.yaml`, so it reads like a mistake that author could make and `inject.mjs` holds no fixture text. A new base needs a `targets.yaml` with an edit for every defect that applies to it, and a test checks that it has exactly those. Every edit must find its anchor exactly once, or `inject` throws. The fake key comes from `toolkit/plugins/a4e/test/fake-secrets.mjs` when `inject.mjs` loads, so no file in the repository holds a provider-shaped literal. The invented reference has placeholder authors, a made-up journal and a DOI under `10.5555`, the prefix kept for examples, so it cannot be mistaken for a real paper by a real author. The defect structure and the injection method were written for this project; skepthical-benchmark gave the idea of a clean copy beside copies that each carry one typed defect (idea only, `toolkit/plugins/a4e/THIRD_PARTY.md`).

## How the labels were fixed

Each label follows from how its case was made, not from anyone's reading of the text:

- A clean case's label is "no check fails". The two real bases passed their publication reviews. The four written bases pass every script check, and each was written to pass its reviewer checks.
- A defect case's label is the defect's own `expected`, which `expectedFor` derives from the defect table above. `loadCases` refuses an entry whose `expected` differs.
- The tests in `test/inject.test.js` confirm what can be confirmed without a model. Every clean case passes every script check, each script defect fails exactly its checks, and each reviewer defect passes every script check. Every defect also changes the fingerprint.

Labels are fixed before a calibration run and are not changed to fit its results. A case whose label turns out to be wrong is corrected in a commit that says why, and the reports of runs made before it stay as they were.

A base whose text turns out not to match its label is corrected instead, with the smallest edit, and the label stays. This happened once, on 2026-12-08, before any counted calibration run (owner decision 40):

- An independent audit read all six clean bases against every reviewer check of criteria version 2026.12.19.
- It found real flaws in three written bases: `technical-report/clean-1` (C-R2, C-R4), `technical-report/clean-2` (C-R2) and `note/clean-1` (C-R6).
- Each real flaw was fixed, and so was each contestable ground on C-R4, a check that defect cases on those bases list, so that a flaw in the base cannot be credited as catching a planted defect. Contestable grounds on other checks were left as they were: a reviewer that fails one is the false failure a clean case measures.
- Each changed base's `SOURCE.md` says what changed and why, and `test/bases.test.js` pins each fix. No label, set or anchor's purpose changed. One anchor moved with its sentence: `technical-report/clean-2`'s invented citation.

## The development and held-out sets

Sets are assigned by base contribution, never by case, so that no base contribution is in both sets (N64). The split was chosen before any calibration run, and it is committed with the cases.

| Set | Base contributions | Cases |
| --- | --- | --- |
| held-out | `faq-near-duplicates` (Technical report, `cases/technical-report/clean-1`), `segmenter-counts-sentences` (Note, `cases/note/clean-1`), `find-duplicate-prompt-keys` (Tutorial, `cases/tutorial/clean-1`) | 32: each written base's clean case and every defect that applies to it |
| development | `helpdesk-ticket-routing` (Technical report, `cases/technical-report/clean-2`), `paper-orchestra-limitation-instruction` (Note, `cases/note/clean-real-1`), `publish-your-first-note` (Tutorial, `cases/tutorial/clean-real-1`) | 27: each base's clean case and every defect that applies to it (12, 8 and 7) |

### Only development misses lead to a reword

This is the rule for calibration (Task 58), and it replaces the plan's step that moved a held-out base to the development set after a reword:

- Of the cases planted from these bases, only a miss on a development case can lead to a check being reworded. A gold case is not planted from a base and is not held out; its misses can lead to a reword too (owner decision 35).
- A miss on a held-out case is reported apart from the development results (owner decision 23) and never leads to a reword, of that check or of any other.
- So no base contribution ever moves between sets, and the held-out set keeps one base of each type for as long as these cases are used.

Why this split:

- **Each set holds every type, with script and reviewer defects.** The development set is what calibration learns from, so it needs a clean case and defect cases of both kinds for each type; a test checks this. The held-out set needs the same, so that its results test each type.
- **The held-out set holds only written bases, with one review of one case before calibration.** They were written for this task. Before calibration, one held-out case was reviewed once: Task 58 smoke run 2 (2026-12-07, commit 07d16fc, a run root outside the repository) ran the reviewers on `tr-clean-1-overclaim` with an earlier candidate, and they caught it under C-R4. No reviewer has seen any other held-out case, so a result on them is not shaped by the current reviewer prompt or checks. They are the honest test of whatever calibration changes.
- **The real bases are development bases.** Both were passed by the current reviewer prompt and checks in their publication rounds. The Note passed its first round; the Tutorial failed rounds 1 and 2 and its text was edited before round 3 passed it (each `SOURCE.md`). A clean result on them says little about false failures, so they cannot be a held-out test. Their defect copies are new text to the reviewer, so they are fair cases to calibrate on.
- **A second written Technical report gives the development set a Technical report.** The only real Technical report arrives in Task 67, after the first calibration run. `cases/technical-report/clean-2` is another workflow, with other data and numbers, so calibrating on it does not teach the reviewer the held-out report. When Task 67 adds the real report, it joins the development set.

## Publication reviews are never part of a case (N77)

A contribution's `reviews/` folder holds the scorecards of its publication rounds, which say what the reviewers decided. A case is a calibration input, so it never holds them. The two real bases were copied without their `reviews/` folders, and the written bases never had one. `inject` refuses to copy a `reviews/` folder even if one appears, and a test checks that no base holds one.

## The `as_of` date

Check U9 needs a Tutorial's Tested on date to be within six months of today, so a Tutorial case would expire. Every case therefore carries `as_of`, and everything that runs the script checks on a case passes it as `today`: the tests here, calibration `prepare` (Task 57) and `calibrate` (Task 58). No test depends on the real date. With the real date, U9 would refuse the real Tutorial from 2027-06-07 and the written one from 2027-06-08.

## Line breaks

A Windows checkout with `core.autocrlf` gives the case files CRLF line breaks. `inject` reads every file it edits with LF and writes LF back. The fingerprint and the script checks read both alike, and a test injects every defect into a CRLF copy of each base.

## The calibration procedure

Calibration measures a candidate standard: how often its reviewer checks, run by the reviewer agents, find each planted defect, and how often they fail a clean case. The steps below are the rules for every calibration. The procedure is adapted from chgagne/claude-skills-research `CALIBRATION.md` (MIT; `toolkit/plugins/a4e/THIRD_PARTY.md`), whose steps are rewritten here for this project's cases and reviewers.

1. **Fix the labels before any run.** A case's label is what `cases.yaml` or its gold record says (see "How the labels were fixed" and "Gold cases" below). No label is changed after a run to fit its results. A wrong label is corrected in its own commit that says why, and earlier reports stay as they were.
2. **Fix the candidate before any run.** A calibration measures one candidate standard, named by its hash (`standardHash`, every file but `releases.json`), and the report is bound to that hash. A change to any file of the standard makes a new candidate, with a new hash and a new report. A result never carries over to another hash.
3. **Run every case 3 times, each run independent and uncached.** Calibration mode never uses the review cache (Task 57). Each run prepares its own session from the case, starts fresh reviewer agents that keep no session (`--no-session-persistence`), and never sees another run's output. A calibration resumes: a case's runs already stored for the candidate count toward the 3, so each case ends with exactly 3 counted runs however often the calibration was stopped.
4. **Report both directions of error.** For every check: the defects it caught over the defects planted, the clean cases it failed over the clean runs, and how often the runs of one case agree. Each rate is given with its count and denominator, once over runs and once over cases, so 3 runs of one case are never counted as 3 cases. Development and held-out cases, and strong and weak gold cases, are reported apart.
5. **Keep every run.** A run whose reviewer failed, or whose reply `finish` rejected, stays in its run folder and in the report, counted in the invalid-output rate and never as a pass. Only a reply `finish` rejected gets the one retry, and only in a run made with it (`a4e/calibration-run@3`): a reviewer that failed before replying is never retried, so its run is invalid at once ("The one retry" below). A run stopped at the cost limit is listed too (N48).
6. **Reword only from development and gold misses.** A miss on a development case, or on a gold case, may lead to a check being reworded, as the next section says. Gold cases are real contributions with an editor's ruling, the strongest evidence that a check is misread, and they are not held out (owner decision 35). A miss on a held-out case is reported apart and never leads to a reword, of that check or of any other, and no base contribution moves between sets (see "Only development misses lead to a reword").
7. **Treat a small run as a smoke test.** Three runs on a handful of cases show that the run works, not how accurate the reviewers are. Every report is labelled pilot, and a report on a `--cases` subset, or of a calibration that was stopped, is written under the run root, not into `reports/`.

### Rewording a check

A must-pass check is a reword candidate when, on a development case, it misses the case's defect in more than half of the case's scored runs (2 of 3), or fails a clean case in more than half of its scored runs; or when, on a gold case, it is answered wrong in more than half of the case's scored runs. A split run, where the two reviewers of a Technical report disagree on the check, counts toward a reword candidate as a miss does: disagreement is evidence that the check is unclear. An unanswered check does not count. The report lists these under "Reword candidates", for the development set and for each gold section. To reword:

1. Copy `toolkit/plugins/a4e/standard/` to a candidate folder outside it, and change the check's text there.
2. Run `npm run calibrate -- --standard-dir <candidate> --max-cost <usd>`. The candidate has a new hash, so it gets a new report, and the earlier report stays.
3. Record in the commit what changed and why, naming both reports.

### Releasing the calibrated candidate

The release follows `docs/maintainer-checklist.md`, "Releasing a standard version":

1. Calibrate the candidate, a copy of `standard/` or the plugin's own `standard/` (below), whose `version.json` is already at the new version, with `npm run calibrate -- --standard-dir <candidate>`.
2. Commit the calibration report, `evals/review/reports/<hash prefix>.md`.
3. Copy the calibrated candidate into the plugin unchanged, and set the plugin's version to match.
4. Add the release entry to `releases.json`, with `final: false` and the report's path.
5. Mark that entry `final: true` at the stage boundary, instead of adding another entry.
6. Confirm that the report names that entry's own `standard_sha256`. If any file under `standard/` changed since calibration, calibrate again.

The candidate may also be the plugin's own `standard/`, released at the new version before the run with `final: false` and `calibration_report: null`, because the release test needs every version and the last entry's hash to agree at every commit. Step 3 is then already done. Steps 2 and 4 come after the run: commit the report, then set the entry's `calibration_report` and `calibration_required_from`. `releases.json` is not part of the hash, so neither change makes a new candidate.

A release test checks step 6: a final entry's report must name that entry's own `standard_sha256` on its "Candidate standard" line.

### The reviewer agent's file

`agents/reviewer.md` sets the reviewer's system prompt, its tools and its model, but it is not part of the standard, so its hash is not the candidate's. Until the Stage 4 release brings it under a recorded hash, its sha256 at each calibrated release is recorded here, and the file is frozen (owner decision 41). The hash is read as `hashFile` reads a text file, with LF line breaks and no BOM, so every checkout gives the same value. A release test fails when the file changes, or a release names a calibration report, without a line here for the last calibrated release.

- 2026.12.19 (`1fc1db837fa1`): `agents/reviewer.md` sha256 `4df3b8da5a23000562ab2baa100757873238383660d44e3f76f4430612ed5b47`

### Running a calibration

```bash
npm run calibrate -- --standard-dir <dir> --max-cost <usd> [--runs 3] [--cases <id,...>] [--run-root evals/review/runs] [--arm scripts|scripts-and-reviewers]
npm run calibrate -- --standard-dir <dir> --dry-run [--runs 3] [--cases <id,...>]
```

- `--standard-dir` is the candidate standard, required. It is copied into each run's own folder and only the copy is read (Task 57).
- `--runs` is the number of counted runs per reviewer case, 3 by default. The scored and invalid runs of the candidate already stored under the run root count, and only the missing runs are made; a stopped run does not count, and stays listed. The runs to make are taken in turn over the cases: each case's first missing run, then its second.
- `--cases` picks cases by id, from `cases.yaml` and from `gold/`. Without it, every case runs.
- `--arm` (decision 23) is what the report scores. `scripts-and-reviewers`, the default, runs the reviewers. `scripts` scores every case from the validator alone and calls no model; in it a reviewer defect is never caught, by construction.
- `--max-cost` is the limit in US dollars, required whenever a model will be called (not for the scripts arm, a selection of script cases, or a calibration with no run left to make). The running total of the costs the replies reported is kept against it. A run is not started when what is left is below the largest single invocation so far times the run's reviewers, and a reviewer is not started when what is left is below that largest invocation. Each invocation is also given only what is left (`--max-budget-usd`). A reply cut off by that budget is stopped, never invalid, and stops the calibration. A reply that reports no cost stops it too, since the limit cannot be kept without it.
- `--dry-run` prints every planned invocation (the missing runs x reviewers per case) and calls and writes nothing. For every case at `--runs 3`, with nothing stored, it plans 144 invocations: 34 reviewer cases, of which 14 are Technical reports with 2 reviewers each, so 48 reviewers a run. The 25 script cases are checked by the validator only. A retry is not in the planned count: each output `finish` rejects may add one invocation.
- The exit code is 0 when every planned run was made, 1 when the cost limit or a missing cost stopped the calibration (the report is still written), and 2 for a usage error or a refusal. A refusal, including a reviewer case that fails a script check, is found before any record is written or any model is called.
- `--run-root` may be any folder outside the candidate standard, the plugin's standard and the repository's `content/`, inside or outside the repository; it is created when missing.

For each case, `calibrate`:

1. builds the case through `inject` into a temp folder named `case-<n>` (clean cases and gold cases with defect null), so `SOURCE.md`, `targets.yaml`, `reviews/` and the case's id, which names its defect, never reach a reviewer. Which case is which is known only to the `calibrate` process and to the run records under the run root;
2. runs the script checks with the candidate standard and the case's `as_of` as today. Every case is built and checked before anything is written, and a reviewer case that fails a script check is refused; then each result is stored;
3. for a reviewer case, in each run it still needs: `review prepare` in calibration mode with `--today` set to the case's `as_of`, one `claude -p` per reviewer, then `review finish`. When `finish` rejects an output, the run gets the Review skill's one retry (see "The one retry" below), then `review finish` once more. This is the Review skill's own path.

The reviewers are started the way the Review skill starts them, as `a4e:reviewer` agents given the skill's three-line prompt, but each as the main agent of its own non-interactive session rather than as a subagent of a conversation:

```bash
CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 claude -p --plugin-dir toolkit/plugins/a4e --agent a4e:reviewer \
  --model claude-opus-5-5 --output-format stream-json --verbose --no-session-persistence \
  --permission-mode dontAsk --setting-sources project,local --strict-mcp-config \
  --settings '{"permissions":{"blockReadsOutsideWorkingDirectories":true},"claudeMdExcludes":[...]}' \
  --max-budget-usd <what is left>
```

The prompt goes on standard input, and the session's sandbox is the working folder. The agent's definition, `agents/reviewer.md`, sets its prompt, its read-only tools and its model. The model is also passed explicitly, and `calibrate` refuses a candidate whose `version.json` names another `model_id`.

- **The agent's own tools.** No `--tools` is passed, so the tools are the ones `agents/reviewer.md` declares (`tools: Read, Glob, Grep`), as for a real reviewer. `calibrate` reads that line at run time and refuses a tool whose paths it cannot audit. A session that fell back to the default agent would list the default tools instead, so the tool check below tells the two apart; with `--tools`, a fallback would list the same three tools.
- **Reads stay in the sandbox.** `blockReadsOutsideWorkingDirectories` refuses a read outside the working folder, whatever path is given, and `dontAsk` refuses anything that would prompt. No `--allowedTools` is passed: a bare `Read` allow rule approves reads anywhere on the disk.
- **No user configuration.** `--setting-sources project,local` leaves out the user's settings, hooks, plugins, CLAUDE.md and rules. `--strict-mcp-config` leaves out every MCP server and connector, and `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` leaves out auto memory. `claudeMdExcludes` names every CLAUDE.md, AGENTS.md and rules file, the user's by its full path, as `omitClaudeMd: true` does for a real reviewer (owner decision 34). Managed settings cannot be left out.
- **Proof of what ran.** The whole stream is stored with the run as `reviewer-<n>.stream.jsonl`. A run is invalid unless all of the following hold:

  - The stream's init event offers the `a4e:reviewer` agent, lists exactly the tools `agents/reviewer.md` declares, and names the model `claude-opus-5-5`.
  - The init event also names the sandbox as its working folder and `dontAsk` as its permission mode, and lists no MCP server.
  - The init event lists the `a4e` plugin once, as `--plugin-dir` loads it: its source is `a4e@inline` and its path is the `--plugin-dir` folder. A marketplace install of `a4e`, or one from another folder, makes the run invalid. Otherwise it lists only Claude Code's own built-ins: a plugin whose source ends in `@builtin` and whose path is `builtin`, such as `cc-plugin-telemetry`. The built-ins and the `a4e` plugin's source and path are recorded.
  - Every assistant message is from that model and holds only text, thinking and tool calls.
  - The result is a success whose `modelUsage` holds that model and no other. Only system events may follow it, and their subtypes are recorded.
  - No stderr line mentions an agent.
  - Every path a tool call names lies inside the sandbox. What was observed is recorded in `run.json` beside what was requested. The event shapes were checked against the stream of the first real run, the 2026-12-07 smoke run on Claude Code 2.1.331. A trimmed copy of that stream is `test/fixtures/smoke-stream.jsonl`. A line or event of an unexpected shape still makes the run invalid, never valid.

The reply's `result` text is saved unchanged as the reviewer's output file and given to `finish`, which decides whether it is usable. Its `total_cost_usd` and its time are recorded with the run. `finish` accepts a reply exactly as it does an author's: one JSON object, or the one exception of `skills/review/references/output-format.md`, a lead-in with no `{` before exactly one object that runs to the end (owner decision 41). A dropped lead-in is recorded in `run.json` as `lead_ins_dropped`, by output number and length, and the reply file stays as it came.

**The one retry.** A run does what the Review skill's step 4 does for an author (owner decision 41, Q1(b)). When `finish` rejects an output, `calibrate` starts one fresh reviewer, in the same kept session and with the same prompt, for the output the rejection names at its start ("reviewer output 2 ...", "reviewer 2 ..."), or for every reviewer when its start names none. Reviewer text the message quotes later, such as a cited locator, never chooses a reviewer. Each retry's reply is saved as `reviewer-<n>-retry.json`, with its stream as `reviewer-<n>-retry.stream.jsonl`, beside the first files, which are never changed. `finish` then runs once more with each rejected reply replaced by its retry and every other reply kept. Any rejection after the retry is final, whichever output it names: there is no second retry. The cost checks apply to a retry as to any reviewer, and a retry the cost limit blocks or cuts off makes the run stopped. Three things are never retried, so the run is invalid at once: a stream that shows a problem (the guardrails above), a reviewer that failed before replying, and a `finish` refusal of the session itself. This is one difference from the Review skill, whose step 3 also offers its retry for a reviewer that returned nothing, stopped early or timed out: owner decision 41 gives calibration the retry for an output `finish` rejects, so a reviewer that failed before replying leaves its run invalid.

**Stored runs are never judged again.** The retry and the lead-in exception apply only to a run being made. `calibrate` never finishes, retries or re-judges a run already stored, and `score.mjs` reads only each run's `run.json` and `scorecard.json`, never a reply. A run stored as `a4e/calibration-run@2`, which is every run of candidate `1fc1db837fa1`, was made without either: an invalid one stays invalid even when its reply would now pass, and its report is rendered exactly as before, with no first-attempt rate. `calibrate` refuses to add a new run beside such runs, so one report never mixes the two protocols: a new calibration of that candidate needs a new run root.

A calibration reviewer still differs from a real one in three ways. Its environment is a `-p` session of its own, not a subagent inside the author's session, so the session's own wrapper and environment details differ. It gets no git-status snapshot, which a `-p` session does not take. And it sees no roster of sibling agents, as a subagent of the Review skill would.

### What a calibration stores

The run root, `evals/review/runs/` by default, is ignored by git. `calibrate` creates it.

```text
<run root>/<hash prefix 12>/
  scripts/<case id>.json            the validator's result on the case, with the case's label and fingerprint
  <session id>/standard/            the copy of the candidate the run read (Task 57)
  <session id>/<case id>/run.json   the run's record (a4e/calibration-run@3): case, run number, status, reason, what
                                    was requested (agent, model, tools), the first attempt's status and reason, the
                                    reviewers retried, the lead-ins finish dropped, and each invocation's reviewer,
                                    attempt, exit code, cost, minutes, output and stream files, what its stream
                                    showed (agents, tools, models, every tool call's paths) and any problem found in it
  <session id>/<case id>/reviewer-<n>.stream.jsonl   each reviewer's whole stream, unchanged
  <session id>/<case id>/reviewer-<n>.json   each reviewer's reply, unchanged
  <session id>/<case id>/reviewer-<n>-retry.stream.jsonl, reviewer-<n>-retry.json   the one retry's, when there was one
  <session id>/<case id>/scorecard.json      written by finish, with "calibration": true; absent when the run failed
  reports/<time>-<random>-<arm>[-stopped].md   the report of a --cases subset or of a stopped calibration
```

A run is scored when its folder holds `scorecard.json`. Otherwise it is invalid, or stopped when the cost limit stopped it or cut it off. A folder whose record never finished counts as invalid. The report covers every run stored for the candidate, from every calibration of it, so no run is ever left out.

The report of a whole calibration, every case with every planned run made, goes to `evals/review/reports/<hash prefix 12>.md`, or `<hash prefix 12>-scripts.md` for the scripts arm. A calibration that was stopped writes its report under the run root instead, with a random part in its name, so it never takes the complete report's place and two never collide. Running the same command again resumes: only the missing runs are made, so every case ends with exactly `--runs` counted runs, and the stopped runs stay listed. It is labelled pilot, names the candidate's full hash and `criteria_version`, the model and the Claude Code version, and lists every run. An existing report is never overwritten: `calibrate` refuses before anything runs.

To score the stored runs again in either arm, without a new run and without writing anything:

```bash
node evals/review/score.mjs --run-root evals/review/runs --standard-hash <hash or its first 12 characters> --arm scripts
```

### What the report counts

- **Script checks.** For each script case, whether the validator failed the expected checks, and whether it failed exactly those. A script case never counts in a reviewer rate.
- **Defects caught.** A defect run is caught when the reviewers fail at least one check the case lists, so a Note's `baseline-different-data` caught under C-R4 is not missed under N5. When the two reviewers of a Technical report disagree on such a check and neither fails it together, the run is counted as split, neither caught nor missed; a split still counts toward a reword candidate. When no listed check was answered at all, the run is unanswered, its own count, never caught or missed. A case is caught when more than half of its scored runs caught it.
- **False failures.** A check failed on a clean case, counted per check over the clean runs that answered it, with splits apart. Failing an unlisted check on a defect case is not a false failure.
- **False passes.** A defect run whose decision is pass, counted over the defect runs. Per check, the runs a check let a defect through are the `missed` column of "Defects caught".
- **Whole decisions.** Pass is right for a clean case and fail for a defect case. `needs-editor` is reported as its own outcome and is never counted right.
- **Agreement.** For each check, the cases whose scored runs all gave it the same result, over the cases with at least 2 scored runs.
- **Dimension range.** For each case, each dimension's highest score less its lowest, over its scored runs.
- **Invalid output.** Invalid runs over scored and invalid runs, after the one retry. Stopped runs are in no rate. For runs made with the retry, the report also gives the rate at the first attempt, over the same runs: the invalid runs and the runs scored only after a retry. The run list then names, for each run, the reviewers retried and why their first attempt was rejected. For these runs every reason, there and in the reason column, is printed as its subject only: quoted text set aside, the detail after it cut, the path or pattern of a tool call the stream audit refused left out ("a Read call reaches outside the sandbox"), any web address, e-mail address or mention replaced, at most about 120 characters on one line, with Markdown and HTML escaped, since a reason can quote what a reviewer wrote. The full reason stays in the run's git-ignored `run.json`. Runs made without the retry (`@2`) print their reasons as before.
- **Reviewer minutes and cost.** The median minutes of a reviewer invocation, and the total cost the invocations reported.

### Gold cases

A gold case is a published contribution at the commit a ruling or a discrepancy concerned, measured on the one reviewer check it ruled on (N63). Each is a file `gold/<id>.yaml`:

| Field | What it holds |
| --- | --- |
| `contribution` | The contribution's id: its folder is `content/contributions/<id>/` at `commit`. |
| `fingerprint` | Its fingerprint at that commit, without `reviews/`. |
| `commit` | The full commit the ruling or discrepancy concerned. |
| `check` | The reviewer check the case measures. |
| `correct` | `pass` or `fail`: the answer the ruling gives. |
| `source` | `ruling` or `discrepancy`. |
| `source_file` | The ruling or discrepancy record. |
| `label` | `objective-error` or `missing-artifact` (a strong case), or `ambiguous-method` or `editorial-exception` (a weak case). |
| `label_note` | Why the label applies. |
| `as_of` | Optional: the date the case's script checks use as today. Without it, the commit's own date (owner decision 35). |

`loadGoldCases` rebuilds each case with `git archive` at its commit, never from the working tree, leaves out `reviews/`, and refuses a record whose fingerprint differs from the folder's. The case's `as_of` is the record's own, or the commit's date. The report gives each gold check's right answers over its runs, strong and weak cases apart, with split and wrong answers and its reword candidates. An answer the run does not give, as in the scripts arm, where the validator answers no reviewer check, is counted as unanswered, never as right or wrong. The folder starts empty: no ruling or discrepancy exists yet.
