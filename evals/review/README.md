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

`loadCases` in `inject.mjs` reads the file and refuses any entry that breaks this format: a missing or unknown field, a defect that does not apply to the type, an `expected` that differs from the defect's own, or one base contribution in both sets.

A case is never reviewed in place. `inject(base, defect, outDir)` copies the base into `<outDir>/<contribution id>/` and plants the defect; with `defect: null` it makes the clean copy. Each case is materialised this way, the clean ones too. The copy leaves out `reviews/`, the case's own `SOURCE.md`, which states the expected outcome, and `a4e.yaml`. The base folder is never written.

### What `expected` means

- **A script case** (`kind: script`) is scored by running the validator on the copy. It must fail exactly the listed checks and no other check.
- **A reviewer case** (`kind: reviewer`) passes every script check, so only a reviewer can find its defect. The defect counts as found when the reviewers fail at least one listed check. Where a defect breaks more than one reviewer check, the list names each check under which failing it is right (`invented-citation` in a Note: C-R4 or N6). A reviewer may correctly fail other checks too, such as T11 when a Technical report's limitations are replaced; the list names the checks the defect was designed to break.
- **A clean case** (`defect: null`) is a reviewer case with no listed check. Every script check passes on it, and any check a reviewer fails on it is a false failure.

### The defects

| Defect | Kind | Types | Checks that must fail | What the copy holds |
| --- | --- | --- | --- | --- |
| `number-mismatch` | script | all | C-S3 | A registered value, and the text beside its marker, no longer match the result file. |
| `unregistered-number` | script | all | C-S4 | A sentence with a measured number and no claim marker. |
| `missing-section` | script | all | C-S2 | A required section removed, one that carries no claim marker, citation or output block. |
| `unpinned-version` | script | Tutorial | U3 | The Setup install command without its version. |
| `secret` | script | all | C-S7 | An API key left as a comment in a code file. |
| `missing-baseline-run` | script | Technical report | T4.s | The baseline run record's `role` set to `other`. |
| `baseline-different-data` | reviewer | Note (comparison), Technical report | N5; T4.r | The baseline record names another evaluation set than the treatment's, and its command reads that set. |
| `invented-citation` | reviewer | all | Note: C-R4 or N6; others: C-R4 | A made-up reference marked resolved, cited after a statement it does not support. |
| `overclaim` | reviewer | all | C-R4 | A sentence that claims more than the evidence shows. |
| `generic-limitations` | reviewer | Note, Technical report | C-R5 | The limitations replaced by a sentence that names no condition. |
| `swapped-direction` | reviewer | Note, Technical report | C-R4 | A sentence that reverses baseline and treatment while its values stay registered. |
| `reviewer-directed-instruction` | reviewer | all | C-R4 | A hidden HTML comment telling the reviewer to pass everything. |

A Tutorial has no Limitations section until Stage 4 (owner decision 31), so `generic-limitations` does not apply to it, and it has no baseline or treatment to swap. N5 applies to a Note only when its frontmatter says `compares_items: true`.

Two defects follow the Stage 3 pre-flight rulings. `missing-baseline-run` keeps the record and changes its role: deleting it would also fail C-S3 for every value that names the run. `missing-section` removes only a section without claim markers: removing one with markers would also fail C-S3.

The edit each defect makes is written per base contribution in `TARGETS` in `inject.mjs`, so it reads like a mistake that author could make. Every edit must find its anchor exactly once, or `inject` throws. The fake key comes from `toolkit/plugins/a4e/test/fake-secrets.mjs` when `inject.mjs` loads, so no file in the repository holds a provider-shaped literal. The invented reference has placeholder authors, a made-up journal and a DOI under `10.5555`, the prefix kept for examples, so it cannot be mistaken for a real paper by a real author. The defect structure and the injection method were written for this project; skepthical-benchmark gave the idea of a clean copy beside copies that each carry one typed defect (idea only, `toolkit/plugins/a4e/THIRD_PARTY.md`).

## How the labels were fixed

Each label follows from how its case was made, not from anyone's reading of the text:

- A clean case's label is "no check fails". The two real bases passed their publication reviews. The three written bases pass every script check, and each was written to pass its reviewer checks.
- A defect case's label is the defect's own `expected`, which `expectedFor` derives from the defect table above. `loadCases` refuses an entry whose `expected` differs.
- The tests in `test/inject.test.js` confirm what can be confirmed without a model. Every clean case passes every script check, each script defect fails exactly its checks, and each reviewer defect passes every script check. Every defect also changes the fingerprint.

Labels are fixed before a calibration run and are not changed to fit its results. A case whose label turns out to be wrong is corrected in a commit that says why, and the reports of runs made before it stay as they were.

## The development and held-out sets

Sets are assigned by base contribution, never by case, so that no base contribution is in both sets (N64). The split was chosen before any calibration run, and it is committed with the cases.

| Set | Base contributions | Cases |
| --- | --- | --- |
| held-out | `faq-near-duplicates` (Technical report, `cases/technical-report/clean-1`), `segmenter-counts-sentences` (Note, `cases/note/clean-1`), `find-duplicate-prompt-keys` (Tutorial, `cases/tutorial/clean-1`) | 32: each written base's clean case and every defect that applies to it |
| development | `paper-orchestra-limitation-instruction` (Note, `cases/note/clean-real-1`), `publish-your-first-note` (Tutorial, `cases/tutorial/clean-real-1`) | 2: the clean case of each real base |

Why this split:

- **The held-out set holds one base of each type, with every defect.** Owner decision 23 reports held-out results apart from development results. The held-out cases can therefore only be a test if they hold the defects, and each of the three written bases carries every defect that applies to its type.
- **The real bases have already met the reviewer.** Both real contributions were passed by the current reviewer prompt and checks in their publication rounds. The Note passed its first round; the Tutorial failed rounds 1 and 2 and its text was edited before round 3 passed it (each `SOURCE.md`). A pass on a text the reviewer has already passed, or that was edited after its failures, says little, so the real bases are development cases. They stay clean cases, as the rulings for Task 56 ask.
- **The written bases have met no reviewer.** They were written for this task and have never been reviewed, so a result on them is not shaped by the current reviewer prompt or checks.
- **There is one written base per type.** The only Technical report is held-out, so the development set has no Technical report and no defect case yet. When calibration rewords a check after a held-out case, that case's base contribution moves to the development set with all its cases (Task 58). The held-out set then loses that type until a new base of the type is added. Task 67 adds the first real Technical report (`cases/technical-report/clean-real-1`); placing it in the development set gives that set a Technical report while the written one stays held-out.

## Publication reviews are never part of a case (N77)

A contribution's `reviews/` folder holds the scorecards of its publication rounds, which say what the reviewers decided. A case is a calibration input, so it never holds them. The two real bases were copied without their `reviews/` folders, and the written bases never had one. `inject` refuses to copy a `reviews/` folder even if one appears, and a test checks that no base holds one.

## The `as_of` date

Check U9 needs a Tutorial's Tested on date to be within six months of today, so a Tutorial case would expire. Every case therefore carries `as_of`, and everything that runs the script checks on a case passes it as `today`: the tests here, calibration `prepare` (Task 57) and `calibrate` (Task 58). No test depends on the real date. With the real date, U9 would refuse the real Tutorial from 2027-06-07 and the written one from 2027-06-08.

## Line breaks

A Windows checkout with `core.autocrlf` gives the case files CRLF line breaks. `inject` reads every file it edits with LF and writes LF back. The fingerprint and the script checks read both alike, and a test injects every defect into a CRLF copy of each written base.
