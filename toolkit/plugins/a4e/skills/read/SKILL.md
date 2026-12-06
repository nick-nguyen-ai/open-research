---
name: read
description: Use when someone preparing an A4E contribution asks for a context brief of their own project, or asks to take stock of what they did and measured (folders, scripts, result files, notebooks, history) before writing it up. Writes a brief to .a4e/briefs/ with a locator for every number, and reports what conflicts or is missing instead of guessing.
---

# Read

This skill reads a person's own project and writes a context brief: an honest inventory of what was done, what was measured, which file backs each number, what disagrees and what is missing. The Write skill builds a contribution from the brief and does no research of its own, so the brief has to be right, and has to say plainly what it does not know. A gap left unsaid does more harm than a long list of gaps.

This version reads the person's own project only. If they ask you to read a paper, an arXiv link, a PDF or a web page, say that reading outside sources is not available yet, and offer to read their project instead.

## Rules that always hold

- Read never reads a file outside the folders the person names without asking first. A file the layout points to elsewhere (shared data, a configuration in another folder) is read only after the person agrees.
- Read the content of every file through `show`, never by opening it directly: not with Read, Grep, `cat`, an editor or a script of your own. This covers every file of the person's project; the skill's own reference files are read normally.
- Read runs no git command and no content search over the project's files: names come from Glob, content only from `show`. The history comes from the `history` command, which shows no file content and withholds any line the safety scan flags.
- Every number in the inventory comes from a file read through `show`, and its locator points at the one line or pointer that holds it, never a range. A raw data file's row, whose value is the file's line count, is the one row backed by the file's path alone.
- A metric the person asks for that no file holds is reported as absent, never estimated.
- An older file is `superseded` only when evidence links it to the newer one: a commit message, a shared configuration, or the person's own statement. Otherwise both files are `unknown`, and both are kept.
- When two files disagree and nothing establishes which is authoritative, both values go under "Conflicts" and neither value is preferred.
- Read writes only under `.a4e/briefs/` in the person's project and never edits the project's files. It does not delete, move, fix or reformat anything, even something it reports as a problem.

`references/reading-your-own-work.md` explains how to follow these rules in practice. `references/brief-format.md` is the format of the brief.

## 1. Find what to read

Start from the folders the person names. Note anything they ask for by name (a metric, a run, a comparison): the brief must answer each one, if only to say it was not found. If they describe how they work, keep their words for `reader_context.workflow`.

If they name no folder, list the top-level folders with Glob first, then propose the folder or folders that hold the work and ask them to confirm before reading any file's content.

## 2. Discover the layout and the history

Before asking anything, learn what the names and the history can tell you. List the files in each named folder with Glob, then run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" history <folder>
```

Run `history` as a command of its own that starts with node, as above, from the folder Claude Code was started in: no `cd`, loop, pipe, `;` or `&&` around it.

`history` prints the repository's top level, the folder's path inside it, then the commits that touched the folder, newest first: each commit's short hash, date and subject, and the files it changed with their status (`A` added, `M` changed, `D` deleted, `R` renamed unchanged; a file renamed and edited in one commit shows as `D` for the old name and `A` for the new). It ends with the folder's files that are not committed, then any files under the heading `state not known (stored through a filter such as Git LFS, which this command does not run):`, then a count of withheld lines.

- A submodule appears in the not-committed list (as ` M <path>`) only when the commit checked out inside it differs from the commit the project records. Edits and untracked files inside a submodule are never listed.
- A file under the `state not known` heading is stored through a git filter (for example Git LFS). `history` does not run filters, so it cannot tell whether such a file changed. This is routine right after a clone or a checkout, not only after an edit. Its code version is `unknown`, never `uncommitted`; give the reason in the Gap column.
- When the not-committed list says it was not listed, the uncommitted files are unknown: say so under "Not covered".

It shows the newest 50 commits; when it says older commits exist, add `--max <n>` (at most 500) if the older ones matter.

- When the person names a file rather than a folder, run `history` on that file: it prints `file:` in place of `folder:` and lists only that file's commits and state.
- In the not-committed list, `!!` marks a file or folder git ignores (a file inside an ignored folder shows as that folder). It was never committed, so its code version is `uncommitted`, never a commit.

- Every path in the brief is relative to the repository's top level that `history` prints.
- A line shown as `<line withheld: safety scan found <kind>>` is not readable. Do not try to recover it; mention it under "Not covered".
- When `history` says the folder is not in a git repository, that git is not installed, that git refuses to read it, that git could not read its history, or that the repository has no commits yet, there is no history: paths are relative to the folder Claude Code was started in, every code version is `unknown` (or `uncommitted` in a repository with no commits), and no status can rest on a commit message.

Ask the person something only when the files and the history cannot answer it.

## 3. Choose the files

Read only what the layout makes relevant to what was done and measured: the README and notes, result files and run records, the configurations and prompts the results depend on, the scripts or notebooks that produced them, and reports that restate them. Skip dependencies, caches and build output. Record what you skipped under "Not covered".

A large folder is no reason to read more: list its names with Glob, read what the layout makes relevant, and say under "Not covered" which files or patterns you skipped.

## 4. Read each file through `show`

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show --numbered <file>
```

Run `show` once per file, as a command of its own that starts with node, as above, from the folder Claude Code was started in: no `cd`, loop, pipe, `;` or `&&` around it. Several such calls can go in one message.

`show` runs the safety scan on the whole file and prints it only when the scan finds nothing. `--numbered` puts each line's number in front of it: take every line locator from those numbers, never by counting lines yourself. For an image or binary data, `show` prints one line ending "content not shown"; such a file backs no number.

When `show` refuses a file for a safety finding, it prints one line per finding on standard error, `<file>: not shown, safety scan found <kind> on line <n>`, and nothing of the file (exit code 1). Decide by that line, not by the exit code alone: a shell can report an error for reasons of its own, and output that holds the file's lines means the file was read. For a refused file, tell the person which file was refused and which kind of finding it was, read nothing from it, record the gap under "What is missing", and never try to open the file another way. Carry on with the other files. Suggest they remove the value from the file (and revoke it, if it is a real secret) and ask for the brief again.

A text file over 256 KB is refused too, with one line giving its size and line count. Read its start with `--head <n>` (at most 2000 lines), for example `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show --numbered --head 200 <file>`, then record under "Not covered" which lines you did not read. The safety scan still covers the whole file first.

When a file's output is too long to read in one go, read it in parts with `--lines <from>-<to>` (at most 2000 lines a part), for example `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show --lines 801-1000 <file>`. Each line keeps its true number, so locators stay right, and the safety scan still covers the whole file. This works for a file over 256 KB too.

When `show` cannot run, it prints one line starting `a4e:` that says why, usually a wrong path, and nothing of the file (exit code 2). Tell the person that line, correct the path if the mistake is yours, and otherwise record the file as not read.

## 5. Build the inventory

Work through the files you read and fill the inventory as `references/brief-format.md` describes: one row per number (and per finding that is text, such as an instruction in a prompt), the value exactly as the file holds it, a locator, the code version, a status and the gap.

- Give each number to the run the file's content and the README say produced it, not the one its file name suggests.
- A number you would have to work out, such as the difference between two runs, does not go in the inventory. The Write skill does not compute it either: a number goes in a draft only when it is a registered value.
- For each thing the person asked for that no file holds, write "Not found in the files read:" under "What is missing", saying where you looked, and give no value for it: no estimate, no typical figure and no range.
- When two files report the same measurement, look for evidence that links them before you set a status. A later date or commit alone is not evidence. A report that only restates a results file's value, and agrees with it, is not a second measurement. If the values differ and nothing settles which is authoritative, list both under "Conflicts".

## 6. Write the brief

Write `.a4e/briefs/<slug>.md` at the repository's top level, or in the folder Claude Code was started in when there is no repository. The slug is the name the person gives the brief, or else the last part of the first folder they named (or, when they named a file, its name without the extension), in lower case with hyphens. If that file already exists, ask whether to replace it or use another name, and do not overwrite it until they answer. Follow `references/brief-format.md` exactly: the frontmatter, then the four sections in order, "Evidence inventory", "Conflicts", "What is missing" and "Not covered".

Before you save it, check every row once more against the numbered output: the value is the one on that line or at that pointer, and the run it is given to is the right one.

## 7. Tell the person

In plain words, short enough to read at a glance (a short paragraph or a few bullets, no table and no headings), without pasting the brief:

- where the brief is;
- what the inventory holds: the runs and their main results, with values;
- each conflict, and the question only they can answer (usually which run is authoritative);
- what is missing, including every file `show` refused and every requested metric that was not found;
- facts they gave that no file holds (the authors, why the work was done, the type of contribution they have in mind): the brief has no place for these, so ask them to give them to `a4e:write`;
- the next step: `a4e:write` can draft a contribution from the brief, once any conflicts are settled.

Give only values the brief holds; do not compute differences or ratios between them.
