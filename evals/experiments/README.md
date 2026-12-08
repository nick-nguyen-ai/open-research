# The review-gate comparison

A4E's first Technical report (Task 67) compares the review gate with and without its reviewers on the calibration cases (owner decision 23). This folder holds that comparison's design, committed before the calibration run it scores (Task 58 Step 3), so the report need not call it post hoc.

## The design

- **Question.** What do the reviewers add over the script checks, and at what cost, on the calibration cases?
- **Baseline.** The script checks alone: `calibrate.mjs --arm scripts`, which scores every case from the validator and calls no model.
- **Treatment.** The script checks plus the reviewer scorecards of the accepted calibration candidate: `calibrate.mjs --arm scripts-and-reviewers`, which re-scores the reviewer runs Task 58 Step 3 stored and makes no new run. The accepted candidate is chosen, and rewording stopped, on development and gold results alone; the report gives every calibrated candidate's held-out result beside it.
- **Framing.** The baseline's zero on reviewer defects holds by construction, since the validator answers no reviewer check. Its clean figures hold by construction too: calibrate refuses a reviewer case that fails a script check, so the scripts arm passes every clean run. Neither is evidence. What the comparison shows is which reviewer defects the reviewers catch, at what false-failure rate on clean cases, and at what cost.
- **Answer.** It is decided on the held-out set alone: at least 8 of its 15 reviewer defect cases caught, each caught in at least 2 of its 3 runs (a run not scored counts as not caught), and at least 6 of the 9 runs of its 3 clean cases decided pass (a run not scored counts as not pass). Development results are description only, and strong and weak gold cases are reported apart.

`plan.md` gives the exact commands, the metric, the data and the success criterion. `plan-2.md` is the same plan with only its Evaluation data changed, after three calibration bases were corrected (owner decision 40); the runs follow `plan-2.md`.

## The work folder and its copies

The work folder is `.a4e/work/review-gate-report/`, made once at the repository root with `a4e work init . --id review-gate-report --type technical-report`. Task 67 resumes it and never runs `work init` for it again. Git ignores `.a4e/`, so nothing in the work folder is committed. The committed record is the copies:

- `plan.md` here is byte for byte the work folder's `evidence/plan.md`.
- `plan-2.md` here is byte for byte the work folder's `evidence/plan-2.md`.
- `labels.csv` here is byte for byte the work folder's `evidence/labels.csv`.

`.gitattributes` here keeps these files LF on every checkout. Without it, a Windows checkout with `core.autocrlf` would change their bytes, and so their hash.

The first plan, `plan.md`, has the sha256 `89a2d34afd5c23b4dee14aea798aa388d221265f79600e893f7d610ccae9ed1c`. The owner's stand-in approved it (owner decision 39), and it is frozen: it is never edited (`toolkit/plugins/a4e/skills/implement/references/experiment-plan.md`).

After that approval, and before any counted calibration run, an audit found that three written bases did not match their clean label, and they were corrected (owner decision 40). The cases' version therefore changed, and that change went into `plan-2.md`. Its sha256 is `f6e0f2ca6be942fe97dafc7a87eaf1c081b3fab7b7e5f7c2249fb7f6d1c25b19`.

- **What differs.** Only the Evaluation data section: the cases' version (commit 6025568), the disclosure of why the bases changed, and smoke run 3 under "Not used". The question, commands, metric, data split, hypothesis and thresholds are word for word the first plan's, and a test checks this.
- **Which plan the runs name.** The runs follow `plan-2.md`: each run input names `experiment_plan: plan-2.md`, and each run record's `experiment_plan.sha256` must equal `plan-2.md`'s. A record with another hash was made under another plan.
- **Approval.** No run is made until the owner's stand-in has approved `plan-2.md` at that sha256, an approval logged in `docs/owner-decisions.md`. The Technical report says `plan-2.md` was made after the first plan's approval, before any counted run, and why.

## The runs

The runs come after Task 58 Step 3, once its accepted candidate is released into `toolkit/plugins/a4e/standard/`. Each is made once, through `a4e run`, from the repository root of the checkout that holds the run root `evals/review/runs/`, with no uncommitted change.

1. **Check the candidate first.** Run the plan's baseline command with `--dry-run` added. It prints `candidate standard: <hash>` and calls and writes nothing. Compare that hash with the one the complete calibration report under `evals/review/reports/` names for the accepted candidate. If they differ, the stored runs are not this candidate's: make neither run.
2. **Write the run inputs.** Each run's input, `.a4e/run-inputs/review-gate-report/<run id>.yaml`, names the plan and lists under `data:` each data source the plan's Evaluation data section names, each with the one classification that section gives (`references/experiment-plan.md`, section 6):

   ```yaml
   schema: a4e/run-input@1
   experiment_plan: plan-2.md
   data:
     - name: evals/review/cases.yaml and the case folders it names (the 59 cases of the plan's --cases list)
       version: as of commit 6025568, which corrected three bases (cases.yaml last changed in 6c415ba)
       access: this repository
       classification: "public: written cases and two published contributions, no customer text"
     - name: evals/experiments/labels.csv
       version: as committed with plan-2.md (unchanged since plan.md)
       access: this repository
       classification: "public: written cases and two published contributions, no customer text"
     - name: evals/review/runs/<first 12 characters of the candidate's hash>/ (the stored validator results and reviewer runs)
       version: as the calibration of the accepted candidate (Task 58 Step 3) leaves them
       access: evals/review/runs/, which git ignores, on the machine that ran the calibration
       classification: "public: written cases and two published contributions, no customer text"
   ```

3. **Make the runs**, the baseline first:

```bash
node toolkit/plugins/a4e/bin/a4e.mjs run --work-dir .a4e/work/review-gate-report --role baseline --id baseline-01 \
  --input .a4e/run-inputs/review-gate-report/baseline-01.yaml --watch evals/review/runs -- <the plan's baseline command>
node toolkit/plugins/a4e/bin/a4e.mjs run --work-dir .a4e/work/review-gate-report --role treatment --id treatment-01 \
  --input .a4e/run-inputs/review-gate-report/treatment-01.yaml --watch evals/review/runs -- <the plan's treatment command>
```

- **Why `node`, not `npm run calibrate`.** `a4e run` starts the command with no shell, and on Windows `npm` is a `.cmd` program, which needs one. The two forms run the same script.
- **Why `--cases` lists every case.** With `--cases`, each report is written under `evals/review/runs/<hash 12>/reports/`, which git ignores. Without it, the treatment would try to write the complete report `evals/review/reports/<hash 12>.md`. Task 58 Step 3 has already written that file, and calibrate never overwrites a report, so the treatment would be refused.
- **Why no `--max-cost`.** With every reviewer run already stored, no model is called. A missing run makes calibrate refuse, with exit 2, before any model call.

## labels.csv

`node evals/experiments/labels.mjs` writes `labels.csv`, and `--check` compares without writing. A test regenerates it and compares it byte for byte. It has one row per case the plan's `--cases` list names, and per check that case's label is about:

```text
case,check,defect_present,labeller,date
```

- **What the rows hold.** The labels are read from `evals/review/cases.yaml` through `loadCases`, never typed again.
  - A defect case has a row for each check its `expected` lists, with `defect_present` true. Where a defect lists two checks (`baseline-different-data` in a Note: N5 or C-R4), the rows are alternatives: failing either catches the defect.
  - A clean case has one row, check `all`, `defect_present` false: its label is that no check fails.
  - A gold case would have a row for the check it measures, read through `loadGoldCases`. `evals/review/gold/` holds none, so there is no gold row.
- **Who labelled what.** No person labelled a case. Each label follows from how its case was made ("How the labels were fixed" in `evals/review/README.md`), so the labeller is that construction. The date is the date of the commit that fixed the label in `cases.yaml`. That file changed in two commits, both on 2026-12-07:
  - `761d000` (Task 56) fixed 31 labels still in use, labelled `construction (Task 56; commit 761d000)`.
  - `6c415ba` (Task 56 fix round 1) added 25 cases and relabelled 3, labelled `construction (Task 56 fix round 1; commit 6c415ba)`.
  - The 3 relabelled cases are `tr-clean-1-generic-limitations` (C-R5 to T11), `note-clean-1-baseline-different-data` (N5 to N5 or C-R4) and `note-clean-1-invented-citation` (C-R4 and N6 to C-R4).
  - The plan's frontmatter gives the same labeller for the whole set and the same date.
- **Where that record lives.** `loadCases` refuses a field it does not know, so the labeller and date live in `labels.mjs` (`FIXED`), not in `cases.yaml`. `LABELS_SHA256` there is the hash of the labels those two commits fixed. If a label is corrected later, the generator stops until the correcting commit is added, so no label is ever credited to a commit that did not fix it.
- **Gold cases.** A gold case would take its labeller and date from the editor and date of the ruling its record names, or `unknown` where the ruling gives neither. No source used here gives `unknown`.

## Not measured, and owed

- **Workflow timing is not measured** (owner decision 23). This comparison says nothing about whether the plugin saves an author time.
- **Owed in Task 78:** the timing analysis (`analyse-timing.mjs`, `timing.csv`) and the Write ablation (`ablation.mjs`, the `EVAL_A4E_EVALUATOR` switch, `claude plugin eval` runs). The ablation stays blocked until `claude plugin eval` can let `a4e` write in its workspace (owner decision 21).
