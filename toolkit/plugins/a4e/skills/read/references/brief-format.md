# Context brief format

The context brief is the file the Read skill writes, and the file the Write skill (and later Implement) reads. It is a contract: keep the frontmatter keys, the section headings and the inventory columns exactly as below, so another skill can find what it needs.

## Where it goes

`.a4e/briefs/<slug>.md` in the person's project, where the project is the repository's top level, or the folder Claude Code was started in when there is no repository. `<slug>` is the name the person gives the brief, if they give one; otherwise it is the last part of the first folder they named (`experiments/search-ranking` gives `search-ranking`), or, when they named a file, its name without the extension (`reports/agent-review.md` gives `agent-review`). For a source brief it is otherwise the arXiv id with its dot made a hyphen (`2501.01234` gives `2501-01234`), the source file's name without its extension, the last part of the page's address without its extension, or the contribution's id. Use lower case, digits and hyphens only.

Nothing unscanned stands at the brief's path. Write the brief first as a draft, `.a4e/briefs/drafts/<slug>.md`, run `scan` on the draft, and write `.a4e/briefs/<slug>.md` only when the scan finds nothing. On a finding, the flagged text is removed from the draft, the draft is written again and scanned again; the flagged text never reaches the brief. The draft stays beside the brief with the same content, as the copy the scan read.

There are two kinds of brief, with one template each: a project brief, of the person's own work, and a source brief, of an outside source (a paper, a PDF, a saved text, a web page or a contribution on the platform), related to the person's work when they name a project of theirs.

## The template of a project brief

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
  author: <the author or authors, as the person names them>
  contribution_type: <the type of contribution the person has in mind, in their words>
  why: <why the person did the work, in their own words>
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

## The template of a source brief

```markdown
---
source:
  kind: <arxiv, pdf, text, web or contribution>
  ref:
    - <the source, as the person gave it or as it appears in what was fetched>
read_on: <YYYY-MM-DD>
reader_context:
  repository: <the name of the repository's top-level folder>
  workflow: <how the person works, in their own words>
  author: <the author or authors, as the person names them>
  contribution_type: <the type of contribution the person has in mind, in their words>
  why: <why the person did the work, in their own words>
---

# Source brief: <the source's title, as the source gives it>

## What the source says

## What applies to your work

## What would need to change

## Assumptions that do not hold here

## An experiment that would settle it

## Not covered by the source

## Not covered
```

## Frontmatter

- `source.kind`: one of `project`, `arxiv`, `pdf`, `text`, `web` or `contribution`:
  - `project`: the person's own work.
  - `arxiv`: an arXiv paper, fetched from export.arxiv.org with `fetch`.
  - `pdf`: a PDF file the person gives, read with the Read tool under the PDF rule of `SKILL.md`.
  - `text`: a source's text the person saved as a text or Markdown file, read through `show`.
  - `web`: a web page, fetched with `fetch` from the host of the address the person gave.
  - `contribution`: a contribution on the platform, read from the platform clone.
- `source.ref`: for a project brief, a list of the folders read, each relative to the repository's top level, in the order the person named them. A folder read with the person's permission later on is added to the list. For a source brief, the source: the arXiv id, the file's path, the page's address or the contribution's id, exactly as the person gave it or as it appears in what was fetched, never from memory; add the path of each file `fetch` saved (`.a4e/fetch/<name>`) or the person gave.
- `read_on`: the date the brief was written.
- `reader_context`: optional; leave it out when no part is known, and leave out each part that is not known. `repository` is the name of the repository's top-level folder, never the address it is hosted at (an address can hold a password or a token). `workflow` is present only when the person described how they work, and holds their description, not yours. `author`, `contribution_type` and `why` are written only from the person's own words, never inferred: the authors as the person names them, the type of contribution they say they have in mind, and why they say they did the work. The Write skill confirms them with the person before it uses them.

## The sections of a project brief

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

## The sections of a source brief

The seven sections come in this order, and all seven are always present. A line that cites the person's project uses a project locator, `<path>:<line>` or `<path>#<pointer>`, as a project brief does, from a file read through `show`. `references/reading-a-source.md` explains how to read a source and relate it to a project.

When no project of the person's was read, "What applies to your work", "What would need to change", "Assumptions that do not hold here", "An experiment that would settle it" and "Not covered by the source" each hold only the line `Not assessed: no project was read.`, never a guess.

### What the source says

One bullet per point, each starting with what it is: **Problem**, **Method**, **Result** or **Limit**. A result gives the value exactly as the source states it, with the method and the setting it was measured in. Each line of "What the source says" ends with a locator: a section, a page or a URL fragment of the source, in square brackets, such as `[Section 4.1, Table 2]`, `[p. 6]` or `[#results]`.

- A section is named as the source numbers or titles it; add the table or figure that holds a value (`[Section 4.2, Table 3]`), so the locator lands on the value, not near it.
- A page is the PDF page as the Read tool counts it, from 1 (`[p. 6]`).
- A URL fragment is an `id` the fetched page holds (`[#results]`).
- When a text the person saved shows no section or page, the line `show --numbered` printed stands in for it: `[<path>:<line>]`.

A locator is one place, never a range or a list. A line that quotes the source puts the words in quotation marks, exactly as read. Report a claim at the strength the source gives it: an association stays an association, and a claim the source makes is written as the source's claim. What the source does not say is not added; anything you add from outside it does not belong in this section.

### What applies to your work

One bullet per point of the source that bears on the person's project, naming the point (its source locator) and the part of the project it bears on (a project locator). Only what both the source and the project's files show; a guess about the project is not a point.

### What would need to change

What the person would have to change in their project to use the source's method or result, each with its project locator: a setting, a data set, a step, a tool. Say only what follows from the source and the files; give no estimate of the effort or the gain.

### Assumptions that do not hold here

Each assumption the source makes (stated or required by its method, with its source locator) that the person's project does not meet, with the project locator that shows it. A component the method needs and the project cannot use (a model whose weights it cannot change, a data field it does not collect) goes here. Write `None found.` when every assumption you checked holds, and say which you checked.

### An experiment that would settle it

One small experiment in the person's project that would show whether the source's result holds there: the baseline and the change, what is measured and on what, each from the project's own files. It predicts no number. When the source reports an association, this is where a controlled comparison is proposed.

### Not covered by the source

The parts of the person's work, read in their files, that the source does not address, so that a reader does not take the source as covering them.

### Not covered

As in a project brief: what was read (the source's files, each with the path `fetch` saved or the person gave, and the project's files through `show`), and what was not (pages of a PDF not read, links in a page not fetched, a source that could not be fetched and why, folders outside the ones named). Also state what the brief does not assess: it records what the source says and what the files hold, not whether the source is right.
