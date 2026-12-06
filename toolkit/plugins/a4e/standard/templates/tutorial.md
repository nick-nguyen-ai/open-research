---
id: <kebab-case-slug, must equal the directory name>
title: <a verb and the outcome, for example "Cache a prompt prefix to cut latency">
type: tutorial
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
    version: <exact version>
---

<!-- A Tutorial is 600 to 1,500 words plus code. The title above is a verb and the outcome. Delete each italic instruction once you have written its section. Every output block is copied from a file the one clean run wrote, never typed. -->

## Outcome

> **You will have:** <the end result, in one sentence>.
> **Why it matters:** <one line on what this changes in the reader's own work>.
> **You should already know:** <what the reader needs to know before starting>.
> **Time:** <n> minutes.
> **For:** <who this is for>.

*Show the end result right after the box: the final output as text, or a figure if text cannot show it. Write the time only on the Time: line, as your estimate in minutes.*

## Prerequisites

*Everything the reader needs before step 1: each tool with its pinned version, any access or account, and any cost. Nothing here is installed later in the steps.*

- <tool> <exact version>
- <access the reader needs, and how to get it>
- <cost, or "No cost.">

## Setup

*One block that prepares a fresh environment. Pin every install to an exact version (`name==1.2.3`), or install from a lock file kept under `evidence/code/`. For pip and conda the install command itself takes the lock file (`pip install -r`, `conda install --file`), and a requirements file counts only when every requirement in it pins an exact version. For npm, pnpm and yarn, name their own lock file's path here.*

```bash
python -m venv .venv
. .venv/bin/activate
pip install -r evidence/code/requirements.txt
```

## Steps

*One action per step, starting with a verb. Give the code, then the expected output exactly as the clean run wrote it, then what to notice. Keep explanation to three sentences or fewer per step and link out for background.*

### 1. <Do one thing, starting with a verb>

*One sentence on what this step does.*

```bash
<the command or code for this step>
```

```output file=results/<run-id>/<step-1-output>.txt
<the output, copied from that file>
```

*What to notice: one sentence on the part of the output that matters.*

### 2. <Do the next thing>

*One sentence on what this step does.*

```python
<the code for this step>
```

```output file=results/<run-id>/<step-2-output>.txt
<the output, copied from that file>
```

*What to notice: one sentence on the part of the output that matters.*

## Verify

*One check that tells the reader they have the outcome, with its pass condition: the command to run and the output that means it worked.*

```bash
<the command that checks the result>
```

```output file=results/<run-id>/<verify-output>.txt
<the output that means it worked>
```

## Troubleshooting

*The problems a reader is likely to hit, each with its symptom and its fix. Write "None found in testing." if the clean run met none.*

- **<symptom>:** <cause and fix>.

## Tested on

*Copy these three lines from the clean run, the one recorded run of the whole tutorial in a fresh environment.*

- Work: <the run's id and the code's commit>
- Environment: <operating system, runtime and versions>
- Date: <YYYY-MM-DD, the date of the clean run>

## Next steps

*One to three links to what the reader can do next with this outcome.*

- <a next step, with a link>
