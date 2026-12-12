---
id: publish-your-first-note
title: Publish your first Note with the a4e plugin
type: tutorial
authors:
  - name: Nick
    handle: nick-nguyen-ai
category: tooling
tags: [a4e, claude-code, note, getting-started]
lifecycle: published
created: 2026-12-07
updated: 2026-12-12
tools:
  - name: Claude Code
    version: "2.1.331"
  - name: Node.js
    version: "24.12.0"
  - name: a4e plugin
    version: "2026.12.15"
  - name: git
    version: "2.52.0"
  - name: GNU bash
    version: "5.2.37(1)-release"
---

## Outcome

> **You will have:** a sample Note (a short contribution stating one claim) in its work folder (the folder a4e makes for one contribution's draft `index.md` and its `evidence/`) that passes every check `a4e check` runs, with a fingerprint that names its exact content.
> **Why it matters:** a contribution reaches the A4E (AI for Everyone) platform only after it passes these checks, and this run shows the commands the sample Note used, up to the pull request.
> **You should already know:** how to run commands in Git Bash on Windows or in bash elsewhere, and how to change into your clone of the platform repository.
> **Time:** 15 minutes.
> **For:** a colleague with Claude Code and a clone of the platform repository who has never used a4e, and who knows a Note is a short contribution stating one claim.

The end result is this report from `a4e check`, with no findings:

```output file=results/other-02/a4e-clean-runs/publish-your-first-note/other-02/out/verify.txt
{
  "findings": [],
  "notices": []
}
```

## Prerequisites

You need these tools and access before step 1; the steps install only the a4e plugin itself.

- Claude Code 2.1.331, as the author declared it.
- Node.js 24.12.0, as the author declared it.
- Git 2.52.0 (`git version 2.52.0.windows.1`), as the author declared it, with Git Bash on Windows or bash elsewhere.
- GNU bash 5.2.37, which the clean run used. That is run other-02, a recorded run of `bash tutorial.sh` that, as the author states, ran this Tutorial's `evidence/code/tutorial.sh` in a fresh folder.
- A clone of the platform repository at a commit that holds this Tutorial's folder, `content/contributions/publish-your-first-note/`.
- That clone needs an `origin` remote, which `a4e config set platform` requires, according to the author's notes in `evidence/code/README.md`.
- No cost: no step calls a model.

## Setup

Make a fresh folder inside your clone, copy this Tutorial's code into it, and point the settings folders into it. Use a terminal you keep only for this Tutorial, because the block below changes `HOME` there. From the top folder of your clone, first run `mkdir -p a4e-first-note/evidence/code`. Next run `cp -R content/contributions/publish-your-first-note/evidence/code/. a4e-first-note/evidence/code/`. Then run `cd a4e-first-note`, and run the block below in the same terminal.

```bash
export HOME="$PWD/home"
export A4E_HOME="$HOME"
export CLAUDE_CONFIG_DIR="$HOME/.claude"
mkdir -p "$CLAUDE_CONFIG_DIR" out
CLONE="$(git rev-parse --show-toplevel)"
```

The `mkdir`, `cp` and `cd` commands before the block follow the author's notes, and no recorded run executed them. The author states that the clean run started from such a copy, though the run record does not capture its input files. The block is the run's own setup. Its lines point `HOME`, `A4E_HOME` and `CLAUDE_CONFIG_DIR` into `a4e-first-note/home`. You can delete `a4e-first-note` when you are done.

## Steps

The steps install the plugin, build a small sample Note, record its evidence, and fingerprint the result. These ideas from the A4E rules help you read them.

- **The plugin.** The README of your clone's `toolkit/` folder calls that folder "A standard Claude Code plugin marketplace plus a zero-dependency installer." [@a4e-toolkit] [claim:toolkit-marketplace] Step 1 adds that folder as a marketplace. Step 2 installs the a4e plugin from it ([toolkit README](https://github.com/nick-nguyen-ai/open-research/blob/7f43ffa71ddcc544846a20f1ddf5e403068e9558/toolkit/README.md)).
- **The run record.** The A4E glossary defines a run record as "The account of one run that produced results" [@a4e-glossary]. [claim:run-record] Step 9 writes one for the sample command ([glossary](https://github.com/nick-nguyen-ai/open-research/blob/7f43ffa71ddcc544846a20f1ddf5e403068e9558/GLOSSARY.md)).
- **The script checks.** A version is published only when, among other rules, "Every script check passes" [@a4e-governance]. [claim:script-checks] The Verify section runs them with `a4e check` ([governance rules](https://github.com/nick-nguyen-ai/open-research/blob/7f43ffa71ddcc544846a20f1ddf5e403068e9558/docs/governance.md)).
- **The fingerprint.** The same rules say "A version is the exact content at one fingerprint" [@a4e-governance]. [claim:fingerprint-version] Step 10 prints the fingerprint of your work folder.

Each step that prints something saves it in a file under `out/`, as the clean run did, except step 8, whose script writes `my-project/stringify-undefined.txt`. Open that file to compare it with the expected output.

### 1. Add your clone's toolkit folder as a plugin marketplace

Register the `toolkit/` folder of your clone as a Claude Code plugin marketplace.

```bash
claude plugin marketplace add "$CLONE/toolkit" > out/step-1.txt
```

```output file=results/other-02/a4e-clean-runs/publish-your-first-note/other-02/out/step-1.txt
Adding marketplace…✔ Successfully added marketplace: a4e (declared in user settings)
```

The user settings named here are the fresh ones under `home/.claude`, not your own.

### 2. Install the a4e plugin

Install the a4e plugin from the marketplace you just added.

```bash
claude plugin install a4e@a4e > out/step-2.txt
```

```output file=results/other-02/a4e-clean-runs/publish-your-first-note/other-02/out/step-2.txt
Installing plugin "a4e@a4e"...✔ Successfully installed plugin: a4e@a4e (scope: user)
```

The line names the plugin `a4e@a4e` and ends with its scope, `user`.

### 3. Name the a4e command the plugin installed

Define a shell function `a4e` that runs the installed plugin's `bin/a4e.mjs` with Node.js.

```bash
A4E_CLI=("$CLAUDE_CONFIG_DIR"/plugins/cache/a4e/a4e/*/bin/a4e.mjs)
test "${#A4E_CLI[@]}" -eq 1 -a -f "${A4E_CLI[0]}"
a4e() { node "${A4E_CLI[0]}" "$@"; }
```

These lines print nothing, and the `test` line prints nothing even when it fails.

### 4. Tell a4e where your clone is

Store your clone's top folder as the platform a4e works with.

```bash
a4e config set platform "$CLONE" > out/step-4.txt
```

```output file=results/other-02/a4e-clean-runs/publish-your-first-note/other-02/out/step-4.txt
platform: D:\Project\OpenResearch
```

The line names the clean run's clone; yours names the full path of your own clone.

### 5. Make the project folder

Make a small project folder for the sample Note.

```bash
mkdir my-project
```

This step prints nothing.

### 6. Create a Note work folder

Let a4e create a work folder for the sample Note inside the project folder.

```bash
a4e work init my-project --id json-stringify-drops-undefined --type note > out/step-6.txt
```

```output file=results/other-02/a4e-clean-runs/publish-your-first-note/other-02/out/step-6.txt
D:\Project\OpenResearch\a4e-clean-runs\publish-your-first-note\other-02\my-project\.a4e\work\json-stringify-drops-undefined
```

This path is from the clean run on Windows, and yours differs. Its ending names the work folder the later steps use, though other systems may use `/` between folder names.

### 7. Copy the sample draft files into the work folder

Copy the sample Note's `index.md` and `claims.yaml` into the work folder.

```bash
cp evidence/code/sample/index.md my-project/.a4e/work/json-stringify-drops-undefined/
cp evidence/code/sample/evidence/claims.yaml my-project/.a4e/work/json-stringify-drops-undefined/evidence/
```

This step prints nothing. For your own Note, you write these files yourself, or with the a4e Write skill, [`a4e:write`](https://github.com/nick-nguyen-ai/open-research/blob/7f43ffa71ddcc544846a20f1ddf5e403068e9558/toolkit/plugins/a4e/skills/write/SKILL.md).

### 8. Run the sample script

Run the sample script, saving what it prints in the project folder.

```bash
node evidence/code/sample/stringify-undefined.mjs > my-project/stringify-undefined.txt
```

```output file=results/other-02/a4e-clean-runs/publish-your-first-note/other-02/my-project/stringify-undefined.txt
{"id":7,"score":null}
[7,null,null]
```

The object lost its `undefined` field and the array wrote its `undefined` item as `null`, which is the sample Note's claim.

### 9. Record the run

Record the sample command as run `other-01` of the sample Note, with the script and the file it wrote.

```bash
a4e record --work-dir my-project/.a4e/work/json-stringify-drops-undefined --id other-01 --from evidence/code/sample/run-input.yaml --output evidence/code/sample/stringify-undefined.mjs --output my-project/stringify-undefined.txt > out/step-9.txt
```

```output file=results/other-02/a4e-clean-runs/publish-your-first-note/other-02/out/step-9.txt
recorded run other-01 in evidence/runs/other-01.yaml with 2 outputs in evidence/results/other-01/
```

The line names the sample Note's own run, `other-01`, inside its work folder; it is not this Tutorial's clean run.

### 10. Fingerprint the work folder

Print the work folder's fingerprint into the file `out/step-10.txt`.

```bash
a4e fingerprint my-project/.a4e/work/json-stringify-drops-undefined > out/step-10.txt
```

```output file=results/other-02/a4e-clean-runs/publish-your-first-note/other-02/out/step-10.txt
v1:d7fff1e855be369e8b9e0f6eea5d54a64e0f7b0318667056ceb83263ff700193
```

Check the shape, not the value: `v1:` followed by a long hexadecimal string. The author's notes expect your value to differ, probably because the run record holds its recording time.

## Verify

Run the script checks on the work folder and save their report in `out/verify.txt`.

```bash
a4e check my-project/.a4e/work/json-stringify-drops-undefined --json > out/verify.txt
```

```output file=results/other-02/a4e-clean-runs/publish-your-first-note/other-02/out/verify.txt
{
  "findings": [],
  "notices": []
}
```

You have the outcome when the report shows `"findings": []`: no script check found a problem in the work folder.

Check yourself:

1. What does a run record hold?
   a. The fingerprint of the whole work folder.
   b. The account of one run that produced results.
   c. The list of script checks to run.
2. Which part of the Verify report means every script check passed?
   a. `"findings": []`
   b. `"notices": []`
   c. The `v1:` line
3. What does a fingerprint name?
   a. The installed plugin's folder.
   b. The clone's top folder.
   c. The exact content of one version.

Answers: 1 b, the glossary's definition of a run record. 2 a, an empty findings list means no check failed. 3 c, a version is the exact content at one fingerprint.

## Troubleshooting

None found in testing.

## Tested on

- Work: run other-02 of commit 7f43ffa71ddcc544846a20f1ddf5e403068e9558, from a fresh uncommitted folder holding, as the author states, copies of the files published under evidence/code/. The run record does not capture these input files.
- Environment: Windows 11, as the author declared it. GNU bash, version 5.2.37(1)-release (x86_64-pc-msys), from the run record. Claude Code 2.1.331, Node.js 24.12.0, git 2.52.0 and the a4e plugin 2026.12.15, as the author declared them.
- Date: 2026-12-06

The clean run covered one machine and one shell, so another operating system or Claude Code version may behave differently in any step.

## Limitations

The clean run's record does not capture its input files, so that it ran copies of the files under `evidence/code/` is the author's statement. No recorded run executed the Setup's `mkdir`, `cp` and `cd` commands, and the script stops before any pull request is opened. The run record names no operating system and observes only the bash version; the operating system and the other tool versions are the author's declaration. A reader on another system, or with other versions of Claude Code, Node.js, git or the a4e plugin, may see different output.

## Next steps

- Open a pull request for your own Note with the [Contribute skill](https://github.com/nick-nguyen-ai/open-research/blob/7f43ffa71ddcc544846a20f1ddf5e403068e9558/toolkit/plugins/a4e/skills/contribute/SKILL.md), `a4e:contribute`.
- Read the [pilot note for authors](https://github.com/nick-nguyen-ai/open-research/blob/7f43ffa71ddcc544846a20f1ddf5e403068e9558/docs/pilot-note.md) to learn what happens when a check fails.
