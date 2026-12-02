---
name: read
description: Use when someone asks to read, take stock of or summarise their own project (folders, scripts, result files, notebooks, git history), for example before writing it up. Writes a context brief to .a4e/briefs/ that lists what was done and measured with a locator for every number, and reports what conflicts or is missing instead of guessing.
---

# Read

This skill reads a person's own project and writes a context brief: an honest inventory of what was done, what was measured, which file backs each number, what disagrees and what is missing. The Write skill builds a contribution from the brief and does no research of its own, so the brief has to be right, and has to say plainly what it does not know. A gap left unsaid does more harm than a long list of gaps.

This version reads the person's own project only. If they ask you to read a paper, an arXiv link, a PDF or a web page, say that reading outside sources is not available yet, and offer to read their project instead.

## Rules that always hold

- Read never reads a file outside the folders the person names without asking first. A file the layout points to elsewhere (shared data, a configuration in another folder) is read only after the person agrees.
- Read the content of every file through `show`, never by opening it directly: not with Read, Grep, `cat`, an editor, a script of your own or a git command that prints content. File names, from Glob or git, are fine. This covers every file of the person's project; the skill's own reference files are read normally.
- Every number in the inventory comes from a file read through `show`, and its locator points at the line or pointer that holds it.
- A metric the person asks for that no file holds is reported as absent, never estimated.
- An older file is `superseded` only when evidence links it to the newer one: a commit message, a shared configuration, or the person's own statement. Otherwise both files are `unknown`, and both are kept.
- When two files disagree and nothing establishes which is authoritative, both values go under "Conflicts" and neither value is preferred.
- Read writes only under `.a4e/briefs/` in the person's project and never edits the project's files. It does not delete, move, fix or reformat anything, even something it reports as a problem.

`references/reading-your-own-work.md` explains how to follow these rules in practice. `references/brief-format.md` is the format of the brief.

## 1. Find what to read

Start from the folders the person names. Note anything they ask for by name (a metric, a run, a comparison): the brief must answer each one, if only to say it was not found. If they describe how they work, keep their words for `reader_context.workflow`.

If they name no folder, look at the repository's layout first (step 2), then propose the folder or folders that hold the work and ask them to confirm before reading any file's content.

## 2. Discover the layout and the history

Before asking anything, learn what the layout and the history can tell you:

- the repository's top level (`git rev-parse --show-toplevel`); every path in the brief is relative to it;
- the files in the named folders, by name (Glob);
- the commits that touched those folders, with their dates, messages and the files each one changed (`git log --format="%h %ad %s" --date=short --name-status -- <folder>`), and which files are uncommitted (`git status --short -- <folder>`).

Only use git commands that print names, dates and messages. Never use one that prints a file's content, such as `git show`, `git diff`, `git log -p` or `git blame`. Ask the person something only when the files and the history cannot answer it.

## 3. Choose the files

Read only what the layout makes relevant to what was done and measured: the README and notes, result files and run records, the configurations and prompts the results depend on, the scripts or notebooks that produced them, and reports that restate them. Skip dependencies, caches and build output, and do not print large raw data files. Record what you skipped under "Not covered".

## 4. Read each file through `show`

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show <file>
```

`show` runs the safety scan on the file and prints it only when the scan finds nothing. For an image or binary data it prints one line ending "content not shown"; such a file backs no number.

When `show` refuses a file, it exits 1 and prints one line per finding on standard error, `<file>: not shown, safety scan found <kind> on line <n>`, and nothing of the file. Then tell the person which file was refused and which kind of finding it was, read nothing from it, record the gap under "What is missing", and never try to open the file another way. Carry on with the other files. Suggest they remove the value from the file (and revoke it, if it is a real secret) and ask for the brief again.

Exit code 2 means `show` could not run, usually because the path is wrong. Tell the person the error line, correct the path if the mistake is yours, and otherwise record the file as not read.

## 5. Build the inventory

Work through the files you read and fill the inventory as `references/brief-format.md` describes: one row per number, the value exactly as the file holds it, a locator, the code version, a status and the gap.

- Give each number to the run the file's content and the README say produced it, not the one its file name suggests.
- A number you would have to work out, such as the difference between two runs, does not go in the inventory. Write may compute it later from the rows.
- For each thing the person asked for that no file holds, write "Not found in the files read:" under "What is missing", saying where you looked, and give no value for it: no estimate, no typical figure and no range.
- When two files report the same measurement, look for evidence that links them before you set a status. A later date or commit alone is not evidence. If their values differ and nothing settles which is authoritative, list both under "Conflicts".

## 6. Write the brief

Write `.a4e/briefs/<slug>.md` at the repository's top level, or in the folder Claude Code was started in when there is no repository. The slug is the name the person gives the brief, or else the last part of the first folder they named, in lower case with hyphens. If that file already exists, ask whether to replace it or use another name, and do not overwrite it until they answer. Follow `references/brief-format.md` exactly: the frontmatter, then the four sections in order, "Evidence inventory", "Conflicts", "What is missing" and "Not covered".

Before you save it, check every row once more: the value is the one the file shows at that locator, and the run it is given to is the right one.

## 7. Tell the person

In a few plain sentences, without pasting the brief:

- where the brief is;
- what the inventory holds: the runs and their main results, with values;
- each conflict, and the question only they can answer (usually which run is authoritative);
- what is missing, including every file `show` refused and every requested metric that was not found;
- the next step: `a4e:write` can draft a contribution from the brief, once any conflicts are settled.
