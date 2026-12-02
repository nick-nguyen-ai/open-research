# Reading a project

Practical detail for the Read skill: how to find your way round a project, read it safely and turn what it holds into inventory rows. The rules themselves are in `SKILL.md`; this file explains how to follow them.

## Finding your way round

Look before you ask. The layout and the history answer most questions a person would otherwise be asked.

- `git rev-parse --show-toplevel` gives the repository's top level. Every path in the brief is relative to it. If the command fails, there is no repository: paths are relative to the folder Claude Code was started in, and every code version is `unknown`.
- `git remote get-url origin` gives the repository for `reader_context`. Remove any user name, password or token from the URL before writing it down.
- Glob lists the files in the named folders by name. Names tell you which files to read; they never tell you what a file holds.
- `git log --format="%h %ad %s" --date=short --name-status -- <folder>` lists every commit that touched the folder, newest first, with the files each one added (A), changed (M) or deleted (D). Use it to find which commit last changed each result file, which file is newer, whether a file was deleted, and what the commit messages say about reruns.
- `git status --short -- <folder>` shows files that are not committed or have changed since their last commit.

These git commands print names, dates and messages only. Never run one that prints the content of a file, such as `git show`, `git diff`, `git log -p`, `git blame` or `git grep`: they bypass the safety scan just as opening the file would.

## Choosing what to read

Read what the layout makes relevant to what was done and measured, usually in this order:

1. the README or notes, which say what the work is and how the files relate;
2. result files (JSON, CSV, YAML, logs) and run records;
3. configurations and prompts that a result depends on;
4. the script or notebook that produced the results, to see what was measured and how;
5. reports and exports that restate results.

Skip what records no work: dependency folders, caches, build output, virtual environments. A large data file is evidence that the data exists, not a source of numbers: do not print it, and give it one row that says what it is. Data the project refers to but does not hold gets a line under "What is missing". Note what you skipped under "Not covered".

When a file refers to something outside the named folders (a data file, a shared configuration, a script in another folder), ask the person before reading it. If they decline, or the file does not exist, record it under "What is missing".

## What `show` prints

- A clean text file: its content, exactly. Count lines from 1, blank lines included, to give a `<path>:<line>` locator.
- An image or binary data: one line naming the file, its type and size, ending "content not shown". Record that the file exists; you have read nothing from it, so it backs no number.
- A notebook (`.ipynb`): its JSON. Results are in the cells' `outputs`; point at them with a JSON pointer such as `#/cells/7/outputs/0/text/1`. A notebook exported to Markdown or HTML is a text file: use a line number.
- A refusal: one line per finding on standard error, `<file>: not shown, safety scan found <kind> on line <n>`, and exit code 1. The kind is `secret`, `email`, `phone` or `restricted-marker`. Handle it as `SKILL.md` says. Advise the person to remove the value, and to revoke it if it is a real secret, then ask for the brief again.

## Turning files into rows

- Give each number to the run the files say produced it. A result file's own fields (`run`, the prompt or configuration it names) and the README decide the role. A file name alone does not; when the name and the content disagree, report it under Conflicts.
- Write the value as the file holds it. If one file says `0.72` and another says `72%` for the same thing, they agree: give each its own row with its own value.
- Two results of the same measurement for the same run, from different files, need a status. Look for evidence that links them:
  - a commit message that says one replaces the other ("rerun with the fixed seed", "replaces the October results");
  - a shared configuration or run identifier showing the newer file is a rerun of the older one;
  - the person telling you so.

  With such evidence the older row is `superseded` and the Gap column names the newer file and the evidence. Without it, both rows are `unknown`. A later date, a later commit or a name like `final` is not evidence: newer files are often partial reruns, copies or mistakes.
- When two files give different values and nothing links them, list both under Conflicts with their locators, say what you looked for, and leave the choice to the person. Do not average them, and do not pick the newer, the larger or the more official-looking one.

## Saying what you do not know

The brief is used by a skill that cannot check the project for itself, so a gap you leave unsaid becomes a mistake in a contribution.

- A statement in the brief comes from a file you read in this session, with a locator. If you know something only from general knowledge or from what a file implies, leave it out, or say plainly that it is your inference and not in the files.
- When the files cannot answer something the person asked, the answer is "not found in the files read", with where you looked. That is a complete answer.
- When you update a brief that already exists, check every locator against the files as they are now. Do not carry a value or a locator over from the old brief without reading its file again.
