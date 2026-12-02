---
name: implement
description: Use when someone preparing an A4E contribution asks to record work they already did, such as runs made before they had the plugin, as run records from their own scripts, result files and history. Checks each result for hard-coded values first, records only what the files, the history or the person establish, and writes unknown for the rest.
---

# Implement

This skill turns work a person has already done into run records, so a contribution can point at them. Each record is marked `recorded: after-the-fact`: it says honestly that it was written after the run, from the files and the history that remain and from what the person remembers. Reviewers and readers see that label. A record that says `unknown` where a fact is lost is worth more than one that looks complete because a gap was filled with a guess.

This version has record mode only. If the person asks to plan a new experiment or to run one now, say that planning and running are not available yet, and offer to record work they have already done.

## Rules that always hold

- Implement runs no git command and no content search over the project's files: names come from Glob, content only from `show`, history only from `history`. Do not open a project file with Read, Grep, `cat`, an editor or a script of your own. The skill's own reference files are read normally.
- A shell history file is read only when the person names it, and only that file, through `show`. Implement never goes looking for shell history on its own.
- Implement never runs the person's code, and never asks them to run it again to fill a gap in a record. A hard-coded result is different: it needs a real run before it is evidence, and saying so is not filling a gap.
- Keep observed facts apart from recollections. Observed facts come from the files and the history: a file's content, which commit added or changed it, what is not committed, a command written in a shell history file the person named or in a log the run wrote. Recollections are what the person tells you. Both can go in a record, but you always know, and say, which is which. A command in a README or in notes is how the script is meant to be run, not what was run: you may offer it to the person to confirm, and once they confirm it, it is their recollection.
- Never guess a command, a version, a seed or which run produced a file. Look first; if the files and the history cannot settle it, ask the person.
- Ask the person only for what the files and the history cannot establish, one question at a time.
- A fact that cannot be recovered is recorded as `unknown`, and Implement tells the person which contribution types that record can still support: an `unknown` exit code cannot back a result value.
- Never attribute a result file to a version of the code that changed after the file was written. Two versions of a file, or a result and a version, are related only when evidence links them: a commit, a commit subject, a shared configuration or the person's own statement. A later date or a name like `final` is not evidence.
- Check every result for hard-coded values before recording it. A script that writes a constant, a placeholder or a made-up number in place of a measured one produces no evidence, and Implement writes no run record for that result.
- Implement writes only under `.a4e/` in the person's project. It never edits, moves or deletes the project's files, and never edits `a4e.yaml` or a run record by hand: `work init` and `record` write them.

`references/record-mode.md` explains how to follow these rules in practice: reading the history, deciding each field, the checks for hard-coded results, what the `record` command accepts and refuses, and what a record with `unknown` can still support.

## 1. Find what to record

Start from the folders the person names, and from what they say: which run, which command, which result files, its role (baseline, treatment or other), its exit code. Their words are recollections; keep them as they said them.

If they point to a context brief that the Read skill wrote (`.a4e/briefs/<slug>.md`), read it through `show` and use its inventory as a list of pointers: which folders, runs and result files to look at. Read every file it names again yourself; take no value, run or code version from the brief on trust. The brief's paths are relative to the repository's top level, which `history` prints. When Claude Code was started in a subfolder, put that top level in front of each path (`show` takes an absolute path). When `history` says there is no repository, the Read skill wrote the paths relative to the folder Claude Code was started in: use them as they are from that folder.

If they name no folder and no brief, list the top-level folders with Glob, propose the folder that holds the work and ask them to confirm before reading any file's content.

## 2. Discover the layout and the history

Before asking anything, list the files in the named folder with Glob, then run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" history <folder>
```

`history` prints the repository's top level, the folder's path in it, then the commits that touched the folder, newest first, each as short hash, date and subject with its changed files (`A` added, `M` changed, `D` deleted, `R` renamed), then the files that are not committed, then any files under `state not known`. Commits made in one day share a date, so the order of the list, not the date, tells you which commit came first.

What to do with each kind of output:

- A file under `state not known` is stored through a filter such as Git LFS. `history` cannot tell whether it changed, which is routine right after a clone or a checkout. For a result or code file listed there, ask the person which version produced it, and write `unknown` only if they do not know.
- A line `<line withheld: safety scan found <kind>>` is not readable. Do not try to recover it.
- When `history` says the folder is not in a git repository, that git is not installed, that git refuses to read it, that git could not read its history, or that the repository has no commits yet, there is no history. The code version cannot be established from it: ask the person.
- `no commit touches <folder>` means nothing in the folder was ever committed. Treat every file as not committed.
- `not committed: not listed, because ...` means `history` could not tell which files are uncommitted: neither whether the code had changes that were not committed when the run was made, nor whether the result file was changed after it was last committed. Do not take the folder as clean. Ask the person both, one question at a time; the second decides whether the result's commit is the right anchor for the code version (see "4. Establish each fact").
- `showing the newest 50 commits; older commits exist` means the commit that added a result may be cut off. Before you decide a result has no commit, run `history` again with `--max <n>` (at most 500).
- Code the run used that lies outside the folder you ran `history` on (a shared module, a configuration in another folder) has its own history. Run `history` on that folder too, after asking the person if it lies outside the folders they named.

## 3. Read the files through `show`

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show --numbered <file>
```

Read the README or notes, each result file you may record, the script or notebook that wrote it and the configuration it reads. `show` runs the safety scan on the whole file first. When it refuses a file for a safety finding, tell the person which file and which kind of finding, read nothing from it and never try to open it another way; a result file `show` refuses cannot be recorded either, because `record` scans it too. A text file over 256 KB is refused unless you read its start with `--head <n>` (at most 2000 lines).

Then check the results. For each result file, find the lines of the script that compute each value you would record. If a value is a constant in the script, is written without being computed from the data, or comes from a placeholder or a random number, stop for that result: tell the person it is not valid evidence, quote the line number that sets it, and record no run that backs it. Carry on with any other results. If you read a script only in part with `--head`, the check covered only the lines you read: say so, and name the lines you did not read.

## 4. Establish each fact

Work through the fields of the run record, as `references/record-mode.md` sets out: `command`, `exit_code` and `role` are required; `code`, `runtime`, `started` and `ended` may be `unknown`; the other fields are given only when a file or the person states them.

The code version needs the most care. Work it out in these steps:

1. Find the result's commit: the commit that last added or changed the result file, in the `history` list.
2. The code version is inferred, with no question, in two cases only:
   - the code the run used (the script, and any configuration or prompt file it reads) has exactly one committed version up to and including the result's commit. A commit that adds the code for the first time together with the result counts; or
   - the result's commit subject states the link (for example "Results of the first evaluation run (python evaluate.py)").

   The code version is then the result's commit.
3. In every other case ask the person, one question. If they do not know, the code version is `unknown`. That includes:
   - the code was modified in the same commit as the result: the result may come from the code before or after that change;
   - the code has two or more committed versions up to the result's commit (a result changed after it was added is anchored on that change, so code changed in between counts);
   - the result is not committed;
   - `history` could not list what is not committed, for the result or the code.
4. If the code changed after the result's commit, or has uncommitted changes, the result is older than the current version and was not produced by it. Never record it against the current version. Tell the person, and if they asked about the current version, ask whether to record the result as a run of the earlier version instead.
5. In your summary, always say that a code version taken from the history was inferred from the history, not observed: the history shows when files were committed, not which code ran.

Whether the code had uncommitted changes when the run was made (`dirty`) is something the history cannot show: take it from the person, and ask if they did not say.

## 5. Ask, one question at a time

When a required fact or the code version cannot be established, ask the person for it, one question per message, and say why you are asking (what you found and what it does not settle). Accept "I don't know" as an answer: the field becomes `unknown`. Do not ask about optional fields the files do not mention; list them at the end as left out.

## 6. The work folder

A record goes into a work folder, `.a4e/work/<id>/`, in the project folder: the repository's top level that `history` prints, or the folder Claude Code was started in when there is no repository. That is where the Read skill keeps its briefs too. If the person names one, or there is exactly one under `.a4e/work/`, use it. If there are several and they name none, ask which. If there is none, create one. The id is the name the person gives, or else the last part of the folder they named, in lower case with hyphens. The type is Note, the only type available in this version:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work init <project-folder> --id <id> --type note
```

Run every command from the folder Claude Code was started in, and give paths as they are from there: when that folder is the project folder, `<project-folder>` is `.`. `work init` prints the new folder and adds `.a4e/` to the project's `.gitignore` when the project is in a git repository; tell the person. It exits 1 when the folder exists already or the type is not available, and prints why.

## 7. Write the run input and record

Choose the run id: the role and the next unused two-digit number in this work folder, such as `baseline-01` (the ids already used are under `runs` in the work folder's `a4e.yaml`, which you may read through `show`). Write the run input with Write to `<project-folder>/.a4e/run-inputs/<id>/<run-id>.yaml`, outside the work folder, then run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" record --work-dir <project-folder>/.a4e/work/<id> --id <run-id> --from <project-folder>/.a4e/run-inputs/<id>/<run-id>.yaml --output <result file>
```

Give one `--output` for each result file the run wrote. On exit 0 the command prints where it wrote the record and the copies. Exit 1 is a refusal and nothing was copied: the run id is taken (choose the next one), the safety scan found something (tell the person the file and kind it names), or an output is too large (see `references/record-mode.md` for recording a summary instead). Exit 2 is a mistake in the command or the run input; read the message, correct it and record again. Then read the record through `show` and check every field against what you established.

## 8. Tell the person

In a few plain sentences:

- where the record is, and which facts came from the files and the history and which from them, including that a code version taken from the history was inferred, not observed;
- each field recorded as `unknown`, each optional field left out, and why;
- what the record can and cannot back, as `references/record-mode.md` says for a Note;
- each result you did not record, and why (a hard-coded value, a result older than the code version in question, a refused file);
- the next step: once the runs are recorded, `a4e:write` can draft the Note from them.
