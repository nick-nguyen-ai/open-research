# Review calibration cases

This folder holds the cases that measure the Review skill's reviewers against the script checks, and the defect injection that makes them. Task 57 adds the calibration mode of `review prepare`, and Task 58 adds the scoring and the calibration procedure to this README. No model is called here: `npm test -w evals/review` runs the script checks on every case.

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

## The development and held-out sets

Sets are assigned by base contribution, never by case, so that no base contribution is in both sets (N64). The split was chosen before any calibration run, and it is committed with the cases.

| Set | Base contributions | Cases |
| --- | --- | --- |
| held-out | `faq-near-duplicates` (Technical report, `cases/technical-report/clean-1`), `segmenter-counts-sentences` (Note, `cases/note/clean-1`), `find-duplicate-prompt-keys` (Tutorial, `cases/tutorial/clean-1`) | 32: each written base's clean case and every defect that applies to it |
| development | `helpdesk-ticket-routing` (Technical report, `cases/technical-report/clean-2`), `paper-orchestra-limitation-instruction` (Note, `cases/note/clean-real-1`), `publish-your-first-note` (Tutorial, `cases/tutorial/clean-real-1`) | 27: each base's clean case and every defect that applies to it (12, 8 and 7) |

### Only development misses lead to a reword

This is the rule for calibration (Task 58), and it replaces the plan's step that moved a held-out base to the development set after a reword:

- Only a miss on a development case can lead to a check being reworded.
- A miss on a held-out case is reported apart from the development results (owner decision 23) and never leads to a reword, of that check or of any other.
- So no base contribution ever moves between sets, and the held-out set keeps one base of each type for as long as these cases are used.

Why this split:

- **Each set holds every type, with script and reviewer defects.** The development set is what calibration learns from, so it needs a clean case and defect cases of both kinds for each type; a test checks this. The held-out set needs the same, so that its results test each type.
- **The held-out set holds only written bases that no reviewer has seen.** They were written for this task and never reviewed, so a result on them is not shaped by the current reviewer prompt or checks. They are the honest test of whatever calibration changes.
- **The real bases are development bases.** Both were passed by the current reviewer prompt and checks in their publication rounds. The Note passed its first round; the Tutorial failed rounds 1 and 2 and its text was edited before round 3 passed it (each `SOURCE.md`). A clean result on them says little about false failures, so they cannot be a held-out test. Their defect copies are new text to the reviewer, so they are fair cases to calibrate on.
- **A second written Technical report gives the development set a Technical report.** The only real Technical report arrives in Task 67, after the first calibration run. `cases/technical-report/clean-2` is another workflow, with other data and numbers, so calibrating on it does not teach the reviewer the held-out report. When Task 67 adds the real report, it joins the development set.

## Publication reviews are never part of a case (N77)

A contribution's `reviews/` folder holds the scorecards of its publication rounds, which say what the reviewers decided. A case is a calibration input, so it never holds them. The two real bases were copied without their `reviews/` folders, and the written bases never had one. `inject` refuses to copy a `reviews/` folder even if one appears, and a test checks that no base holds one.

## The `as_of` date

Check U9 needs a Tutorial's Tested on date to be within six months of today, so a Tutorial case would expire. Every case therefore carries `as_of`, and everything that runs the script checks on a case passes it as `today`: the tests here, calibration `prepare` (Task 57) and `calibrate` (Task 58). No test depends on the real date. With the real date, U9 would refuse the real Tutorial from 2027-06-07 and the written one from 2027-06-08.

## Line breaks

A Windows checkout with `core.autocrlf` gives the case files CRLF line breaks. `inject` reads every file it edits with LF and writes LF back. The fingerprint and the script checks read both alike, and a test injects every defect into a CRLF copy of each base.
