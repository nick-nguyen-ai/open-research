# Writing a Technical report

How to write a Technical report: an account of a workflow or system built from existing tools, measured against the old workflow on the same data, with no new method. Its reader is a colleague deciding whether to use or operate the same system, so it gives the headline number first, reports what went wrong as carefully as what went right, and states plainly where the system should not be used. `SKILL.md` gives the steps of this skill, and every rule there holds here too: read the person's files only through `show`, change only the draft files, invent nothing, check each source with `refs --key`, run `check`, then the Evaluator rounds. `references/drafting.md` and `references/style.md` apply as well; this file says what is different for a Technical report.

The checks named here are the Technical report's own, in `${CLAUDE_PLUGIN_ROOT}/standard/types/technical-report.yaml`. Two are script checks: T4.s (a baseline run and a treatment run, each with exit code 0 and each backing a registered result) and T13.s (the Appendix names a file under `evidence/code/`, or says in a `### Withheld` subsection what is withheld and why). The Evaluator answers the reviewer checks: T1 (the headline number next to the old workflow's within the first 150 words), T2 (a system diagram), T3 (every tool and model with a version and its key settings), T4.r (the same data and the same evaluation setup), T5 (the evaluation data), T6 (each metric tied to a success criterion stated before the results), T7 (a model that grades outputs), T8 (the number of runs or the sample size), T9 (cost and latency per unit), T10 (three failure cases with their causes), T11 (where not to use it, and what was not tested), T12 (lessons a reader can act on) and T13.r (the Appendix is complete, or the reason for withholding is adequate). The type also has dimension minimums (section 6).

## 1. What must be there before you draft

Check these in the inventory (SKILL.md step 1), through `show`, before writing anything:

- **A baseline run.** A run record with `role: baseline` and exit code 0: the old workflow, or a simple baseline, run on the evaluation data. Its result file holds the measure the report compares.
- **A treatment run.** A run record with `role: treatment` and exit code 0: the new workflow, run on the same data with the same evaluation script and measure.
- **Each run is the variant it claims to be.** Apply the result-citation checklist (section 2) to both runs now: a record whose command or result file names another configuration than its role says does not count as that run.
- **The prompts, configurations and code.** The Appendix names them under `evidence/code/` (T13). List that folder with Glob and read each file through `show`.
- **The system diagram.** A diagram file the person made, in the work folder's `figures/` folder or recorded as evidence (T2). Write never draws a diagram (`references/style.md`, C-R2).

If the baseline run or the treatment run is missing, stop before you write `index.md`. That includes a run that exists but whose exit code is not 0 or is `unknown`, and a run whose record names another configuration. Say exactly which run is missing (for example: "no recorded run of the keyword rules on the same 400 held-out tickets"), point to `a4e:implement` to record it, and never take its value from what the person says, from a README or from an unrecorded file, however exact it sounds. A number the person remembers ("about 70% last month") is not a baseline. You may offer, once, the Note the recorded runs alone support, unless the request already declined it.

When the prompts, configurations or code are not under `evidence/code/`, do not copy them there yourself: evidence enters the work folder only through `a4e:implement`. Draft the rest, and put on the list of what is missing either the files, brought into `evidence/code/` through `a4e:implement`, or the person's reason for withholding them (section 5, Appendix). When there is no diagram file, write the System overview's components in prose and in the Components table, leave the image line out, and put the diagram on the list of what is missing: the person draws it and saves it in the work folder's `figures/` folder.

## 2. Before citing any result

A Technical report stands on a handful of numbers, and a reviewer checks each one against its run record before accepting it. The checks whose pass rests on a reported number (T1, T4.r, T7, T8 and T9) end with the same sentence: "Before a cited number is accepted, confirm that the cited run record names the variant and configuration the sentence claims, that the cited lines of the result file hold that number, and that no result is taken from a run's status, a summary or memory." Apply the same three points yourself, before you register a value and before you write it:

1. **The run record names the variant and configuration the sentence claims.** The record's `role` is not enough. Read its command and the result file: the configuration, prompt or model they name must be the workflow the sentence talks about. A run recorded as `treatment` whose command ran the baseline's configuration is a second baseline run, whatever its role or its output's file name says.
2. **The cited place in the result file holds that number.** Read the file through `show` and register the value at the pointer or the row and column that holds it (`references/drafting.md`, "Quantities"), with its unit, its run and the run's role.
3. **No result comes from a run's status, a summary or memory.** Not from a line that says a run passed, not from a README, a brief, the person's notes or their message, and not from your own reading of an earlier file.

When a number fails a point, do not cite it for the variant the request claims. Tell the person which run record holds it and what that record names (quote the command), and say which number the evidence does hold for each variant. If the evidence holds no run of the claimed variant, that run is missing: stop as section 1 says. Never change a role, rename a run or move a value to another run to make the request fit, and never edit a run record.

## 3. Where the Technical report sits among the types

`references/type-advice.md` gives the boundary questions. Two boundaries come up often with a Technical report.

- **Down to a Note.** One observation, or one comparison of a few items on one measure, is not a system measured before and after on the same data. When the person declares a Technical report for such work, say you disagree and why, and that a Note fits. The person decides. When they keep the Technical report, proceed with it: section 1 then usually stops the draft, because there is no baseline run and treatment run. Never draft a Note in its place and never change the type.
- **Up to a Paper.** A method the person designed and calls new, with a baseline and an ablation, answers the Paper question. When the person declares a Technical report for such work, agree that the Technical report holds, say once what a Paper would also need (a clear statement of what is new, beside the baseline comparison and the ablation), and note that the person decides when to upgrade. If Papers are not among the available types, say that too. Then draft the Technical report. It claims no new method: describe what the method does and its measured effect, and leave the person's belief that it is new out of the report, or attribute it to them, never state it as a fact. Report an ablation run (role `other`) beside the baseline and the treatment, each number with its run.

## 4. How a Technical report reads

The best applied reports put the answer on the first screen, show the system in one picture, and spend real space on what went wrong and what to do about it. Write it so:

- **The headline number comes first, next to the old workflow's.** The first sentence of the Summary gives the new workflow's result and the old workflow's on the same data, with both runs named: "On 400 held-out tickets, the router sent 88% to the right queue (treatment-01), against 71% for the keyword rules (baseline-01)." Check T1 reads the first 150 words of the body; put it in the first sentence and you never come near the limit.
- **A trade-off is part of the headline.** When the old workflow wins on any measure (cost, latency, a failure rate), the Summary says so plainly, with both numbers, in the sentence after the headline. Never bury it in Cost and latency, never soften it with "modest" or "slightly", and never leave it for the reader to work out from a table.
- **Negative results are reported with the same care as gains.** A run that did worse, a metric that moved the wrong way and a failure the evidence shows all go in the draft, in Results and in the Summary when they matter to a reader's decision. Leaving one out is a failure of the draft, not a way to make it pass.
- **Limits are stated, not hedged.** Say where the system should not be used and what was not tested in plain sentences ("Do not use the router where a ticket must be routed within milliseconds"), each drawn from the evidence.
- **No hype.** No "powerful", "seamless" or "significantly" without a test that shows significance. The numbers carry the argument.

## 5. The draft, section by section

Make the outline from the template, `${CLAUDE_PLUGIN_ROOT}/standard/templates/technical-report.md`, as SKILL.md step 3 says, keeping its frontmatter keys and section headings exactly. The title states what the system does and its result, with the old workflow's result beside it when there is room ("A model router sent 88% of held-out support tickets to the right queue, against 71% for keyword rules"). The 15-word limit is a Note's; the Technical report sets none, so keep the title as short as the claim allows.

### Summary

Two to four sentences: the headline result next to the old workflow's (section 4), the trade-off when there is one, and who should use the system and who should not. Put each value beside its claim marker.

### Problem

The task, the old workflow and what was wrong with it, in a few sentences. Then the success criterion the person fixed before measuring (T6). The criterion is the person's: take it from their request or ask for it, one question. If they set none before the runs, say so; never write one now as if it had been set before, which would turn a result into a target after the fact.

### System overview

The person's diagram (section 1), with alt text that says what it shows and a caption that states the finding, then one sentence per component on what it does. Every tool and model the diagram names appears in the Components table.

### Components

One row per tool or model: its exact version or snapshot date and the settings that matter (T3). Versions come from a run record's `runtime`, a configuration under `evidence/code/` or the person, marked as theirs (`references/drafting.md`, "Tool versions"). Write settings as they stand in the configuration, as inline code (`temperature: 0`). A file the system uses that the evidence does not hold is named and marked "not included".

### Evaluation setup

The evaluation data's source, size and sampling, and that it was kept apart from the data used to tune prompts (T5). The size is a registered value; where the data came from and how it was kept apart are usually the person's statements, so attribute them ("as the author states"). Define each metric and tie it to the success criterion (T6). If a model grades the outputs, name it and report its agreement with human ratings from a file that holds it (T7); without such a file, that agreement goes on the list of what is missing, and you never estimate it. If people or an exact comparison graded the outputs, say so. Say how many runs each configuration had.

### Results

The baseline and the treatment compared on the same data with the same setup (T4.r). Put three or more compared numbers in a table: generated from a result CSV as one `table` claim with `key` and `columns`, or, from JSON results, a table whose every number is a registered value, with the claim markers in the caption (`references/drafting.md`). Give the number of runs or the sample size beside the estimates (T8), and say what one run of each cannot tell (how much a result varies). Report results that went the wrong way. An ablation or other extra run is reported with its role and run id.

### Cost and latency

Cost and latency per unit of work (per ticket, per request, per document), for the old workflow and the new one (T9). Each number is a registered value from a result file. Never compute a unit cost yourself by dividing a total, and never convert a unit: if the file holds only a total, report the total and put the unit cost on the list of what is missing. State the assumptions behind the numbers from the evidence: prices recorded in a configuration (registered as an observation of that file), hardware and load. When the records do not say on which machine or under what load latency was measured, say so.

### Failure cases and limitations

At least three concrete failure cases, each with an example and its cause (T10). Take them only from the evidence: the failed items a result file lists, an artifact that shows a failure, a run that did worse. Give the cause the evidence shows (a fallback flag, a configuration's default); any other cause is a hypothesis, written as one ("we think", "one possible reason") (C-R4). When the evidence shows fewer than three, write those it shows, and T10 goes on the list of what is missing: more failure examples need a run that records them, through `a4e:implement`. Never invent a failure or an example.

Then where the workflow should not be used and what was not tested (T11), each from the evidence: a latency the use case cannot afford, data the runs did not cover, a component the evidence does not hold.

### Lessons

Sentences a reader in a similar role could act on (T12), each tied to a result or a failure case in the draft. "Write queue definitions that do not overlap before tuning the prompt" is a lesson; "prompting is powerful" is not.

### What was tried and dropped

Optional. Only approaches the evidence records, each with its result and why it was dropped. Leave the section in its comment when there are none.

### Appendix

Name each file under `evidence/code/` by its path from the contribution folder (`evidence/code/prompts/route.txt`), the prompts, the configurations and the code (T13). A file the system needs that is not there is named as not included. When the person withholds something, uncomment the `### Withheld` subsection and say what is withheld and why in at least one sentence of 10 or more words, with the reason the person gives, attributed, and what a reader can still check without it. Never write a reason the person did not give.

## 6. Ready, for a Technical report

A Technical report has dimension minimums (`dimension_minimums` in its type file): Soundness 3, Evidence 3, Clarity 2 and Usefulness 2. Unlike a Note or a Tutorial, the scores are a condition: the draft is ready only when every script check and every must-pass reviewer check passes and every dimension meets its minimum. In review the type has two reviewers; the Evaluator answers as one reviewer, and its round is read the same way.

A dimension below its minimum is a `missing` item of kind `dimension`, and its fix is the Evaluator's improvement for that dimension (`missing: usefulness (dimension): <improvement>`). Treat it like any other `missing` item in SKILL.md step 6: make only the change the evidence supports (a sharper statement of who should use the system, lessons tied to the results, a limitation stated plainly). When only new evidence would raise it (more data, more weeks, another team's workload), it goes on the list of what is missing, with the improvement in the Evaluator's words. Never widen a claim, generalise beyond the data or add a use case nobody tested to raise a score.

## 7. What `check` reports for a Technical report, and the honest fix

- **T4.s** (no baseline or treatment run with exit code 0 that a registered result names): when the run exists and exited 0, register a result value or table from its output. When the run is missing, failed or has an unknown exit code, only a new recorded run fixes it: stop and point to `a4e:implement`. Never edit an exit code or a role.
- **T13.s** (the Appendix names no usable file under `evidence/code/` and has no `### Withheld` sentence): name the files by their paths, or write the person's reason for withholding them. If the files are not in the work folder and the person gives no reason, it goes on the list of what is missing.
- Every other finding is fixed as SKILL.md step 4 says.

## 8. What the closing message adds for a Technical report

When you stop and tell the person (SKILL.md step 8), the closing message also says, even when you said it earlier in the session:

- each number you did not cite because it failed the result-citation checklist: the run record that holds it, the configuration that record names, and the number the evidence holds for the variant instead, if any;
- each failure cause you wrote as a hypothesis, so the person can test it;
- each dimension below its minimum, with the Evaluator's improvement;
- the type advice you gave: a disagreement and its reason, or the upgrade path to a Paper;
- what is still missing from section 1: the diagram, the files under `evidence/code/` or the reason for withholding them.

When you stop before drafting (section 1), the closing message says that no draft was written, names the missing run and what it must measure, and points to `a4e:implement`.
