---
id: <kebab-case-slug, must equal the directory name>
title: <what the system does and the result, for example "Caching the retrieval index halves answer latency">
type: technical-report
authors:
  - name: <you>
    handle: <your GitHub handle>
    team: <your team>
category: <evals | prompting | agents | rag | fine-tuning | tooling | governance | other>
tags: [<kebab-case>, <max 10>]
lifecycle: published
created: <YYYY-MM-DD>
updated: <YYYY-MM-DD>
tools:
  - name: <tool, library or model>
    version: <exact version or snapshot date>
---

<!-- A Technical report describes a workflow or system built from existing tools, measured against the old workflow on the same data. It introduces no new method. The headline number and the old workflow's number both appear within the first 150 words. Delete each italic instruction once you have written its section. Every number comes from a registered result of a recorded run, never from memory or a run's status. -->

## Summary

*Two to four sentences: what you built, the headline result as a number next to the old workflow's number on the same data, and who should use it. Put a claim marker after each number.*

## Problem

*The task, the old workflow and what was wrong with it, in a few sentences. Say what a better workflow had to achieve, as a success criterion you fixed before measuring.*

## System overview

*One diagram of the whole system: every component, each tool or model by name, and the data flow between them. Then one sentence per component on what it does.*

![<the components, each tool or model by name, and the data flow between them>](figures/system-overview.png)

Figure 1: <what the diagram shows>

## Components

*One row per tool or model, with its exact version or snapshot date and the settings that matter. Put prompts and full configurations in the Appendix.*

| Component | Tool or model | Version | Key settings |
| --- | --- | --- | --- |
| <component> | <tool or model> | <version or date> | <settings> |

## Evaluation setup

*The evaluation data: its source, its size, how it was sampled, and that it was kept apart from the data you used to tune prompts. Define each metric and its success criterion. If a model grades the outputs, name it and report its agreement with human ratings. Say how many runs you made.*

## Results

*The baseline run (the old workflow, or a simple baseline) and the treatment run compared on the same data with the same setup. Give a table generated from the result file, with the claim marker in its caption, then one sentence saying what it shows. Give the number of runs or the sample size beside each estimate, and report results that went the wrong way.*

| Configuration | <metric> |
| --- | --- |
| <baseline> | <value> |
| <treatment> | <value> |

Table 1: <what the table shows> [claim:main-result]

## Cost and latency

*Cost and latency per unit of work (per document, per request or per question), for the old workflow and the new one, with the assumptions behind them: prices, hardware and load.*

## Failure cases and limitations

*At least three concrete failure cases, each with an example and its cause. Then where the workflow should not be used and what you did not test.*

1. **<failure>:** <an example, and its cause>.

## Lessons

*What a reader in a similar role should do differently, as sentences they can act on.*

- <a lesson a reader can act on>

<!-- Uncomment this section when it helps a reader avoid a dead end.

## What was tried and dropped

*Each approach you tried and dropped, and why, in one or two sentences each.*

-->

## Appendix

*Everything another team needs to repeat the work: the prompts, the configurations and the versions. Keep each file under `evidence/code/` and name it here by its full path from the contribution folder, which starts with that folder.*

- Prompts: <path under evidence/code/>
- Configuration: <path under evidence/code/>
- Code: <path under evidence/code/>

<!-- Uncomment this subsection when you cannot share the prompts, configurations or code.

### Withheld

*What is withheld and why, in at least one full sentence, for example because the prompts quote restricted data. Say what a reader can still check without it.*

-->
