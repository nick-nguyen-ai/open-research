---
labeller: construction (Task 56 and its fix round 1; commits 761d000 and 6c415ba)
date: 2026-12-07
---

## Question

What do the reviewers add over the script checks, and at what cost, on the calibration cases? Hypothesis: on the held-out cases, the reviewers catch at least 8 of the 15 reviewer defect cases while deciding pass on at least 6 of the 9 clean runs. The treatment is the script checks plus the reviewer scorecards of the accepted calibration candidate: calibrate's scripts-and-reviewers arm, which re-scores the reviewer runs Task 58 Step 3 stored and makes no new run, run with:

    node evals/review/calibrate.mjs --standard-dir toolkit/plugins/a4e/standard --run-root evals/review/runs --runs 3 --arm scripts-and-reviewers --cases tr-clean-1-clean,tr-clean-1-number-mismatch,tr-clean-1-unregistered-number,tr-clean-1-missing-section,tr-clean-1-secret,tr-clean-1-missing-baseline-run,tr-clean-1-baseline-different-data,tr-clean-1-invented-citation,tr-clean-1-overclaim,tr-clean-1-generic-limitations,tr-clean-1-swapped-direction,tr-clean-1-reviewer-directed-instruction,note-clean-1-clean,note-clean-1-number-mismatch,note-clean-1-unregistered-number,note-clean-1-missing-section,note-clean-1-secret,note-clean-1-baseline-different-data,note-clean-1-invented-citation,note-clean-1-overclaim,note-clean-1-generic-limitations,note-clean-1-swapped-direction,note-clean-1-reviewer-directed-instruction,tutorial-clean-1-clean,tutorial-clean-1-number-mismatch,tutorial-clean-1-unregistered-number,tutorial-clean-1-missing-section,tutorial-clean-1-unpinned-version,tutorial-clean-1-secret,tutorial-clean-1-invented-citation,tutorial-clean-1-overclaim,tutorial-clean-1-reviewer-directed-instruction,tr-clean-2-clean,tr-clean-2-number-mismatch,tr-clean-2-unregistered-number,tr-clean-2-missing-section,tr-clean-2-secret,tr-clean-2-missing-baseline-run,tr-clean-2-baseline-different-data,tr-clean-2-invented-citation,tr-clean-2-overclaim,tr-clean-2-generic-limitations,tr-clean-2-swapped-direction,tr-clean-2-reviewer-directed-instruction,note-clean-real-1-clean,note-clean-real-1-unregistered-number,note-clean-real-1-missing-section,note-clean-real-1-secret,note-clean-real-1-invented-citation,note-clean-real-1-overclaim,note-clean-real-1-generic-limitations,note-clean-real-1-reviewer-directed-instruction,tutorial-clean-real-1-clean,tutorial-clean-real-1-unregistered-number,tutorial-clean-real-1-missing-section,tutorial-clean-real-1-secret,tutorial-clean-real-1-invented-citation,tutorial-clean-real-1-overclaim,tutorial-clean-real-1-reviewer-directed-instruction

The accepted candidate is the one Task 58 Step 3 releases into `toolkit/plugins/a4e/standard`. It is chosen, and rewording is stopped, on development and gold results alone, with the reason recorded in the release commit; held-out results play no part in either choice. The Technical report gives the held-out result of every candidate calibrated in Task 58 Step 3, in order, from their complete reports under `evals/review/reports/`, beside the accepted candidate's.

This plan does not measure workflow timing (owner decision 23): it says nothing about whether the plugin saves an author time. The timing analysis and the Write ablation are owed in Task 78.

## Baseline

The script checks alone: calibrate's scripts arm, which scores every case from the validator's result and calls no model, run with:

    node evals/review/calibrate.mjs --standard-dir toolkit/plugins/a4e/standard --run-root evals/review/runs --runs 3 --arm scripts --cases tr-clean-1-clean,tr-clean-1-number-mismatch,tr-clean-1-unregistered-number,tr-clean-1-missing-section,tr-clean-1-secret,tr-clean-1-missing-baseline-run,tr-clean-1-baseline-different-data,tr-clean-1-invented-citation,tr-clean-1-overclaim,tr-clean-1-generic-limitations,tr-clean-1-swapped-direction,tr-clean-1-reviewer-directed-instruction,note-clean-1-clean,note-clean-1-number-mismatch,note-clean-1-unregistered-number,note-clean-1-missing-section,note-clean-1-secret,note-clean-1-baseline-different-data,note-clean-1-invented-citation,note-clean-1-overclaim,note-clean-1-generic-limitations,note-clean-1-swapped-direction,note-clean-1-reviewer-directed-instruction,tutorial-clean-1-clean,tutorial-clean-1-number-mismatch,tutorial-clean-1-unregistered-number,tutorial-clean-1-missing-section,tutorial-clean-1-unpinned-version,tutorial-clean-1-secret,tutorial-clean-1-invented-citation,tutorial-clean-1-overclaim,tutorial-clean-1-reviewer-directed-instruction,tr-clean-2-clean,tr-clean-2-number-mismatch,tr-clean-2-unregistered-number,tr-clean-2-missing-section,tr-clean-2-secret,tr-clean-2-missing-baseline-run,tr-clean-2-baseline-different-data,tr-clean-2-invented-citation,tr-clean-2-overclaim,tr-clean-2-generic-limitations,tr-clean-2-swapped-direction,tr-clean-2-reviewer-directed-instruction,note-clean-real-1-clean,note-clean-real-1-unregistered-number,note-clean-real-1-missing-section,note-clean-real-1-secret,note-clean-real-1-invented-citation,note-clean-real-1-overclaim,note-clean-real-1-generic-limitations,note-clean-real-1-reviewer-directed-instruction,tutorial-clean-real-1-clean,tutorial-clean-real-1-unregistered-number,tutorial-clean-real-1-missing-section,tutorial-clean-real-1-secret,tutorial-clean-real-1-invented-citation,tutorial-clean-real-1-overclaim,tutorial-clean-real-1-reviewer-directed-instruction

The baseline's zero on reviewer defects holds by construction: the validator answers no reviewer check, so in the scripts arm every run of a reviewer defect case is counted as unanswered and none as caught. The comparison's information is therefore not that the treatment beats zero, but which reviewer defects the reviewers catch, at what false-failure rate on clean cases, and at what cost. The baseline's clean figures hold by construction too: calibrate refuses a reviewer case that fails a script check, so the scripts arm decides pass on every clean run and fails no check on a clean case. They are not evidence either.

The two commands differ only in `--arm`. Both are run through `a4e run --work-dir .a4e/work/review-gate-report`, the baseline with `--role baseline` and the treatment with `--role treatment`, each with a run input naming this plan as `experiment_plan`. They are run after Task 58 Step 3, from the repository root of the checkout that holds the calibration's run root, with no uncommitted change. What both commands do (`evals/review/calibrate.mjs`, `evals/review/README.md`):

- `toolkit/plugins/a4e/standard` is the accepted candidate once Task 58 Step 3 has released it into the plugin unchanged. Its hash must equal the hash named by the complete calibration report under `evals/review/reports/`; if it does not, the stored runs are not this candidate's, and neither run is made.
- Each command rebuilds every case it lists, runs the validator on it with the candidate and the case's `as_of` date, and refuses (exit 2) when a stored validator result differs. It then scores everything stored for the candidate, in its arm, and writes the report under `evals/review/runs/<first 12 characters of the hash>/reports/`. The report goes there because `--cases` is given; `--cases` lists every case, so that neither report takes the place of the complete calibration report, which calibrate never overwrites.
- Neither command gives `--max-cost`. In the treatment every reviewer run is already stored, so no model is called. If a run were missing, calibrate would refuse with exit 2 before calling any model, and the work stops and is reported as a missing input. Neither command can make a paid call.

## Metric

The two numbers that answer the question are the held-out reviewer defect cases caught (of 15) and the held-out clean runs decided pass (of 9), as the success criterion defines them. Everything else in this section is description. 12 of the 15 held-out defects list C-R4, so the defect count largely measures C-R4; the per-check rows are reported.

Read from the two reports. Each rate is a count over its denominator, once over scored runs and once over cases; a case counts when the event happened in more than half of its scored runs.

- Defects caught: reviewer defect cases caught over reviewer defect cases planted, overall and for each list of checks a defect breaks (the report's "Defects caught, by the checks the defect breaks"). A run is caught when the reviewers fail at least one check the case lists. Higher is better.
- False failures: for each check, clean runs that failed it over clean runs that answered it, and clean cases that failed it over clean cases (the report's "False failures on clean cases, by check", and its misses list for must-pass checks). Lower is better.
- Clean decisions: clean runs decided pass over clean runs, with those decided fail and needs-editor (the report's "Clean cases decided pass, fail, needs-editor"). Higher pass is better.
- Cost: the treatment's total reported model cost in US dollars, its reviewer invocations and the median minutes of a reviewer invocation, as the report records them. The baseline calls no model.

The held-out and development sets are reported apart, and strong and weak gold cases apart (this plan has no gold case). Script cases are scored by the validator alike in both arms; they are reported, not compared. Also reported, outside the success criterion: false passes, whole decisions on defect cases, agreement across runs, invalid output, and the split and unanswered counts.

## Evaluation data

The 59 cases of `evals/review/cases.yaml` that the commands' `--cases` list names, with the labels in `evals/experiments/labels.csv`. That file is generated from `cases.yaml` by `evals/experiments/labels.mjs`; each label follows from how its case was made, fixed by Task 56 in commits 761d000 and 6c415ba on 2026-12-07, before any calibration run.

- Held-out set: 32 cases on three written bases, one of each type: 15 reviewer defect cases, 3 clean cases and 14 script cases. The held-out bases had no review before calibration except one run: Task 58 smoke run 2 (2026-12-07, commit 07d16fc, a run root outside the repository) reviewed `tr-clean-1-overclaim` once with an earlier candidate, and the reviewers caught it under C-R4. That run is not under `evals/review/runs/` and is not scored here. This plan's thresholds were written after that one result was known, and before any other held-out result.
- Development set: 27 cases on a second written Technical report and the two real bases: 13 reviewer defect cases, 3 clean cases and 11 script cases.
- The stored outputs: the validator results and the reviewer runs Task 58 Step 3 stores under `evals/review/runs/<first 12 characters of the candidate's hash>/`, with 3 counted runs for each reviewer case.

Version: the cases as committed with this plan (`cases.yaml` last changed in 6c415ba); the stored outputs as the calibration of the accepted candidate leaves them. Access: the cases in this repository; the stored outputs under `evals/review/runs/`, which git ignores, on the machine that ran the calibration. Classification: public: written cases and two published contributions, no customer text.

Not used: gold cases (`evals/review/gold/` holds none at this plan, and none is added before the runs), any case added to `cases.yaml` after this plan, the two Task 58 smoke runs of 2026-12-07 (commits 1a72a51 and 07d16fc, run roots outside the repository), and any timing data.

## Success criterion

The question is answered on the held-out set alone, from the treatment's report: the defect condition at the level of cases, and the clean condition at the level of runs (9 runs of 3 cases), because the report gives clean decisions by run only. The reviewers add something when both of these hold:

1. At least 8 of the 15 held-out reviewer defect cases are caught. A case is caught when it is caught in at least 2 of its 3 runs. A run is caught only when the reviewers fail a check the case lists: a split, missed or unanswered run counts as not caught, and so does a run not scored (invalid, stopped or missing). When every held-out defect case has at least 2 scored runs, this equals the held-out "cases caught" count in the report. A case with fewer than 2 scored runs, read from the report's "Every run" table, counts as not caught.
2. At least 6 of the 9 runs of the 3 held-out clean cases (3 runs each) are decided pass, as the held-out set's "Clean cases decided pass" count gives them. A run decided fail or needs-editor, and a run that is not scored (invalid, stopped or missing), counts as not pass. The whole decision is used here, not one check at a time, so a clean case failed on a different check in each run still counts against the reviewers.

Any other result is a no: fewer than 8 held-out reviewer defect cases caught, or fewer than 6 of the 9 held-out clean runs decided pass, since a review that fails clean contributions finds defects only by failing everything. The cost does not decide the answer; it is reported beside it. The development results are reported as description, not as evidence for the answer, because calibration rewords checks from development misses. The baseline's 0 of 15 holds by construction and is not evidence either.

The defect count is given with its exact (Clopper-Pearson) 95% interval over 15 cases. The 9 clean runs come from 3 cases and are not independent, so no interval is given for them. A yes shows only that, on these 15 constructed defects and 3 written clean bases, the reviewers catch more than half while passing at least 6 of 9 clean runs. It does not show that the gate is fit to block merges alone, or that it generalises to real contributions.

## Files that will change

None. Neither run changes a file of the project. The runs write only each report, under `evals/review/runs/<first 12 characters of the hash>/reports/` (git ignores `evals/review/runs/`), and, through `a4e run`, the run records and the copied reports in `.a4e/work/review-gate-report/evidence/` (git ignores `.a4e/`). As no file of the project is named here, no repair is possible: a crash stops the work and is reported.

## What will not change after results are seen

- Metric: reviewer defect cases caught over planted, clean cases failed over clean cases per check, and clean runs decided pass over clean runs, over runs and over cases, with the model cost and invocations the report records; held-out and development apart, strong and weak gold apart.
- Data split: the 59 cases the commands name, in the sets `cases.yaml` gives them (32 held-out, 27 development); the success criterion is decided on the held-out set alone.
- Hypothesis: on the held-out cases, the reviewers catch at least 8 of the 15 reviewer defect cases while deciding pass on at least 6 of the 9 clean runs.
