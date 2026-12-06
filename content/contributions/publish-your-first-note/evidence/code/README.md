# Author notes: "Publish your first Note with the a4e plugin"

These notes are for the a4e skills that turn this folder into a Tutorial. They are not the Tutorial.

## The reader

A colleague at the bank. They have Claude Code, Node.js and git. They have a clone of the platform repository on their machine. They have never used a4e.

## The one outcome

A Note work folder that passes `a4e check` and has a content fingerprint. It is ready for the next step, opening the pull request.

## Why it matters

A contribution reaches the platform only after it passes the checks. Seeing a small Note pass them once, from start to end, shows the reader every command they will use for their own Note.

## What the reader must already know

- How to open a terminal and run a command in Git Bash (Windows) or a POSIX shell.
- How to change into their clone of the platform repository.
- What a Note is in one line: a short contribution whose title states one claim, backed by evidence.

## How to run it

Make a new, empty folder inside your clone of the platform repository. Copy this whole folder into its `evidence/code/` with `cp -R`, keeping the `sample/` folder as it is. Then copy `tutorial.sh` once more to the new folder's top. Run `bash tutorial.sh` from that folder.

The script reads these exact paths, so do not flatten `sample/`:

- `evidence/code/sample/index.md`
- `evidence/code/sample/evidence/claims.yaml`
- `evidence/code/sample/stringify-undefined.mjs`
- `evidence/code/sample/run-input.yaml`

This is the rehearsed copy: `mkdir -p <new>/evidence/code && cp -R <this folder>/. <new>/evidence/code/ && cp <this folder>/tutorial.sh <new>/`.

The script finds the clone with `git rev-parse --show-toplevel`, so the only rule is: run it from a folder inside your clone. It needs no network and installs no package. It needs Node.js, git and Claude Code only.

The script makes its own fresh environment in `home/`, inside the folder it runs in. It sets `HOME`, `A4E_HOME` and `CLAUDE_CONFIG_DIR` there. Your own Claude Code settings and your own a4e settings are never touched. Delete the folder when you are done.

## The steps, in order, and what each output means

One action per step. Each step whose command prints something writes it to `out/step-<n>.txt`. `<work folder>` below is `my-project/.a4e/work/json-stringify-drops-undefined`.

1. **Add the marketplace.** `claude plugin marketplace add <clone>/toolkit`. Shown: `out/step-1.txt`, one line, `Adding marketplace…✔ Successfully added marketplace: a4e (declared in user settings)`. "user settings" here are the fresh ones in `home/.claude`.
2. **Install the plugin.** `claude plugin install a4e@a4e`. Shown: `out/step-2.txt`, one line, `Installing plugin "a4e@a4e"...✔ Successfully installed plugin: a4e@a4e (scope: user)`. Both lines hold the characters `…` and `✔` as Claude Code prints them; copy them exactly.
3. **Name the installed a4e command.** Three lines: the array that finds `bin/a4e.mjs` in the installed plugin's folder, a `test` line that it found exactly one file, and the function `a4e() { node "${A4E_CLI[0]}" "$@"; }`. The script calls that installed copy, not the copy in the clone's `toolkit/` folder, so the run proves the installed plugin works. Nothing is printed, so nothing is shown. The `test` line prints nothing whether it passes or fails: in the script, `set -e` stops at a failure, but a reader typing by hand sees no message. Tell the reader to run `echo $?` right after the `test` line: `0` means exactly one installed a4e was found, `1` means it was not, and the install (step 2) must be checked.
4. **Tell a4e where the clone is.** `a4e config set platform <clone>`. The script passes the clone it found. a4e accepts only the top folder of a git repository with an `origin` remote. Shown: `out/step-4.txt`, `platform: ` and the clone's full path (`platform: D:\Project\OpenResearch` in the author's runs). The Tutorial says the reader's path differs.
5. **Make the project folder.** `mkdir my-project`. Nothing is printed.
6. **Create a Note work folder.** `a4e work init my-project --id json-stringify-drops-undefined --type note`. Shown: `out/step-6.txt`, the new work folder's full path, ending `my-project\.a4e\work\json-stringify-drops-undefined`. It names the run's own folder, so it differs from run to run; the Tutorial says the reader's path differs.
7. **Put the draft files in.** Two `cp` lines copy the sample Note's `index.md` into the work folder and its `claims.yaml` into the work folder's `evidence/`. Nothing is printed. The reader writes these files by hand for their own Note.
8. **Run the sample script.** `node evidence/code/sample/stringify-undefined.mjs > my-project/stringify-undefined.txt`. It prints nothing to the terminal; it writes two lines to `my-project/stringify-undefined.txt`, `{"id":7,"score":null}` and `[7,null,null]`. Shown: that file, recorded by the clean run because Implement watches it (see below).
9. **Record the run.** `a4e record --work-dir <work folder> --id other-01 --from evidence/code/sample/run-input.yaml --output evidence/code/sample/stringify-undefined.mjs --output my-project/stringify-undefined.txt`. It copies the script and its output to the work folder's `evidence/results/other-01/` and writes `evidence/runs/other-01.yaml`. Shown: `out/step-9.txt`, one line, `recorded run other-01 in evidence/runs/other-01.yaml with 2 outputs in evidence/results/other-01/`.
10. **Fingerprint the work folder.** `a4e fingerprint <work folder>`. Shown: `out/step-10.txt`, one line, `v1:` and 64 hexadecimal characters. A review scorecard names this fingerprint, and `a4e submit` checks that its copy of the folder has the same one.

**Verify: check the work folder.** `a4e check <work folder> --json`. Shown: `out/verify.txt`. The pass condition is `"findings": []`: every script check passed, and the command exits 0. Any finding would make it exit 1, and the script would stop there. This output is the same on every run.

The reader's fingerprint differs from the one the Tutorial shows. The run record holds the time it was recorded (`recorded_at`), and the fingerprint covers the run record, so every run gets its own value. The reader checks the shape (`v1:` and 64 hexadecimal characters), not the value.

Which outputs are the same on every run: `out/step-1.txt`, `out/step-2.txt`, `out/step-9.txt`, `out/verify.txt` and `my-project/stringify-undefined.txt`. `out/step-4.txt` is the same for one clone. `out/step-6.txt` names the run's folder and `out/step-10.txt` is the fingerprint: both differ from run to run.

## Notes for the clean run (a4e:implement)

Run from the fresh folder:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" run --work-dir ../../../.a4e/work/<id> --role other --id <run-id> --setup "claude plugin install a4e@a4e" --env-path home --watch out --watch my-project/stringify-undefined.txt -- bash tutorial.sh
```

- `--setup "claude plugin install a4e@a4e"` is the script's plugin install line exactly as the script has it. `--env-path home` is the folder it installs into. The install writes about 600 files under `home/`; naming it as the environment keeps them out of the list of files changed outside the watch paths.
- `--watch out` records every `out/step-<n>.txt` and `out/verify.txt`.
- `--watch my-project/stringify-undefined.txt` records step 8's file. A watch path may name one file, and that file need not exist before the run: `run` records each file under a watch path that is new or changed (`collectRun` in `lib/run.mjs`), and checks only that the path is inside the project before the command starts. Watching this one file, not the whole `my-project/` folder, keeps the work folder `my-project/.a4e/...` out of the record's outputs.
- The other files the run makes (`my-project/.gitignore`, which `work init` writes, and the work folder under `my-project/.a4e/`) are listed as changed outside the watch paths, or left out as git-ignored. Neither is an error.
- The script has no lock file, so `run` prints its "no lock file" note; that is expected.
- `out/step-4.txt` and `out/step-6.txt` hold full paths under the project folder, which is not the home folder. Run the clean run from a project outside the home folder, or `run` refuses those outputs.

## The sample Note

The Note claims: `JSON.stringify` drops an object field whose value is `undefined`. It also shows that `null` is kept, and that an `undefined` array item becomes `null`. It is a worked example, and it says so in its Context section.

Why this sample: it runs in a second with only Node.js, which the reader already has. It is offline and gives the same output every time. It is a small, real fact a colleague who builds requests for models or APIs could trip over. Its evidence is the script and its output, so it needs no reference. Its References section says "None.", and it has no `evidence/references.yaml`.

The author placeholder is `Example Author` (`example-author`). The Node.js version in its frontmatter, `24.12.0`, is the author's. A reader with another version still sees the same output; their own Note names their own version.

## Next step after the Tutorial

Opening the pull request is not in the script. It needs the network and a clean clone. Point the reader to the Contribute skill (`a4e submit`).

## Files

- `tutorial.sh`: the whole tutorial, top to bottom.
- `sample/index.md`: the sample Note's draft.
- `sample/evidence/claims.yaml`: its claims.
- `sample/stringify-undefined.mjs`: the sample command's script.
- `sample/run-input.yaml`: the run input for `a4e record`.
