# Context brief format

The context brief is the file the Read skill writes, and the file the Write skill (and later Implement) reads. It is a contract: keep the frontmatter keys, the section headings and the inventory columns exactly as below, so another skill can find what it needs.

## Where it goes

`.a4e/briefs/<slug>.md` in the person's project, where the project is the repository's top level, or the folder Claude Code was started in when there is no repository. `<slug>` is the name the person gives the brief, if they give one; otherwise it is the last part of the first folder they named (`experiments/search-ranking` gives `search-ranking`), or, when they named a file, its name without the extension (`reports/agent-review.md` gives `agent-review`). Use lower case, digits and hyphens only.

## The template

```markdown
---
source:
  kind: project
  ref:
    - <folder the person named, relative to the repository's top level>
read_on: <YYYY-MM-DD>
reader_context:
  repository: <the name of the repository's top-level folder>
  workflow: <how the person works, in their own words>
---

# Context brief: <what the project is, in a few words>

## Evidence inventory

| What was done | What was measured | Value | Backed by | Code version | Status | Gap |
|---|---|---|---|---|---|---|
| <the run or step, in a phrase> | <the metric, on what> | <the value with its unit> | <locator> | <commit or version> | <current, superseded or unknown> | <what is missing, or none> |

## Conflicts

## What is missing

## Not covered
```

## Frontmatter

- `source.kind`: `project` for the person's own work. Later versions add other kinds for outside sources.
- `source.ref`: a list of the folders read, each relative to the repository's top level, in the order the person named them. A folder read with the person's permission later on is added to the list.
- `read_on`: the date the brief was written.
- `reader_context`: optional; leave it out when neither part is known. `repository` is the name of the repository's top-level folder, never the address it is hosted at (an address can hold a password or a token). `workflow` is present only when the person described how they work, and holds their description, not yours.

## The sections

The four sections come in this order, and all four are always present. Every path anywhere in the brief, in Gap, Conflicts, What is missing and Not covered too, is relative to the repository's top level, as in Backed by: `experiments/ticket-routing/README.md:13`, not `README.md:13`.

### Evidence inventory

One row per number the project's files hold that matters to the work: results, the size of the sample, settings that change a result (model, temperature, number of runs). A file of raw data does not get a row per value; it gets one row: What was measured says what the file holds, Value is its line count (the last number `show --numbered` printed, or the count in the refusal of a file over 256 KB), and Backed by is the file's path alone, the one locator that names a whole file. A finding that is text, not a number (a sentence a prompt or a configuration holds, such as an instruction to a model), gets a row too: What was measured says what was looked for, Value quotes the few words that matter in quotation marks, exactly as the file has them, and Backed by is its line. If no file holds such a number or text, write `None found.` instead of the table.

Every number in the inventory comes from a file read through `show`, and its locator points at the one line or pointer that holds it, never a range. A raw data file's row, whose value is the file's line count, is the one row backed by the file's path alone.

- **What was done**: the run or step, named as the files name it (for example "second run, with retrieval"). Take a run's role from what its file and the README say, not from the file name alone.
- **What was measured**: the metric and what it was measured on (for example "accuracy on 200 labelled tickets").
- **Value**: the number as the file holds it, with only the unit the file itself states (in a key name, a column header or the text beside it). Do not round, convert or recompute it: `0.72` stays `0.72`. A number you would have to work out, such as the difference between two runs, does not go in the inventory.
- **Backed by**: the locator, in one of two forms, with the path relative to the repository's top level:
  - `<path>:<line>` for a text file (Markdown, a log, a script, a notebook export), the line number `show --numbered` printed in front of the value, never a count of your own;
  - `<path>#<pointer>` for a structured file: a JSON pointer for JSON, YAML or a notebook (`runs/run-3/metrics.json#/f1`, `eval.ipynb#/cells/7/outputs/0/text/1`), or `row:<n>,col:<name>` for CSV, where row 1 is the first row after the header.

  A locator names the full path and one line or one pointer (or, for a raw data file's row, the path alone), every time: never a range (`:33-34`), a list (`:33, :34`) or a path left out because the previous locator named it. When two values sit on different lines, each gets its own locator, even when you quote them together.
- **Code version**: the version of the code that produced the value, when a file states it (a commit or a version written in a run record or a result file). Otherwise the short hash of the commit that last changed the backing file, followed by "(file's commit)", since that commit records when the result was saved, not necessarily the code that made it. For a file of someone else's code that the project keeps or quotes at a pinned commit (a copy of a library file, a note on another repository), this column is still the project's version of the backing file; put the pinned commit in What was done, as the file states it. Write `uncommitted` when `history` lists the file as not committed (`!!`, a file git ignores, included) or says the repository has no commits yet, and `unknown` when `history` says the folder is not in a git repository, that git refuses to read it or that git could not read its history, or when it lists the file under `state not known` (a file stored through a filter such as Git LFS, whose changes `history` cannot see; say so in Gap).
- **Status**:
  - `current`: no other file reports this measurement for this run, or this file is the newer one of a `superseded` pair, or the other files only restate this value and agree with it (a report quoting a results file). For a restatement, the row is backed by the results file, and the Gap column names the restating file and line.
  - `superseded`: a newer file replaces this one, and evidence links the two: a commit message that says so, a shared configuration that shows a rerun, or the person's own statement. Name the newer file's locator and the evidence in the Gap column.
  - `unknown`: another file that is itself a source (another result file or run) reports the same measurement and nothing shows which replaces which. Keep both rows. If their values differ, the disagreement also goes under Conflicts.
- **Gap**: what this row lacks for someone else to check or repeat it (the data is not in the project, no seed is recorded, the prompt is not saved), or `none`. A path or locator named here is written in full, relative to the repository's top level, as in Backed by.

### Conflicts

One bullet per disagreement: what is measured, then each value with its own locator, the same single locator as the value's row in the inventory, and what you looked for that would have settled it and did not find. End each bullet by saying that neither value is preferred until the person says which run is authoritative. When only a file outside the named folders would settle it (the source two notes quote differently, say), name that file, so the person can let you read it or record it with `a4e:implement`. A check someone made outside this session (a line number another person or agent looked up) is not evidence for the brief, however likely it is. Write `None found.` when there are none.

### What is missing

One bullet per gap that matters beyond a single row:

- A metric the person asks for that no file holds is reported as absent, never estimated. Write "Not found in the files read:" followed by the metric and where you looked. Give no value for it: no estimate, no typical figure and no range.
- A file `show` refused: its path and the kind of finding, for example "`experiments/intent-classifier/results/run-config.json`: not shown, the safety scan found a secret on line 5; nothing from this file is in the brief." Never quote any part of the file.
- A file the project refers to but does not hold (data kept elsewhere, a deleted script), and a file outside the named folders that the person did not let you read.

Write `None found.` when there are none.

### Not covered

Start with what was read: the files read through `show`, by name or pattern, so the brief's scope is plain. Then say what the brief did not look at, and why, so that a reader does not take silence for absence: folders outside the ones named, files skipped as not relevant (name them or the pattern), files whose content `show` did not print (images, binary data), and history the brief did not examine. Also state what the brief does not assess: it records what the files hold, not whether the results support any claim.
