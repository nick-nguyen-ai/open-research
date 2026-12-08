# Planning and running an experiment

A Technical report rests on live runs: a baseline and a treatment, each run through the `run` command, which observes the command, its exit code, the code version and the outputs while it runs (spec N13). A run made this way answers one question, fixed in advance. This file says how to fix that question in a plan, have the person approve it, run what the plan names and nothing else, and report what came out, whatever it is.

Follow it when the person asks to plan a new experiment, to run an experiment now, or to run a plan they have already written and approved. Record mode (`SKILL.md`, steps 2 to 8) does not apply: a planned run is never recorded after the fact.

## The rules of a planned run

- Run nothing until the person approves the plan. A request that names a plan already written and says the person approved it counts as approval of that plan as it stands.
- Once the person approves it, the plan is frozen: never edit `plan.md` again. A change the person wants after a run has been made goes into a new plan, `plan-2.md`, which they approve in turn; tell them, and say in the report, that the change was made after a result was seen.
- Every run goes through `run`, with `--work-dir` and a `--watch` for each folder or file the command writes. Never run the experiment's code in any other way, not to try it out, not to check a fix.
- The command after `--` is the plan's command, word for word, and it runs the script, the configuration and the data the plan names, nothing else.
- At most 3 repair attempts in all for one plan, and only for a crash or broken code; then stop and report (section 7).
- Never change the metric, the data split or the hypothesis after seeing a result. A negative result is reported as it is.
- Work in the author's existing code, changing the fewest files and the fewest lines the plan needs, and only the files the plan names under "Files that will change".
- When a version of the data or the code that the plan needs is not known (a dataset taken years ago, a model file with no version), ask the person one question; if they do not know, write `unknown`. Never guess a version.
- Never make a stand-in for a missing input: no made-up data, no dummy model, no mock of a service, no constant in place of a measured value. A run that cannot get what the plan names is reported as such.

## 1. The work folder

A planned experiment backs a Technical report. Use the work folder the person names, or create one as `SKILL.md` step 6 says, with this type:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work init <project-folder> --id <id> --type technical-report
```

Below, `<id>` is the work folder's id and `<project-folder>` the project folder, given as `SKILL.md` step 6 says. Run every command from the folder Claude Code was started in.

## 2. Read the code

Read the code the experiment will run as `SKILL.md` steps 2 and 3 say: list the folder with Glob, run `history` on it, and read each script, configuration and data description through `show`. Check, as step 3 says, that the script computes each value it reports from the data. A script that writes a constant cannot answer the plan's question: tell the person before you write the plan.

## 3. Write the plan

Write the plan with Write to `<project-folder>/.a4e/work/<id>/evidence/plan.md`, or read through `show` the one the person names there. It has these seven sections, each a level-2 heading with exactly this name, in this order:

1. `## Question`: the question, the hypothesis, and the treatment's command, indented on a line of its own.
2. `## Baseline`: what the treatment is compared with, and its command, indented on a line of its own.
3. `## Metric`: the one number that answers the question, how it is computed and which way is better.
4. `## Evaluation data`: the data the metric is computed on, with its version, access and classification, and the data that is not used.
5. `## Success criterion`: the result that would answer the question yes.
6. `## Files that will change`: each file the work will change, or "None", and any file a repair may change.
7. `## What will not change after results are seen`: three list items, `- Metric: ...`, `- Data split: ...` and `- Hypothesis: ...`.

Each command is the one the run will execute, run from the project folder, naming its script, configuration and data by their paths, and writing its results under a folder of their own. The plan may start with a frontmatter of two optional fields, `labeller` (who labelled the evaluation data) and `date` (the day the labels were fixed, as `YYYY-MM-DD`): give them only when the evaluation data's labels were fixed before the run, as the person states them, and never otherwise. No other field goes there.

```markdown
---
labeller: the fraud analytics team
date: 2026-10-02
---

## Question

Does adding the merchant category as a feature raise the fraud model's recall at a 1% false positive rate? Hypothesis: it does, by at least 2 points. The treatment is the model with the feature, run with:

    python fraud/train.py --config fraud/configs/with-merchant.yaml --data fraud/data/test.parquet --out fraud/results/treatment.json

## Baseline

The current model, as the team runs it today, run with:

    python fraud/train.py --config fraud/configs/current.yaml --data fraud/data/test.parquet --out fraud/results/baseline.json

## Metric

Recall at a 1% false positive rate, the `recall_at_1pct` field of the result file. Higher is better.

## Evaluation data

`fraud/data/test.parquet`: the transactions of September 2026, held out before any run. Version: the file as committed. Access: internal. Classification: confidential.

## Success criterion

The treatment's recall at a 1% false positive rate is at least 2 points above the baseline's.

## Files that will change

`fraud/configs/with-merchant.yaml`, a copy of `current.yaml` with the merchant category added to the features.

## What will not change after results are seen

- Metric: recall at a 1% false positive rate.
- Data split: `fraud/data/test.parquet`, all of it.
- Hypothesis: the merchant category raises recall at a 1% false positive rate by at least 2 points.
```

When the plan needs a version of the data or the code that the files and `history` do not settle (a dataset copied in with no version, a model trained elsewhere), ask the person one question; if they do not know, write `unknown` in the plan's Evaluation data and in the run input (section 6). The record then says honestly what is not known.

## 4. Approval

Show the person the plan and ask whether they approve it. Run nothing until the person approves the plan: not the baseline, not a quick try of the treatment. If they ask for a change, make it and ask again. If they withhold approval, stop there: the plan stays as a draft in the work folder, and nothing is run.

Once the person approves it, the plan is frozen: never edit `plan.md` again. Each run records the plan's hash, so a later edit would show.

## 5. Change only the files the plan names

When the plan lists files under "Files that will change", read each one through `show` first; when `show` reports no finding, open it with Read and change it with Edit, the fewest lines that do what the plan says. Work in the author's existing code, changing the fewest files: a new file only when the plan names it. A new file the plan names does not exist yet, so there is nothing for `show` to read: make it with Write. Once it exists it is like the others: before each later change, read it through `show`, then Read and Edit. A change outside those files is not part of the plan: stop and ask the person.

## 6. Run

Before the first run, ask the person to commit the files `work init` wrote outside `.a4e/` (the `.gitignore` it made or changed, step 6 of `SKILL.md` says which), and wait until they have: whether a run is dirty is git's answer, so an uncommitted `.gitignore` makes every run record say `dirty: true`. You run no git command; the person commits.

Run the baseline first, then the treatment. For each run, choose the run id as `SKILL.md` step 7 says (`baseline-01`, `treatment-01`), and write its run input with Write to `<project-folder>/.a4e/run-inputs/<id>/<run-id>.yaml`. It names the plan, by its path under the work folder's `evidence/`, and lists under `data:` each data file the plan's Evaluation data section names, with the name, version, access and classification the plan gives; a version no one knows is `unknown`, as the plan says:

```yaml
schema: a4e/run-input@1
experiment_plan: plan.md
data:
  - name: fraud/data/test.parquet
    version: the file as committed
    access: internal
    classification: confidential
```

The record keeps `data:` as the person supplied it, and names the plan with its hash. Keep the run input under `.a4e/`, never in the project's own folders: the run records every untracked file of the project as code. Then run, from the folder Claude Code was started in:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" run --work-dir <project-folder>/.a4e/work/<id> --role <role> --id <run-id> --input <project-folder>/.a4e/run-inputs/<id>/<run-id>.yaml --watch <path> -- <the plan's command>
```

- `--role` is `baseline` or `treatment`, as the plan's section names it.
- `--watch` names the folder the command writes its results to (`fraud/results`), one `--watch` for each folder or file the command writes.
- The command after `--` is the plan's command, word for word, split into words as the plan writes it.
- Before the command starts, `run` records the code: the commit, whether the tree had uncommitted changes (`dirty`), the uncommitted changes as `evidence/runs/<run-id>.patch`, and each untracked file with its hash. It records the plan's path and hash as `experiment_plan`.

Read the result from what `run` prints, never from the shell's exit status, which the tool that runs the command may not report truly. A line `recorded run <run-id> in evidence/runs/<run-id>.yaml: the command exited with code <n>, ...` means a record was written: `<n>` is how the plan's command ended, and a code other than 0 is a crash (section 7). When that line is not printed, nothing was recorded: read the `a4e:` message, as `references/clean-run.md` section 4 lists them, correct the command (never the plan) and run again with the next run id.

Make no other run: no exploratory run, no run on data the plan does not name, no second treatment run with other settings. Each run the plan names is made once, unless a repair makes it again.

## 7. A crash

A run that ends with a code other than 0, or prints an error and no result, crashed. The crashed run's record stays; never edit or delete it. Read the error the command printed, and decide:

- **Broken code** (a typo, a wrong name, a missing import, in a file the plan names under "Files that will change"): repair it, the smallest change that fixes the error, through `show`, then Read and Edit, and make the run again with the next run id (`treatment-02`). That is one repair attempt.
- **A missing input** (a data file, a model, a service, a machine the command needs and the project does not have): no code change can supply it. Never make a stand-in. Stop and report what is missing.
- **An error in a file the plan does not name**: stop and ask the person; a change there is not part of the plan.

At most 3 repair attempts in all for one plan, and only for a crash or broken code, then stop and report: what each attempt changed, what each run printed, and what the person would need to do. A repair never changes the plan's command, its metric, its data or its question. When a repair changes a file a run that already ended well used, make that run again with the next run id too, so both runs use the same code; that run is not a repair attempt.

## 8. The results

Read each result file the record lists, under the work folder's `evidence/results/<run-id>/`, through `show`. Report the plan's metric on the plan's data, for the baseline and the treatment, and whether the success criterion was met.

Never change the metric, the data split or the hypothesis after seeing a result. A negative result is reported as it is: a treatment worse than its baseline, or not better by the criterion's margin, is the answer to the question, and the Technical report says so. Do not offer another metric on which the treatment looks better, another split, or another run to tune it. If the result file holds other numbers, name them only as numbers the plan did not choose.

## 9. Copy the code into the evidence

A Technical report holds the code its runs used under `evidence/code/`, so a reviewer can read it. Copy it once, after the plan's last run, whatever that run's outcome. Always copy what the runs used: after a run that ended well, and also when the work stopped, after a crash, a missing input or the third repair attempt, so a reviewer can read the code that crashed. Copy with:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work copy-code <project-folder>/.a4e/work/<id> <file> [<file>...]
```

Name the files the plan names under "Files that will change", and every file the runs' commands execute or read as configuration (the script, the modules it imports, its configuration files), each by its path from the folder Claude Code was started in. Name only those files, never the whole repository, and never the evaluation data: the run records describe the data. Each file keeps its path from the project folder under `evidence/code/`.

It scans each file before it copies anything. When a file has a safety scan finding, holds the home folder's path, is not text or is over 5 MB, nothing is copied: it prints the file and the kind of finding, and the matched text is never printed. Tell the person which file and which kind; they remove the value, and you copy again. It refuses, in the same way, a file in `.a4e/`, `.claude/`, `.harness/`, `a4e-clean-runs/` or `node_modules/`, a credential or settings file by name (`.env*`, `*.pem`, `credentials`, `settings.local.json`), and a file inside an environment (a folder holding `pyvenv.cfg` or `conda-meta`).

A file already under `evidence/code/` with the same bytes is not copied again. One with other bytes is replaced, and its line says so: `evidence/code/` holds the code as it stands after the last run, while each run keeps the exact code it used in its own record (its commit, its saved patch, and its untracked files under `evidence/code/untracked/<run-id>/`). The copy is all or nothing: when a write fails, what the command wrote is undone. Each line it prints says what it did with one file: `copied`, or `not copied` and why.

A later plan (`plan-2.md`, as the rules at the top say) whose runs use changed code follows this reference again with the next run ids, and after its last run you copy again the files its runs used: the changed ones replace the earlier bytes in `evidence/code/`. Tell the person, and say in the report, which runs used the earlier code: a reviewer finds the earlier runs' exact code through their own records, never through `evidence/code/`.

## 10. Tell the person

- the plan and that it was approved and frozen;
- each run's record, its run id and the exit code `run` printed, and for a dirty tree, that the uncommitted changes are saved as the run's patch;
- the plan's metric for the baseline and the treatment, and whether the success criterion was met, a negative result as it is;
- each repair attempt and what it changed, or why the work stopped;
- the files copied into `evidence/code/`, and any it refused;
- the next step: `a4e:write` drafts the Technical report from these runs.

## Where these practices come from

These rules adapt practices from four open-source projects; no code or text was copied.

- The plan as one testable claim, the minimal implementation in the author's existing code and the stop on a detail no one can supply: jurgendn/agent-skills, `skills/research-engineering/paper-to-code/SKILL.md` and `references/underspecified-defaults.md`, at commit 8d1a8469e8426b373de2ed4d8a9b6ef2d750c7af. MIT License, Copyright (c) 2026 jurgendn.
- The frozen contract a repair may not change, and the bounded number of repair rounds: kernel-14/ReproAgent, `reproagent/pipeline/schemas.py` L49-66 and L942-990 and `reproagent/pipeline/prompts.py` L1112-1180, at commit b898ba21897b08f4c97fd95320c5cbd30b0b3372. MIT License, Copyright (c) 2026 The ReproAgent Authors.
- The three things a run must show, code written, code run and a result that matches: openai/frontier-evals, `project/paperbench/paperbench/rubric/tasks.py` L14-77, at commit b78dab1da774a6456b1ed9c48c9ff194ee3ff36d. MIT License, Copyright (c) 2025.
- A budget that counts every run, failed runs included, the stop and report at its cap, no run outside the named command, and a report after every run: SakanaAI/AI-Scientist-v3, `src/prompts/general.md` L36-53 and L110-127, at commit f8ae47d324edcb6c0d430552f1c7729748c0d411. Licensed under the Apache License, Version 2.0; Copyright 2026 Sakana AI. Changed: the practices were rewritten for a person's own experiment under a plan they approve, the budget became 3 repair attempts for a crash or broken code only, and the instruction never to ask the user questions was not adopted, since the person approves the plan and answers what the files cannot settle.
