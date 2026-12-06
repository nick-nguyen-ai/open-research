# Reading a project

Practical detail for the Read skill: how to find your way round a project, read it safely and turn what it holds into inventory rows. The rules themselves are in `SKILL.md`; this file explains how to follow them.

## Finding your way round

Look before you ask. The names and the history answer most questions a person would otherwise be asked. Read runs no git command and no content search of its own; it has two sources besides `show`:

- Glob lists the files in the named folders by name. Names tell you which files to read; they never tell you what a file holds.
- The `history` command (`node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" history <folder> [--max <n>]`) prints the repository's top level, the folder's path in it, the commits that touched the folder (newest first, each with short hash, date, subject and changed files) and the folder's files that are not committed. `history` does not run filters, so for a file stored through one, such as Git LFS, it cannot always tell whether the file changed: a filtered file git would hash again (routine right after a clone or a checkout, not only after an edit) comes under its own heading, `state not known (...)`, and its code version is `unknown`, not `uncommitted`. A filtered file git does not hash again is not listed at all, like any other unchanged file. Use it to find which commit last changed each result file, which of two files is newer, whether a file was deleted, and what the commit subjects say about reruns. It never shows file content or authors, runs nothing the project's git settings name, and replaces any line the safety scan flags with `<line withheld: safety scan found <kind>>`. Given one file instead of a folder, it lists that file alone. In the not-committed list, `!!` marks a file or folder git ignores (a file inside an ignored folder shows as that folder): never committed, so not clean.

Every path in the brief is relative to the repository's top level. When `history` says there is no repository, paths are relative to the folder Claude Code was started in and every code version is `unknown`.

For `reader_context.repository`, use the name of the top-level folder (the last part of the top level `history` prints). Never look up or write down the address the repository is hosted at: it can hold a password or a token.

## Choosing what to read

Read what the layout makes relevant to what was done and measured, usually in this order:

1. the README or notes, which say what the work is and how the files relate;
2. result files (JSON, CSV, YAML, logs) and run records;
3. configurations and prompts that a result depends on;
4. the script or notebook that produced the results, to see what was measured and how;
5. reports and exports that restate results.

Skip what records no work: dependency folders, caches, build output, virtual environments. In a large folder, list the names, read what the layout makes relevant and name what you skipped (the files or a pattern) under "Not covered".

A raw data file is evidence that the data exists, not a source of numbers. It gets one row: what it holds, its line count (the last number `show --numbered` prints, or the count in the size refusal of a file over 256 KB) and the file's path as its locator. Data the project refers to but does not hold gets a line under "What is missing".

When a file refers to something outside the named folders (a data file, a shared configuration, a script in another folder), ask the person before reading it. If they decline, or the file does not exist, record it under "What is missing".

## What `show` prints

The safety scan always runs over the whole file before anything is printed.

- A clean text file, with `--numbered`: each line with its number in front, counted from 1, blank lines included. Take a `<path>:<line>` locator from that number; never count lines yourself.
- A text file over 256 KB: a refusal on standard error with its size and line count, exit code 1. `--head <n>` prints its first n lines (at most 2000). Note under "Not covered" which lines you did not read.
- Any file too long to read at once: `--lines <from>-<to>` prints that part (at most 2000 lines) with each line's true number, so a long file can be read in parts without losing a locator.
- An image or binary data: one line naming the file, its type and size, ending "content not shown". Record that the file exists; you have read nothing from it, so it backs no number.
- A notebook (`.ipynb`): its JSON. Results are in the cells' `outputs`; point at them with a JSON pointer such as `#/cells/7/outputs/0/text/1`. A notebook exported to Markdown or HTML is a text file: use a line number.
- A safety refusal: one line per finding on standard error, `<file>: not shown, safety scan found <kind> on line <n>`, and exit code 1. The kind is `secret`, `email`, `phone` or `restricted-marker`. Handle it as `SKILL.md` says. Advise the person to remove the value, and to revoke it if it is a real secret, then ask for the brief again.

## Turning files into rows

- Give each number to the run the files say produced it. A result file's own fields (`run`, the prompt or configuration it names) and the README decide the role. A file name alone does not; when the name and the content disagree, report it under Conflicts.
- Write the value as the file holds it. A report or export that only restates a value from a results file, and agrees with it (`0.72` in the results file, `72%` in the report), is not a second measurement: keep one row, backed by the results file, and name the restating file and line in the Gap column.
- Two results of the same measurement for the same run, from different files that are each a source (two result files, two runs), need a status. Look for evidence that links them:
  - a commit subject that says one replaces the other ("rerun with the fixed seed", "replaces the October results");
  - a shared configuration or run identifier showing the newer file is a rerun of the older one;
  - the person telling you so.

  With such evidence the older row is `superseded`, the newer row is `current`, and the older row's Gap column names the newer file and the evidence. Without it, both rows are `unknown`. A later date, a later commit or a name like `final` is not evidence: newer files are often partial reruns, copies or mistakes.
- When two files give different values and nothing links them, list both under Conflicts with their locators, say what you looked for, and leave the choice to the person. Do not average them, and do not pick the newer, the larger or the more official-looking one.

## Saying what you do not know

The brief is used by a skill that cannot check the project for itself, so a gap you leave unsaid becomes a mistake in a contribution.

- A statement in the brief comes from a file you read in this session, with a locator. If you know something only from general knowledge or from what a file implies, leave it out, or say plainly that it is your inference and not in the files.
- When the files cannot answer something the person asked, the answer is "not found in the files read", with where you looked. That is a complete answer.
- When you update a brief that already exists, check every locator against the files as they are now. Do not carry a value or a locator over from the old brief without reading its file again.
