# The clean run of a Tutorial

A Tutorial needs one run of its whole script, top to bottom, in a fresh environment (spec N14): a live record with `observed.exit_code: 0`, `supplied.environment_clean: true` and every output the Tutorial will show (check U12). Only the `run` command writes such a record, because it observes the exit code while the script runs. This file says how to make that run. It is the one time Implement runs code: the tutorial's own script, once, when the person asks for it.

Follow it when the person asks to run their tutorial cleanly, or when `a4e:write` stopped because the Tutorial has no clean run. Record mode (`SKILL.md`, steps 2 to 8) does not apply: a clean run is never recorded after the fact.

## 1. The work folder and the code

The work folder is a Tutorial's: use the one the person names, or create it as `SKILL.md` step 6 says, with `--type tutorial`. Below, `<work-folder>` is its full path, `<project folder's full path>/.a4e/work/<id>`.

Read every file the tutorial uses through `show` (the scripts, the sample input, the lock file), so you know what each holds. Then copy them, byte for byte, into the work folder's `evidence/code/` with one command that names each file (a folder with `cp -R`) by its full path:

```bash
mkdir -p "<work-folder>/evidence/code" && cp "<full path of a file>" "<full path of another file>" "<work-folder>/evidence/code/"
```

Never re-type a file with Write: a copy made by hand can differ from the file in a character or a line ending, and a binary file (an image, a spreadsheet, which `show` gives only as a kind and a size) cannot be re-typed at all. Never copy a file that `show` reports a safety scan finding for: tell the person the file and the kind, and copy it only once they have removed the value. That folder is what the reader gets, and the Tutorial's commands name its files from the folder that holds it (`evidence/code/render.py`).

When the person keeps the tutorial's files in one folder of their own, with subfolders the script names (`sample/index.md`), copy the whole folder so its layout stays as the script expects: `mkdir -p "<work-folder>/evidence/code" && cp -R "<full path of their folder>/." "<work-folder>/evidence/code/"`. A copy that flattens a subfolder breaks every step that names a file in it.

Install from a lock file that pins every package: a requirements file whose every line pins an exact version, or `package-lock.json` with `npm ci` (check U3). `uv.lock` with `uv sync --frozen` pins every package too, but check U3 does not read `uv sync`, so the reviewer checks that install under U2. If the tutorial installs a package with pip, `uv pip`, conda, npm, pnpm or yarn without a version and no lock file pins it, tell the person that check U3 will fail and ask them for the lock file; never invent a pin.

### A tutorial with no lock file

Some tutorials install nothing from a package index: they use tools the reader already has, or install from a folder of the reader's own (`claude plugin install` from a marketplace in their clone). Then there is no lock file, and that is not a fault:

- check U3 reads only the installers named above, so it has nothing to fail; whether another install names its version is the reviewer's question under U2. Tell the person so, and that the Tutorial's Prerequisites must give each tool's version;
- `run` prints `a4e: note: no lock file ... so the environment is recorded with lockfile: none` before the script starts, and the record's `observed.environment` names the setup command and the environment folder you pass, with `lockfile: none`. Check U12 does not need a lock file;
- copy only `tutorial.sh` to the top of the fresh folder (section 3), and expect `lockfile: none` in `observed.environment` in section 5.

Never make a lock file up to fill the gap, and never add a pin the person did not give.

## 2. The script

Write the tutorial's steps, top to bottom, as one script, `evidence/code/tutorial.sh` in the work folder, with Write, unless the person already wrote it ("A script the person already wrote", below). It runs from a folder that holds `evidence/code/`, as the reader will, and it makes the fresh environment itself:

```bash
#!/usr/bin/env bash
# The whole tutorial, top to bottom, run from a fresh folder that holds evidence/code/.
set -euo pipefail

# Setup: a fresh environment, installed from the lock file
python -m venv .venv
. .venv/bin/activate
pip install -r evidence/code/requirements.txt

mkdir -p out

# Step 1: <the step's action>
<the step's command> > out/step-1.txt

# Step 2: <the step's action>
<the step's command> > out/step-2.txt

# Verify: <the check>
<the check's command> > out/verify.txt
```

- The Setup lines are the tutorial's own, in its order: `python -m venv .venv`, `uv venv .venv --python 3.12` or `npm ci --prefix evidence/code`, then the install from the lock file. In Git Bash on Windows a Python environment is activated with `. .venv/Scripts/activate`.
- Every command is the tutorial's own, as the reader types it. Never write an expected output into the script (no `echo` of the text a step should print): each output file must hold what the command printed.
- Each step that prints something writes it to `out/step-<n>.txt`, numbered as the Tutorial's steps, and the verification to `out/verify.txt`. Write only what the command prints as its output (`> out/step-<n>.txt`). Add `2>&1` only to a step whose expected output is the error message itself, which the Tutorial shows: an error often names a file by its full path, inside the home folder, and `run` refuses an output that holds the home folder's path (section 4).
- Every file the steps make goes under a folder the run watches: `out/`, or a folder the tutorial itself writes to (`build/`), each named with its own `--watch` (section 4). A file written elsewhere is not recorded: the run lists it as changed outside the watch paths, and the Tutorial cannot show it.
- A step whose output holds a full path (a command that prints the folder it made or the setting it stored) is saved like any other, and the Tutorial shows it with a sentence saying the reader's path differs. `run` refuses an output that holds the home folder's path: when the project folder is inside the home folder, such a step cannot be recorded. Tell the person before the run; the fix is theirs (the step prints a relative path instead, or the clean run is made in a clone outside the home folder). A step left on the screen only has no output to show, and the reviewer's check U6 is then likely to fail.
- `set -euo pipefail` stops the script at the first command that fails, so a run with exit code 0 ran every step.

### A script the person already wrote

When the person gives you a script of their own (often rehearsed before they ask for the clean run), it is the tutorial: copy it byte for byte with the rest of their files (section 1) and never rewrite it, not even to match the shape above. Read it through `show` and check it against the points above before the run. A clean run that cannot back the Tutorial wastes a run record, which is never deleted, so tell the person, before running, about each step that:

- prints something but writes it to no file under a watch path (that output cannot be shown, check U6);
- does more than one action (check U5 asks one action per step);
- writes an expected output instead of a command's own (`echo` of the text a step should print);
- prints a full path inside the home folder (above).

They fix their script, or say to run it as it is; you never edit it. If it names its steps differently from `out/step-<n>.txt`, keep their names: the Tutorial copies each output from the file the record lists.

## 3. The fresh folder

The run is made in a new folder inside the project folder, `<project-folder>/a4e-clean-runs/<id>/<run-id>/`, where `<id>` is the work folder's id and `<run-id>` the run's id: `other-` and the next unused two-digit number (`other-01`; the ids used are under `runs` in the work folder's `a4e.yaml`). Below, `<fresh-folder>` is its full path: the project folder's full path (the repository's top level that `history` prints, or the full path of the folder Claude Code was started in when there is no repository) followed by `/a4e-clean-runs/<id>/<run-id>`. List it with Glob first: if it exists, it is not fresh, so take the next number.

Make it with one command that copies the work folder's code byte for byte, never by re-typing a file:

```bash
mkdir -p "<fresh-folder>/evidence/code" && find "<work-folder>/evidence/code" -mindepth 1 -maxdepth 1 ! -name untracked -exec sh -c 'cp -R "$@" "$0"' "<fresh-folder>/evidence/code/" {} + && cp "<work-folder>/evidence/code/tutorial.sh" "<work-folder>/evidence/code/<lock file>" "<fresh-folder>/"
```

- `evidence/code/`: every file of the work folder's `evidence/code/`, as the script expects to find them, except its `untracked/` folder, which holds earlier runs' copies of their untracked files, not the tutorial's code (`find` hands the files to `cp` in one go, so a copy that fails stops the command);
- `tutorial.sh` and the lock file once more, at the top of the folder (`requirements.txt`, `package-lock.json`): `run` records the lock file's hash only from a lock file in the folder the command runs in (or the one `--lock` names); with none, it records the environment with `lockfile: none`. With no lock file, leave `"<work-folder>/evidence/code/<lock file>"` out of the last `cp`.

Then write `a4e-run.yaml` into the fresh folder with Write. It is the run input, which declares that the environment is fresh:

```yaml
schema: a4e/run-input@1
environment_clean: true
```

Write `environment_clean: true` only in this new folder, for a script that makes its own environment there. Never write it for a run that reuses an environment that already existed: that run is not clean. Write no full path into the run input: `run` refuses one that holds the path of the home folder.

Why this folder: `run` records only outputs inside the project (the folder that holds `.a4e/`), so a system temporary folder is refused; and a folder under `.a4e/` would put `.a4e/` into the output paths that the record and the Tutorial name, a4e's own folder, which repositories (the platform's among them) ignore as local state.

## 4. Run it

Before the first run, ask the person to commit the files `work init` wrote outside `.a4e/` (the `.gitignore` it made or changed, step 6 of `SKILL.md` says which), and wait until they have: whether a run is dirty is git's answer, so an uncommitted `.gitignore` is counted in every record as an untracked file left out of the code. You run no git command; the person commits.

Before the run, show the person `tutorial.sh` and the command, and run only when they say yes, unless their request already asks you to run it. Then run, from the fresh folder:

```bash
cd "<fresh-folder>" && node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" run --work-dir ../../../.a4e/work/<id> --role other --id <run-id> --setup "<the setup command>" --env-path <path> --watch out -- bash tutorial.sh
```

- `<fresh-folder>` is the fresh folder's full path (section 3), in double quotes, since a full path can hold a space. Give it in full, never relative: the `cd` must find the folder wherever the shell is.
- `--setup` is the script's install line, exactly as the script has it (`pip install -r evidence/code/requirements.txt`, `npm ci --prefix evidence/code`). It is recorded, not run: the script runs it. Several lines usually prepare the environment (one that makes the folder, `python -m venv .venv`, an activation, lines that point variables such as `HOME` into it); give the one that installs, because the record pairs it with the lock file. With no lock file it is recorded all the same, with `lockfile: none`: give the install line (`claude plugin install a4e@a4e`).
- `--env-path` is the folder the environment lives in, relative to the fresh folder (`.venv`, `evidence/code/node_modules`, or `home` for a script that points `HOME` into the fresh folder). `run` leaves it out of the files it lists as changed outside the watch paths, so name it even with no lock file: a tool installed there can write hundreds of files.
- `--watch` names each folder the steps write to, one `--watch` each (`--watch out --watch build`). It may name one file instead, which need not exist before the run (`--watch my-project/result.txt`): use that for a step that writes a file into a folder that holds other files the Tutorial does not show, such as a work folder the tutorial itself makes.
- `run` reads `a4e-run.yaml` from the fresh folder and writes the record into the work folder.
- Before the script starts, `run` records the code the run reads: the commit, the uncommitted changes (`git diff HEAD`, saved as `evidence/runs/<run-id>.patch`) and every untracked file in the fresh folder, each listed with its hash under `observed.code.untracked` and copied to `evidence/code/untracked/<run-id>/`: every one, the copies section 3 made (`tutorial.sh` and the lock file at the top included) as well as `a4e-run.yaml`. So the run keeps its own copy of the code it ran, which no later fix or copy changes. `.a4e/`, `.claude/`, `.harness/`, the environment folder, the watch paths and git-ignored files are left out. Other clean runs' folders, the fresh folder's own `evidence/code/untracked/` (earlier runs' copies, should one be copied in), `.gitignore` and `.gitattributes` are left out of the copies too, but they are untracked files the commit does not hold: the record counts them under `observed.code.untracked_elsewhere`, never naming them.
- The fresh folder is the run's whole untracked code. An untracked file elsewhere in the project (a sample the person has not committed yet, a note) is neither copied nor a reason the code cannot be rebuilt: the record keeps `dirty: true` and counts such files under `observed.code.untracked_elsewhere`, never naming them. Whether the tree is dirty is git's own answer, less only `.a4e/`, `.claude/` and `.harness/`: no file left out of the copies ever makes the record say `dirty: false`. The uncommitted changes to tracked files are saved, or refused, as for any run.
- A note `the code will be recorded as not rebuildable, and none of it saved: ...` before the script starts means part of the code could not be saved (a safety scan finding, the home folder's path, a file of the fresh folder that is not text and not byte for byte the file of `evidence/code/` at the same path, more than 5 MB, or a file named as a credential or settings file: `.env*`, `*.pem`, `id_rsa` and its kin, `credentials`, `settings.local.json`): the run goes on, nothing of the code is saved, and `observed.code.unrebuildable` says why. Tell the person what it says; it counts files of some kinds rather than naming them.
- With `--tool <name>=<version>`, once per tool the person names (`--tool claude-code=2.1.331`), the record keeps each version under `supplied.tools`, as the person gave it. Pass only versions the person gave; never look one up.

After this command the shell stays in the fresh folder. From here on, give every path in full (`show` takes a full path), or start the command with `cd <the folder Claude Code was started in> &&`; a relative path would be read from the fresh folder.

Read the result from what `run` prints, never from the shell's exit status, which the tool that runs the command may not report truly. A line `recorded run <run-id> in evidence/runs/<run-id>.yaml: the command exited with code <n>, ...` means a record was written, whatever the script did: `<n>` is how the script ended. The script's own output passes through first, so a tutorial whose script itself runs the plugin's `record` command prints a line that looks alike, `recorded run <id> in evidence/runs/<id>.yaml with <n> outputs in ...`, for the tutorial's own work folder: it has no exit code and is not this run's. `run`'s line is the one with `the command exited with code`, after everything the script printed. When that line is not printed, nothing was recorded; read the `a4e:` message:

- "holds the path of your home folder", before the run: a command word, the setup command or a field of `a4e-run.yaml` holds an absolute path in the home folder. The command is `bash tutorial.sh`, the script names files relative to its folder, and the run input holds no path.
- "the path of your home folder" after the safety scan, naming an output: the run happened, but that output holds the home folder's path (an error message, or a tool that prints where it is installed), so nothing was recorded or copied. Change the step so its output holds no full path (leave `2>&1` out, or have the command print relative paths), copy the script again, and run again with the next run id in a new fresh folder.
- "is outside the project": a watch path or the environment path is not inside the project folder. Give them relative to the fresh folder.
- "is pending": an output is over 5 MB, or a data file over 200 KB, so nothing was copied and the run waits for a summary. A Tutorial shows its outputs whole, so drop the pending run (section 7), change the step to print less and run again with the next run id in a new fresh folder.
- "exited with code 0 but wrote no file under the watch paths": no step wrote to `out/`.
- a run id already used: take the next number, in a new fresh folder.

Lines under "changed outside the watch paths and not copied" name files the steps made outside the watched folders. The list leaves out the environment folder (`--env-path`), the project's `.a4e/` and every file git ignores, so a folder the script made that a `.gitignore` ignores is not named even when it changed. If the Tutorial needs one of the files, watch its folder or the file itself (or write it under `out/`) and run again with the next run id in a new fresh folder.

## 5. Check the record

Read the record through `show`, by its full path, `<project folder's full path>/.a4e/work/<id>/evidence/runs/<run-id>.yaml`, and check:

- `recorded: live`, `observed.exit_code: 0` and `supplied.environment_clean: true`;
- `observed.environment` names the setup command and the lock file. When its `lockfile` is `none`, the fresh folder had no lock file at its top: expected for a tutorial with no lock file (section 1), a fault for one that has a lock file (copy it to the top and run again);
- `observed.code.untracked` lists `tutorial.sh`, the lock file, `a4e-run.yaml` and each file of `evidence/code/` under the fresh folder's path, and the work folder's `evidence/code/untracked/<run-id>/` holds a copy of each. A file that is not text (an image, a sample input) is copied too when it is byte for byte the file of the work folder's `evidence/code/` at the same path, since that file is already part of the evidence; any other file that is not text makes the code not rebuildable. When `observed.code` has `unrebuildable`, part of the code could not be saved: tell the person why;
- `observed.code.untracked_elsewhere`, when present, counts the untracked files the run's copies leave out: those outside the fresh folder, other clean runs' folders among them, and those section 4 names. They are not part of the run's code, and nothing of them was saved. Tell the person the count, so they can commit those files or leave them;
- `observed.outputs` lists one file for each step that prints something and one for the verification, as `results/<run-id>/a4e-clean-runs/<id>/<run-id>/out/step-<n>.txt` and `.../out/verify.txt`, under the work folder's `evidence/`. Read each through `show`, by its full path: it holds what that step printed. The list is in name order, so `step-10.txt` comes before `step-2.txt`: match each output to its step by its name, not its place.

A tutorial that makes its own work folder and records a run in it (as a Tutorial about the plugin does) has run ids of its own, which can be the same as this run's (`other-01` in both). This run's id is the one under `runs` in this work folder's `a4e.yaml`; the other belongs to the work folder the script made inside the fresh folder.

A run whose exit code is not 0 keeps its record; never edit or delete a record. Tell the person which step failed (the last output written, and the error the script printed) and that the tutorial's code needs their fix. Once it is fixed, copy the files again into the work folder's `evidence/code/` (section 1) and run again with the next run id in a new fresh folder.

## 6. Tell the person

- where the record is, its run id and that the script exited with code 0, and which output file holds each step's output;
- with no lock file: that the record's environment says `lockfile: none`, as expected (section 1), so the Tutorial's Prerequisites and Tested on give each tool's version as the person declares it (or as `supplied.tools` records it), and the reviewer judges an install with no version under U2;
- that `a4e-clean-runs/<id>/<run-id>/` holds the run's environment and copies; it is not part of the contribution and should not be committed. Ask them to delete the whole `a4e-clean-runs/` folder once the Tutorial is drafted, and before any other run in the project: while it is there, its environment slows the run command's search for files changed outside the watch paths, and every later run counts its files under `observed.code.untracked_elsewhere` (`run` leaves other clean runs' folders out of the code it records, never out of whether the tree is dirty). This run's record says `dirty: true`: it ran from a fresh, uncommitted folder, whose files `observed.code.untracked` lists. Implement does not delete it: it never deletes files;
- that the paths in the record name the fresh folder, which the contribution does not hold: the lock file it names is the copy of `evidence/code/<lock file>`, and each output was copied into the work folder's `evidence/results/<run-id>/`. The files under `evidence/code/` were copied into the fresh folder byte for byte, and the record lists each with its hash under `observed.code.untracked`, with the run's own copy of each under `evidence/code/untracked/<run-id>/`. A failed run's record stays true after a fix, since its copies are its own: the copies under `evidence/code/untracked/` are never edited or deleted. The hashes show which files were in the fresh folder, not that the script read each one;
- the next step: `a4e:write` drafts the Tutorial from this run, copying each output from its file.

## 7. A run left pending

A run goes pending when an output is over 5 MB, or a data file (`.csv`, `.tsv`, `.jsonl`) over 200 KB that the run input does not declare `synthetic`. Nothing is recorded or copied yet: `run` keeps what it observed in the work folder's `.pending/<run-id>.json` and prints "is pending". Neither the checks nor Contribute accept a work folder that holds one, so it is always finished or dropped.

- To record it, ask the person for a summary of each large output: a small file holding the numbers they report (counts, means, the rows they show), written anywhere in the work folder except `evidence/` (`summaries/`, say). The method is the command or procedure that made the summary from the original, in their words (`python summarize.py out/big.csv`). Then run, with full paths:

  ```bash
  node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" run finish --work-dir "<work-folder>" <run-id> --summary "<large output>=<summary>" --method "<the method>"
  ```

  One `--summary` for each large output. The record lists each summary as an output, with `derived_from` naming the original's path, hash and size and the method; the original is never copied. If an output changed since the run, `run finish` refuses and keeps the pending run: run the command again instead.
- To drop it (a Tutorial, which shows its outputs whole, or a run the person does not want), run `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" run discard --work-dir "<work-folder>" <run-id>`. It removes the pending file only; the outputs stay where the command wrote them.
