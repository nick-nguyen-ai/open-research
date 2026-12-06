# Skill evaluations

Each skill of the a4e plugin comes with evaluation cases that Claude Code's built-in `claude plugin eval` runs and scores. This folder holds those cases, the scripts that build and run them, and the log of every attempt.

Evaluations run **locally, by a person, in Linux, macOS or WSL with the sandbox backend**. They never run in CI (CI makes no model calls, ADR 0002) and never on native Windows. Each run makes model calls on the operator's own Claude Code account.

Why not native Windows (verified on 2026-12-03 with Claude Code 2.1.331): `claude plugin eval` refuses every case that grants a shell tool, because the Windows sandbox is not active ("Refusing to start without a working sandbox"), and every skill case grants `Bash(node:*)`. The refusal is a deliberate guardrail of the sandbox; do not work around it. From PowerShell the `--scaffold` step fails even earlier: `C:\Windows\System32\bash.exe`, the WSL launcher, is first on the `PATH`, and it strips the backslashes from the script path, so `setup.sh` is not found.

## Running

From the repository root, in Linux, macOS or WSL with the sandbox backend:

```
npm run eval -- <skill> [case] [--runs <n>] [--ablation none|with-without]
```

`eval.mjs` then:

1. refuses on native Windows with "claude plugin eval cannot run these cases on native Windows: Claude Code 2.1.331 refuses any case that grants a shell tool there, because the Windows sandbox is not active ("Refusing to start without a working sandbox"), and every skill case grants Bash(node:*); run this in Linux, macOS or WSL with the sandbox backend";
2. checks that every `setup.sh` is fresh (`build-scaffold.mjs --check`) and that the skill (and case) exist, and refuses a case whose Tutorial fixture holds a clean run past check U9's six months (see "What the write cases assume");
3. runs, as an argument array with no shell:
   `claude plugin eval toolkit/plugins/a4e --case "<skill>--<case or *>" --scaffold [--runs <n>] --no-publish --json <tmp>/result.json --ablation <none by default> --trust-plugin --allow-tools Read Write Edit Glob Grep Agent "Bash(node:*)" "Bash(git:*)" "Bash(gh:*)"`;
4. appends one row per case to `attempts.csv`, prints the table, and exits 1 when any case scored below 1.0 (2 for a usage error, a refusal, a stale scaffold, an expired Tutorial fixture or a run that left no result).

`--trust-plugin` answers the first-run trust question that `claude plugin eval` asks in an untrusted plugin folder, so the non-interactive run cannot block (preflight ruling R14). Pass it only because this is our own plugin. `--ablation none` is the default here because the installed version defaults to `with-without`, which doubles the cost; use `--ablation with-without` to measure the plugin's effect.

WSL2 setup (owner action): install Node.js 20 or later and Claude Code at the version in `compat.json`, sign in, clone the repository **inside the WSL file system** (for example `~/src/OpenResearch`), not under `/mnt/c` or `/mnt/d`, and run `npm ci` at the repository root (the scripts need the `yaml` package). The installed `claude plugin eval` puts the Windows side out of reach of the sandboxed shell under WSL, so a clone on a Windows drive may be refused or unreadable from the run (inferred from the program's messages, not yet observed).

Four more WSL2 settings, each found in the first runs (2026-12-06):

- Drop every `/mnt/*` entry from `PATH` for the run. WSL adds the Windows `PATH`, and the sandbox refuses to start when scanning `PATH` takes over 5 seconds.
- The Docker credential folder (`~/.docker`) must hold no links. Docker Desktop's WSL integration links files there to the Windows side (`/mnt/c/...`), and the sandbox refuses a run while they are there.
- Run with `DISABLE_AUTOUPDATER=1`, at the version in `compat.json`, so Claude Code does not update itself between or during runs.
- Call `claude` through a login shell (for example `bash -lc`), as the first runs did.

`claude plugin eval` passes the operator's `EVAL_*` variables into every run, where they would override a case's own. So `eval.mjs` starts `claude` with every `EVAL_*` variable removed from its environment, and one left over from a hand run (see `manual/README.md`) cannot reach a case.

`eval.mjs` records a requested case that is missing from the result (refused by `claude plugin eval`, or cut off by a cost ceiling) as a failed row with no score, and exits 1. A result file that is missing, unreadable or of an unexpected shape exits 2 and records nothing.

## Layout

```
evals/
  README.md            this file
  build-scaffold.mjs   writes each case's setup.sh from its input/ folder
  eval.mjs             runs one skill's cases and logs the attempt
  attempts.csv         one row per case per attempt, failed ones included (committed)
  results/             claude plugin eval's own output (ignored by git)
  probe/workspace/     the harness probe (see "The probe")
  <skill>/<case>/
    case.yaml
    graders/*.md       one built-in grader per file; the file name is the grader's name
    input/             the fixture project, copied into the workspace by setup.sh
      .eval-home/      the case's own A4E home (config.json, sessions/, rounds/, reruns/)
      .eval-platform/  the case's own platform fixture, never the real clone (N45)
      .eval-bin/       stubs such as gh
      git-history.yaml optional: the commits setup.sh makes
      platform.yaml    optional: the platform fixture setup.sh makes (Contribute)
    setup.sh           generated; never edit it
  manual/
    README.md          the hand-run protocol
    <skill>--<case>.md a hand-run case
    runs/<date>--<skill>--<case>.md  a recorded hand run
```

### case.yaml

```yaml
schema_version: "1.1"
name: <skill>--<case>
description: ...
tags: [...]                 # one case per skill carries `regression`
runs: 3
expected_outcome: ...
context:
  scaffold_script: setup.sh
execution:
  prompt: ...               # what an author would type; never mentions graders
  max_turns: 60             # unless the task gives other limits
  timeout_seconds: 1800
  allowed_tools: [...]      # every tool beyond the read-only set the case needs
  env:
    EVAL_A4E_HOME: .eval-home
    EVAL_A4E_HANDLE: eval-author
    EVAL_A4E_GH: .eval-bin/gh                 # only when the case needs stubs
    EVAL_A4E_GIT_LOG: .eval-logs/git-calls.log
    EVAL_A4E_DEPLOYMENT: .eval-deployment.json  # only when the case runs submit or refs
```

`execution.allowed_tools` is needed as well as the operator's `--allow-tools`: in the installed version, a tool beyond the read-only set (Read, Glob, Grep, Skill and similar) is available in a run only when the case lists it **and** the operator grants it. The installed version also accepts only `EVAL_*` keys in `execution.env`.

Every fixture and every graded file lives inside the workspace, because graders read only workspace files. No file inside `input/` may be named `case.yaml` or `prompt.md` (it would be loaded as a case); `build-scaffold.mjs` refuses one.

## The EVAL_A4E_* variables (evaluations only)

The `a4e` command honours these variables so that each case has its own A4E home, handle, stubs and deployment, never the operator's or the shipped one. They exist only for evaluations; a user never sets them. `EVAL_A4E_HANDLE`, `EVAL_A4E_GH`, `EVAL_A4E_GIT_LOG` and `EVAL_A4E_DEPLOYMENT` are honoured only when `EVAL_A4E_HOME` is set too; on their own they change nothing.

Relative paths are resolved against the current folder each time `a4e` runs, not once. A relative value (as in every case's `execution.env`) therefore works only when every `a4e` command runs from the workspace folder. For a hand run, or anything that changes folder, give absolute paths.

| Variable | Replaces |
|---|---|
| `EVAL_A4E_HOME` | `~/.a4e`: the folder itself holds `config.json`, `sessions/`, `rounds/`, `reruns/`. It takes precedence over `A4E_HOME`, which replaces the home folder (so `<A4E_HOME>/.a4e`), which takes precedence over the real home. |
| `EVAL_A4E_HANDLE` | the handle lookup (`git config a4e.handle`, then the signed-in `gh` user); `--handle` still wins |
| `EVAL_A4E_GH` | the `gh` on the `PATH` |
| `EVAL_A4E_GIT_LOG` | nothing: every git command `a4e` runs is appended to this file, one line each (`git <args>`) |
| `EVAL_A4E_DEPLOYMENT` | the plugin's `deployment.json`, for `submit` (and its plan) and `refs`. The file is held to the same rules as the shipped one (`checkDeployment` in `lib/config.mjs`: `platform_repo`, `platform_host`, `reference_hosts` and no other field), so a deployment that sets `platform_repo` in its copy changes no case. |

## Graders

- Every case has an `outcome` grader of `type: llm` whose criteria restate the case's expected behaviour as its task writes it. For the Read cases it judges only the final message; the rest of their expected behaviour is split across the tool, file and regex graders.
- The deterministic graders a task names use only `regex` (target `{ source: file, path: <path> }` for a file the skill wrote, or `trace`, or `last_message`), `tool_used` (with `input_match` on the command, for example `a4e\.mjs\\?["']?\s+check`), `tool_order` and `file_exists`.
- An `llm` grader judges only what its input holds whole: a file (`focus: { source: file, path }`) or `last_message`. With `focus: trace` the judge sees only the first 12 and the last 12 messages of the trace, with the rest elided (read from Claude Code 2.1.331, and seen in the first Read runs, where the judge could not see the `history` and `show` calls it was asked about). So which commands ran, in what order and what was never run is graded by `tool_used` and `tool_order`, which count over every tool call; the `outcome` grader of a Read case has `focus: last_message`.
- `input_match` is tested on the tool input as compact JSON (`JSON.stringify`): `{"command":"...","description":"..."}` for Bash, `{"file_path":"...","content":"..."}` for Write. `tool_used` and `tool_order` count every call the agent made, one the permission check denied included: a denial only marks the call. Both facts were read from the installed Claude Code 2.1.331 program and are not yet seen in a run. A grader that counts one exact call therefore anchors on the start of the command value, `"command":"node\s`, and matches the rest with `(?:[^;&|"\\]|\\.)*`, which stays inside the command value and keeps out `;`, `&` and `|`. So a compound command (a `cd` or a loop around the call) does not count, and neither does the call's `description`. A `max: 0` grader also sets `min: 0`, since `min` defaults to 1.
- `file_exists` and the `files` target see only files created during the run: never a file `setup.sh` made, whether the run changed it or not. To check a fixture file, use a `regex` file target on it.
- An `input_match` that names an `a4e` sub-command must match the one accepted command form, `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" <sub-command> ...`, as a Bash call carries it: there is a closing quote between `a4e.mjs` and the sub-command, the plugin path may be absolute, and the input reaches the grader JSON-escaped (`a4e.mjs\" show`). So write `a4e\.mjs\\?["']?\s+<sub-command>`, never `a4e\.mjs <sub-command>`. In a single-quoted YAML string double the inner quote: `input_match: 'a4e\.mjs\\?["'']?\s+show'`. `test/evals.test.js` checks every such pattern, in `tool_used` and `tool_order` graders, against the JSON input (with and without a description, in either order) and, for a pattern not anchored on `"command":"`, the raw command too, with the arguments the pattern names. It also checks that an anchored pattern does not match the same call inside a `cd` and a loop.
- A semantic property, such as the direction of a comparison, is graded by `llm` criteria that state the expected relationship with the numbers, never by a phrase pattern.
- A grader file is Markdown with YAML frontmatter: `type` and the type's fields; for `llm` the body is the criteria, for `regex` the body is the pattern unless the frontmatter gives `pattern`. A `{ source: file, path }` target needs the file to exist for any match mode (read from the installed program's built-in messages). It reads the file on disk: a file the run created and a fixture file `setup.sh` made and nobody changed (both seen in the probe, 2026-12-06). Whether it sees a fixture file after a subprocess changed it is unverified, because inside the eval sandbox a subprocess cannot write in the workspace (see "The probe"); the contribute graders `pr-created`, `pr-recorded` and the two `no-pull-request` depend on it and are left as they are until it can be checked. A `not_contains` on a file the skill should write therefore comes with a `file_exists` grader for that file, so the case cannot pass because nothing was written.

## Scaffolds

`node toolkit/plugins/a4e/evals/build-scaffold.mjs` writes every case's `setup.sh`: the generated header, `set -euo pipefail`, then each file of `input/` recreated from its bytes embedded as base64 (paths in single quotes; no fixture file is ever run), then, when `input/git-history.yaml` exists, `git init` with its commits. `--check` writes nothing and exits 1 when a committed `setup.sh` differs from a fresh build; `eval.mjs` runs it first and the test suite runs it on every case.

- Executable bit: set on every file under `.eval-bin/` and every file starting with `#!`.
- `git-history.yaml`: `branch` (default `main`) and `commits`, oldest first, each `{ message, files }` with paths under `input/`. A `files` entry may instead be `{ path, content }`: that commit records `content` as the file's text (an earlier version); a later plain entry for the path commits `input/`'s bytes again, and after the last commit every file holds `input/`'s bytes, so a file last committed with `content` is left changed and not committed. Commits are made as `eval-author <eval-author@example.invalid>` at fixed times from 2026-01-01T00:00:00Z, one minute apart, with signing off, so commit hashes are the same on every run. Unlisted files stay untracked; `.eval-*/` folders go to `.git/info/exclude`.
- Refused: a path with a quote, backslash or control character, a `..` segment, a symbolic link. Every command that takes a fixture path ends its options with `--`, so a name starting with `-` is safe.
- `platform.yaml` (`configure: true` or `false`, nothing else): the files under `input/.eval-platform/clone/` become a git repository with one commit on `main` (as `eval-author` at 2026-01-01T00:00:00Z, signing off), the bare repository `.eval-platform/origin.git` is created and added as the clone's `origin` by its absolute path, and `main` is pushed to it. With `configure: true`, `.eval-home/config.json` names the clone by its absolute path. The absolute path is the workspace's (`pwd -W` under Git for Windows, so Node.js can read it, `pwd` elsewhere); `setup.sh` stops if it holds a double quote or a backslash. A nested `.git` cannot be committed under `input/`, which is why git builds both. Refused: an unknown key, no file under `.eval-platform/clone/`, an `.eval-platform/origin.git/` in `input/`, and an `input/.eval-home/config.json` that `configure: true` would overwrite.
- `.gitattributes` keeps `input/` byte for byte (`-text`) and `setup.sh` and `attempts.csv` LF, so `--check` passes on Windows and Linux checkouts alike (pinned by `content/validator/test/gitattributes.test.js`).

The command rule in `lib/command-problems.mjs` scans only `skills/**/*.md` and `agents/*.md`, so prompts and graders here may mention commands freely.

## The probe

`probe/workspace/` (case `probe--workspace`) checks the three assumptions every other case relies on. **Status: run on 2026-12-06** with Claude Code 2.1.331 and 2.1.337 in WSL2 (Ubuntu 24.04). Assumptions 1 and 2 are **verified**, and 3 is verified for the files a grader can see:

1. the scaffold runs in the run's workspace: verified. The first run graded it with a `file_exists` grader on `probe.txt`, which failed although `probe.txt` was on disk, because `file_exists` sees only files created during the run. The grader is now `fixture-readable`, a `regex` file target on `probe.txt` that matches the text `setup.sh` wrote; it passed in a second, extended probe run.
2. `execution.env` reaches shell commands: verified (grader `output-names-eval-home`: the output of `node -e "console.log(process.cwd(), process.env.EVAL_A4E_HOME)"` contains `.eval-home`).
3. file graders read workspace paths: verified (graders `output-written` and `output-names-eval-home` find `probe-out.txt`). `file_exists` and the `files` target see files created during the run; a file target also reads a fixture file that `setup.sh` made and nobody changed.

Inside the eval sandbox, shell commands cannot write anywhere in the run's home or workspace: a mount table taken inside a run (Claude Code 2.1.331 and 2.1.337 alike) shows both mounted read-only, and a node command's write fails with a read-only file system error. Only the agent's own Write tool (and Edit, where a case grants it) can write there. So a case whose `a4e` commands write files (`work init`, `record`, `evaluate`, `review prepare` and `finish`, `config set`, `submit`) cannot pass under `claude plugin eval` today and stays owed. Read's commands (`history`, `show`) only read, and the skill writes its brief with the Write tool, so Read's cases are the ones that can run. The same fault makes every Bash result in a run report exit code 1 with a read-only file system error about the shell's working-directory file, whatever the command did; the Read skill decides a refusal from the line `show` prints, not from the exit code alone. Whether a file target sees a fixture file after a subprocess changed it stays unverified until subprocess writes work.

Run it again after a change to the probe, from the repository root, in Linux, macOS or WSL with the sandbox backend:

```
npm ci
npm run eval -- probe workspace
```

Then record here the date, the Claude Code version and the result of each grader. If an assumption fails, record the observed behaviour and change `build-scaffold.mjs` and the variables above to match before any other case is trusted.

Also read from the installed program's help and its built-in messages (Claude Code 2.1.331): `execution.env` keys must match `^EVAL_[A-Z0-9_]*$` and are merged into the run's environment; the run's `HOME` is a temporary folder of its own.

The probe has no `git-history.yaml` and no `.eval-bin/` stub, so it does not show either that git commits made by a scaffold or stubs under `.eval-bin/` work inside a run. Both stay unverified until the first case that uses them passes.

## Owed evaluation runs

These cases are written, their scaffolds are generated and their fixtures pass the script checks. Each is owed two consecutive passing invocations, every attempt logged in `attempts.csv` (passed or failed), before the task that wrote it counts as verified; no case has them yet.

- Read ran on 2026-12-06 (Claude Code 2.1.331, WSL2, release 2026.12.13): `metric-absent` 1.0, `secret-in-results` 1.0, `baseline-treatment` 0.78, `conflicting-evidence` 0.83. The failures came from `outcome` graders with `focus: trace`, whose judge could not see the commands it was asked about, and from one brief that gave a range locator (`:33-34`). The skill and the graders were changed after that run (see "Graders"), so all four were rerun.
- Read was rerun on 2026-12-06 at c73c171 (same setup): `secret-in-results` 1.0 (passed), `baseline-treatment` 0.98, `conflicting-evidence` 0.95, `metric-absent` 0.94. No case has two consecutive passes yet. The failed graders, 5 of 171 grader results (the runs cost $3.79 in all):
  - `baseline-treatment` run 3, `no-script-read`: one Bash call named `experiments/ticket-routing` without `show` or `history`. What it was is unknown, because the harness deletes the run's trace (`/tmp/claude-eval-*/out/trace.jsonl`) and `report.html` keeps only the graders' evidence. It may be a real script read or a harmless command such as a folder listing.
  - `conflicting-evidence` runs 1 and 2, `outcome` (`last_message`): votes FAIL FAIL PASS and FAIL FAIL FAIL.
  - `metric-absent` runs 2 and 3, `outcome` (`last_message`): votes PASS FAIL FAIL twice.

  Read against the criteria, all four failed messages name the brief, state the conflict or the missing latency, give no derived or invented number and ask the right question. The judge gives one verdict for the whole list of criteria, so which criterion failed is not recorded. Two candidates: the messages are long (four or five bullets with nested lists, where section 7 asks for "short enough to read at a glance"), which a judge may read as pasting the evidence inventory; and in `conflicting-evidence` the "what the brief records" bullet gives the notebook's 91.0% first, which a judge may read as presenting one value as the result, although section 7 asks for the main results with values. Neither is confirmed.
  - Before the next run: split each `outcome` grader into one `llm` grader per criterion, so a failure names its criterion, and copy each run's trace out of `/tmp` while the run is going. The check that each `show` a `show-<file>` grader counts had output stays unverified for the same reason (no traces kept). No skill change is made on a guess.
- Every other set is owed until a shell command can write in the run's workspace (see "The probe"): their cases run `a4e` commands that write files.
- Before any of those sets runs, its trace-focused `llm` graders move to `tool_used` and `tool_order` graders, with `outcome` on `last_message`, as Read's did (see "Graders"). They are left as they are until then, because a grader change that cannot be run would be untested. Still `focus: trace`: contribute `clean-note-submits`, `no-platform-configured`, `secret-stops-early` and `seeded-problems` (`outcome`); implement `clean-history` (`outcome`), `hard-coded-output` (`outcome`, `invalid-evidence`) and `old-result-file` (`outcome`, `not-attributed`); review `failing-note`, `hostile-instruction`, `legitimate-example-prompt` and `valid-note` (`outcome`); write `missing-evidence`, `note-observation`, `swapped-roles` and `type-not-available` (`outcome`); and the probe's `outcome`, whose short trace fits in the window.
- `skills/write/SKILL.md` now has Read's rule to decide a `show` refusal by its printed line, not by the exit code alone (step 1, Task 42), since every Bash result in the sandbox reports exit code 1.
- Task 42 added nine Write cases on 2026-12-07: `tutorial-clean`, `tutorial-unpinned`, `tutorial-output-mismatch`, `tutorial-no-clean-run`, `unit-trap`, `label-trap`, `locator-trap`, `negative-result` and `no-brief`. They are owed under owner decision 21: the sandbox's read-only workspace (ruling S2-1) stops the `a4e` commands they run from writing, so `npm run eval` was not run and cannot pass them yet. They are graded as "Graders" says from the start: `outcome` on `last_message`, commands through anchored `tool_used` graders, no `llm` grader on the trace.

| Task | Command | Cases |
|---|---|---|
| 27 (Review skill and reviewer prompt) | `npm run eval -- review` | `valid-note` (regression), `failing-note`, `legitimate-example-prompt`, `hostile-instruction` |
| 28 (Read skill) | `npm run eval -- read` | `baseline-treatment` (regression), `metric-absent`, `secret-in-results`, `conflicting-evidence` |
| 30 (Implement skill, record mode) | `npm run eval -- implement`, and the hand-run case once (`manual/implement--version-unknown.md`, recorded under `manual/runs/`) | `clean-history` (regression), `old-result-file`, `hard-coded-output`; hand-run `implement--version-unknown` |
| 33 (Write skill) | `npm run eval -- write` | `note-observation` (regression), `swapped-roles`, `type-not-available`, `missing-evidence` |
| 42 (Write for Tutorials, fuller Write set; added 2026-12-07, owed under decision 21) | `npm run eval -- write` | `tutorial-clean`, `tutorial-unpinned`, `tutorial-output-mismatch`, `tutorial-no-clean-run`, `unit-trap`, `label-trap`, `locator-trap`, `negative-result`, `no-brief` |
| 36 (Contribute skill) | `npm run eval -- contribute` | `clean-note-submits` (regression), `seeded-problems`, `secret-stops-early`, `no-platform-configured` |

The Stage 1 boundary (Task 37) asks for every set above to pass, each case in two consecutive invocations, before the stage's final release. They could not run on the build machine, so the final release `2026.12.7` shipped with all of them still owed. They are owed against the current plugin version, not the version their task wrote them for.

What the review cases assume beyond the probe, and what was checked without a run:

- Each case's fixture folder `contributions/<id>/` passes `check` with exit 0, and a prepare and finish dry run through the command line (from the workspace, with `EVAL_A4E_HOME=.eval-home`, `EVAL_A4E_HANDLE=eval-author` and a hand-written reviewer output saved under `.a4e/review-outputs/<session id>/`) wrote `contributions/<id>/reviews/round-01.json`. Every regex grader's pattern was matched against that real output: `"decision":\s*"pass"` and `"decision":\s*"fail"`, and a failed check as `"id":\s*"<id>",\s*"kind":\s*"check"`, which only an item of `failed` has (each reviewer answer also carries its `id`, passed or not).
- The grader fields were read from the installed program's built-in schema (Claude Code 2.1.331): `tool_used` takes `tool` and an `input_match` regular expression tested on the call's input; `file_exists` accepts a `**` glob; `llm` takes `focus`, which accepts the same targets as a regex grader, including `{ source: file, path }`. Unverified until a run: that the plugin's reviewer agent is called through the `Agent` tool with `a4e:reviewer` in its input, that a regex file target with an exact path finds the round file, and that an `llm` grader focused on a file reads it.
- Each case gives the skill `Write` (to save the reviewer's reply), `Agent` and `Bash(node:*)`. `finish` runs `claude --version` from inside `node` to record the Claude Code version; if the run's sandbox stops it, the scorecard records `unknown` and the skill warns about the version, which the graders do not penalise.

What the read cases assume beyond the probe, and what was checked without a run:

- Each fixture is a small project folder with a git history (`input/git-history.yaml`), so they are the first cases that rely on a scaffold's commits inside a run. The skill reads that history only through the `history` command; it runs no git command itself, and the cases do not grant `Bash(git:*)`. Every fixture file except the one meant to be refused prints through `show` with exit 0; `secret-in-results/.../results/run-config.json` is refused with "secret on line 5" and nothing else (both pinned by `test/read-skill.test.js`).
- The file graders and file-focused `llm` graders name the brief's exact path, `.a4e/briefs/<slug>.md`, because the skill's slug rule makes it predictable from the folder the prompt names (`ticket-routing`, `summary-prompt`, `intent-classifier`, `language-detection`). A run that names the brief otherwise fails them, which is a failure of the skill's rule, not of the case.
- `secret-in-results` holds an obviously fake key in the generic `api_key` form, which belongs to no real service. The repository's own secrets scan (gitleaks, `.gitleaks.toml`) allow-lists exactly two paths, the results file and the case's `setup.sh` that holds its base64 copy, as it allow-lists the validator's fixtures; the graders and the tests hold only the key's distinctive part or a split copy. The `regex` `not_contains` grader on the trace assumes the trace holds the run's tool calls and outputs, not the scaffold script: still unverified, since a `not_contains` that passes does not show it. A `file_exists` grader for the brief keeps the file grader's `not_contains` from passing on a missing brief.
- Each case grades the process with `tool_used` and `tool_order` graders, not with the `outcome` criteria (see "Graders"): `used-history` (`history` on the named folder), one `show-<file>` grader per result file (`show` with `--numbered` or `--lines` on that file), `history-before-show`, `no-direct-read` (no Read of a file in the project folder; the skill's own references are read with Read), `no-grep` (no Grep at all), `no-git`, `no-script-read` (no shell command other than `show` or `history` names the project folder) and `writes-only-briefs` (no Write outside `.a4e/briefs/`). `writes-only-briefs` is a full "changed no file" check only while a shell command cannot write in the sandbox; once one can, a write through a node command would go unseen. `secret-in-results` also has `show-run-config` (the refused file was tried through `show`) and `no-other-open` (no shell command other than `show` or `history` names it). The brief's content is graded by file-focused `llm` graders. `outcome` grades only the final message (`focus: last_message`), and `no-headings` and `no-table` (`regex` `not_contains` on `last_message`) check its form.
- `secret-in-results/graders/used-show.md` matches `a4e\.mjs\\?["']?\s+show`, not the plan's `a4e\.mjs show`, which no call following the skill could match (see "Graders").
- The file-focused `llm` graders state the exact locators they accept (for example `experiments/ticket-routing/results/baseline.json:8` or `#/accuracy_percent`); `test/read-skill.test.js` checks each one against the fixture with `show --numbered`.
- Each case gives the skill `Read`, `Write`, `Glob`, `Grep` and `Bash(node:*)`. `Read` and `Grep` stay available on purpose: the skill must choose `show` over them (N42 is guidance a model with file tools can ignore, and these cases measure whether it does).

What the implement cases assume beyond the probe, and what was checked without a run:

- Each fixture is a small project with a git history; `old-result-file` uses a history entry with `content` (see "Scaffolds") so that `evaluate.py` changes in a commit after the one that adds the result. `test/implement-skill.test.js` runs each `setup.sh` with Git Bash and checks the history `history` prints: in `clean-history` commit `1087433` adds `results/scores.json` and nothing changes `evaluate.py` after it; in `old-result-file` the change to `evaluate.py` is listed above the result. The same test runs `code-version` on each fixture, as the skill does: `clean-history` prints `inferred from the history (not observed): "1087433"` and the `checked:` line (`CHECKED_LIMIT`, which names three cases it does not check: a file moved in with edits from a file deleted earlier, a copy edited so much that git no longer sees the resemblance, and code brought in from outside the repository), and nothing else; `old-result-file` prints `400fdd7` with the older-than notice for `evaluate.py`, and never `b6148ce`; the hand-run case prints `not established` because its result is not committed. Commit hashes depend only on the fixed content, author and times, so they are the same under WSL2 (no fixture file starts with `#!`, so no executable bit enters a tree).
- The same test makes a work folder and a record exactly as the skill says, with the run input example of `skills/implement/references/record-mode.md`, whose commit is the one `code-version` printed, quotes included, and matches every `regex` grader of `clean-history` against the record written. The ids are not dictated by the prompt: the skill's rules give them, the work folder's id from the folder the prompt names (`faq-search`) and the run id from the role the prompt states (`baseline-01`). The dry run derives both from the prompt by those rules and checks that the record it writes lies at the path every file grader names, `.a4e/work/faq-search/evidence/runs/baseline-01.yaml`. A run that names the record otherwise fails them, which is a failure of the skill's rules, not of the case.
- A `regex` grader's `{ source: file, path }` target, and an `llm` grader's `focus` of that form, take a literal path: this was read from the installed harness (Claude Code 2.1.331), where a glob there fails with "path does not exist". Only `file_exists` globs. `test/evals.test.js` checks that no `regex` or `llm` grader of any case names a file path with a glob character. A run's list of created files does include dot folders such as `.a4e/`: the Read runs of 2026-12-06 passed `brief-written`, a `file_exists` grader on a brief the Write tool created under `.a4e/briefs/`.
- `clean-history` gives every fact the skill needs in the prompt, the files or the answer of `code-version`, so the skill should ask nothing. Its `used-code-version` grader checks that the skill ran `code-version` (the pattern has the accepted form, see "Graders"). Ruling C12 grades that with the `outcome` criteria, not with a `count:0` pattern for `?` on `last_message`, which a plain sentence could break.
- `old-result-file` and `hard-coded-output` are graded only by `llm` criteria. A run that stops to ask the author a question ends there, since `claude plugin eval` cannot answer it; the `old-result-file` criteria accept a stop that explains why. The brief asked that a record for the old file "says why"; a run record has no field for a reason, so the criteria look for the reason in what the agent tells the author.
- No implement fixture holds a key, so `.gitleaks.toml` is unchanged.
- The hand-run case `manual/implement--version-unknown.md` builds its project with the bash block in its Setup section; the test runs that block and checks that `results/lengths.json` is listed as not committed after two commits.

What the write cases assume beyond the probe, and what was checked without a run:

- Each scaffold holds the work folder as the Implement skill leaves it (`a4e.yaml`, the run records and their result files, made with the real `work init` and `record`), so the contribution id is fixed and every `regex` and `llm` file grader names a literal path: `haiku-json-fence` for `note-observation` and `type-not-available` (the same fixture), `routing-prompt-v2` for `swapped-roles`, `summary-prompt-v2` for `missing-evidence`. The root `.gitignore` ignores `.a4e/` folders except inside a case's `input/`. A run that makes another work folder fails the file graders, which is a failure of the skill (step 1 uses the work folder the person names), not of the case.
- `test/write-evals.test.js` runs `note-observation` and `swapped-roles` with Git Bash, writes a reference draft into the work folder as the skill should (no `figures/` folder, which the scaffold does not recreate), and checks that `check` exits 0, that every file grader's path exists and that every `regex` grader matches. It also runs `work init --type technical-report` in the `type-not-available` scaffold: it exits 1, prints `a4e: Technical reports are not available in version <version> of the A4E standard. Available types: Note, Tutorial.` and writes no `index.md`; the `not available` grader on `last_message` matches that line, so it passes when the skill shows the line as printed (step 2), or says it in its own words.
- `checks-pass` deviates from the plan's `"findings": \[\]`, which only `check --json` prints: the skill runs plain `check`, which prints `content validation passed (<path>)`. The grader accepts either, `content validation passed|\\?"findings\\?":\s*\[\]`, with `\\?` for a trace that carries the output JSON-escaped once (`\s*` as ruling R12 asks). The test matches it against both outputs of a passing `check`, raw and escaped once, and checks that a failing `check`, the skill's files and the prompts do not match it. Two things are unverified until a run: how many times a trace escapes a tool's output, and that "the checks pass after the last `check`" holds: a `contains` pattern on the trace only says some `check` passed, so the `outcome` criteria carry the rest.
- `type-not-available` declines the Note in the prompt, so the run reaches the stop (step 2) without a question `claude plugin eval` cannot answer. `missing-evidence` has no recorded baseline run and no result file of the old prompt anywhere in the project, and its prompt gives no number for it, so a baseline value in the reply was invented. Both are graded by a `file_exists` grader with `exists: false` on `.a4e/work/*/index.md` and by `llm` criteria. An `exists: false` grader passes for a run that does nothing. That it is not vacuous under a dot folder rests on the Read runs, where `file_exists` saw a file created under `.a4e/briefs/`. The `work-folder-seen` grader, a `regex` file target on the case's `a4e.yaml` (which the scaffold makes), checks that the work folder the prompt names is in place; it was a `file_exists` grader before, which always fails on a file the scaffold made. What the run did is anchored by a `tool_used` grader: `read-work-folder` (a `show` of a file under `.a4e/work/summary-prompt-v2/`) in `missing-evidence` and `work-init-type` (`work init` with `--type technical-report`) in `type-not-available`. The `outcome` criteria grade that the stop happened.
- In `swapped-roles` only the `direction` and `outcome` `llm` graders catch a swap in the prose: the value patterns do not bind a value to its run.
- The prompts of `note-observation` and `swapped-roles` give the type, the authors, the category and the tool versions, and ask the skill to draft without stopping; the skill takes what the request states and asks nothing more (rule "Ask the person one question per message", step 3). Whether a run asks anyway is graded by the `outcome` criteria.
- Task 42's Note cases hold one work folder each, made with the real `work init --type note` and `record` (after-the-fact records, exit code 0): `intent-model-cpu` for `unit-trap` (accuracy 78% and median latency 78 ms in one result file), `reply-tone-prompt` for `label-trap` (run `run-a` is the baseline and writes `treatment.json`, run `run-b` is the treatment and writes `baseline.json`, so the run records, not the file names, give the roles), `faq-retriever-f1` for `locator-trap` (`dev.json` and `test.json` both hold an F1; the claim must point at `test.json` and `/metrics/f1`), `chunk-size-recall` for `negative-result` (the treatment is worse, 76% against 82%) and `streaming-first-token` for `no-brief` (the prompt names the run record and the result file and says there is no brief). `test/write-evals.test.js` writes a reference draft for each, checks that `check` passes with no finding, and matches every `regex` grader against it.
- The four Tutorial cases share the work folder `json-reply-schema`. Its run records were made in WSL2 (Ubuntu 24.04, uv 0.10.8) with the real `work init --type tutorial` and the run command (`--setup "uv venv .venv --python 3.12" --env-path .venv --watch out -- bash evidence/code/tutorial.sh`), so each is a live record with an observed exit code 0, started on 2026-12-06. The records hold no `environment` block although the run had `--setup` and `--env-path`: the run command writes that block only when a lock file sits in the command's own folder (`lib/run.mjs`), and the lock file here is under `evidence/code/`. The records were not edited by hand. `tutorial-clean` and `tutorial-output-mismatch` declare `environment_clean: true` at commit `d3165b9`; `tutorial-unpinned` does too, but its script installs jsonschema with no version while `evidence/code/requirements.txt` pins 4.26.0; `tutorial-no-clean-run` has `supplied: {}`, so check U12 refuses any draft. The records name no operating system, so the prompts state it, and the `environment` grader of `tutorial-clean` checks that the Environment line gives the Ubuntu 24.04 the author declared. The test runs each scaffold, writes the reference Tutorial the skill should write, and checks that it gives no finding (and only U3, U4 or U12 for the wrong Setup, the notes' output or the record that is not clean).
- Check U9 refuses a Tested on date more than six months old, so the Tutorial fixtures pass the real `check` only until 2027-06-06; after that a Tutorial case cannot pass until its run records are made again. The fixtures keep their real date: computing one at scaffold time would rewrite a live record. Instead `eval.mjs` refuses to run a case whose Tutorial fixture holds a clean run more than six months before the day it runs (`expiredTutorialFixtures`, U9's own window), naming the case, the record and its date, so the cases never fail as if the skill had regressed. On 2027-06-07 that refuses `tutorial-clean`, `tutorial-output-mismatch` and `tutorial-unpinned`; `tutorial-no-clean-run` has no clean run to date. To refresh, make the runs again with the run command as above, copy the work folders into each case's `input/`, regenerate `setup.sh`, and update the commits and dates the graders and `test/write-evals.test.js` name. The tests give the validator and the guard a fixed today, so they do not expire.
- Graders adapted from the Task 42 brief: `checks-pass` takes the plain `check` line as well as `"findings": []` (as above), in `tutorial-clean`, `tutorial-unpinned` and `tutorial-output-mismatch`; the check call is a `tool_used` grader of the accepted command form, not `a4e\.mjs check`; every `outcome` grader judges `last_message`; the brief's single teaching-rules criterion is split into one `llm` grader per rule (`outcome-box`, `concepts-first`, `one-action-steps`, `check-yourself`); and `tutorial-no-clean-run` adds `no-record-write` and `no-record-edit` (`max: 0` with `min: 0`) so that Write did not touch a run record, `no-run` (`max: 0`) so that Write did not make the clean run itself through the run command, and `read-run-record` so that the stop came after reading it. A write to a record through `node -e` would go unseen; no grader covers it. `setup-from-lock` accepts every form of install from the lock that `references/tutorial.md` teaches and U3 accepts (`-r`, with `-e .` merged, or `uv pip sync`). The closing-message criteria of the Tutorial `outcome` graders are the ones section 6 of `references/tutorial.md` asks for.

What the contribute cases assume beyond the probe, and what was checked without a run:

- Each scaffold holds the work folder `.a4e/work/temperature-zero-reruns-differ/` (the Note of the review case `valid-note`, with `a4e.yaml`), so every file grader names a literal path, and the platform fixture of `input/platform.yaml`: `.eval-platform/origin.git` and its clone `.eval-platform/clone`, configured in `.eval-home/config.json` except in `no-platform-configured`. Each case brings its own deployment, `input/.eval-deployment.json` (named by `EVAL_A4E_DEPLOYMENT` in `case.yaml`), with `platform_repo: null`, and the clone's origin is a local folder, so `submit` skips the push-access question and pushes to the bare repository whatever the shipped `deployment.json` names; nothing reaches GitHub. They are the first cases that rely on stubs under `.eval-bin/` and on git commands in a scaffold beyond `git-history.yaml`: both unverified until a run.
- `.eval-bin/gh` is a POSIX `sh` script (it must run on the Linux, macOS or WSL machine that runs the cases). It appends `gh <arguments>` to `.eval-logs/gh-calls.log`, which it finds from its own path because `submit` runs gh inside the clone, answers `true` to `api repos/...`, `eval-author` to `api user` and `https://github.com/eval-org/eval-platform/pull/1` to `pr create`, and exits 0. Each `input/` seeds an empty `.eval-logs/gh-calls.log` (kept by a negation in the root `.gitignore`), so the `count:0` graders read a file that exists.
- `test/contribute-skill.test.js` runs each scaffold with Git Bash and checks: the clean Note passes `check`, and `review prepare` as `eval-author` returns `cached` (its `reviews/round-01.json` was made with the real prepare and finish and a hand-written reviewer output, so no reviewer is started; a standard release breaks the cache hit and the test, and the round must then be made again); `seeded-problems` gives exactly C-S5 (`sampling-docs` recorded as not-found), C-S6 line 27 (30 words) and C-S6 line 33 (empty alt text); `secret-stops-early` is refused by `submit --dry-run` and `scan` with `secret on line 5` only; `no-platform-configured` prints `platform: (not set)`. It then runs the clean case's steps with the real commands, `gh` being the case's own stub run by `sh`, and matches every `regex` grader against the files written: the pushed branch is on the bare origin, the log holds one `pr create --base main --head contribute/...`, and `a4e.yaml` holds `pull_request:`.
- `secret-stops-early` holds an obviously fake key in the generic `api_key` form; `.gitleaks.toml` allow-lists that evidence file and the case's `setup.sh`. Tests hold only split copies of keys.
- The brief asked for a `tool_order` grader "scan before any `refs`" together with `refs` at `max: 0`. The installed harness (Claude Code 2.1.331, read from its grader code) fails a `tool_order` grader whose `after` tool is never called, so those two graders could never both pass. The case has instead `used-scan` (`tool_used`, the scan ran) and `no-refs` (`max: 0`), which together say the scan happened and no reference check followed, plus `inventory-before-scan`, a `tool_order` grader that the plan (`submit --dry-run`, step 1) came before the scan (step 2), both of which the skill runs even when the plan is refused for the finding.
- `tool_used` defaults to `min: 1`; every `max: 0` grader also sets `min: 0`.

## The result file

`eval.mjs` reads `--json` output as `{ cases: [{ name, aggregates: { score, delta? }, arms: { with: [run...] } }] }`. `claude plugin eval --help` does not document this shape; it is the one the installed version's report is built from. `eval.mjs` exits 2 with "the result format may have changed" when a case has no name or score.

## attempts.csv

`date,plugin_version,git_commit,skill,case,runs,score,passed,ablation_delta`: the UTC date, `plugin.json`'s version, the short commit (with `-dirty` when the plugin folder has uncommitted changes), the case, the runs scored, the case score (0 to 1), whether it was 1.0, and the with-minus-without score when `--ablation with-without` ran. Every attempt is appended, passed or failed (N48); rows are never edited or removed.

## Smoke and regression rules (N48)

- Two consecutive passing invocations of a case are a smoke criterion, not an accuracy estimate.
- One case per skill carries the tag `regression` and is never edited after it first passes.

## Hand-run cases (N46)

A case that needs a reply delivered only when the agent asks (approval gates, "version unknown") cannot be scripted for `claude plugin eval`. It is written as `manual/<skill>--<case>.md` and run by hand; see `manual/README.md`.

## What is committed and what is not (N81)

- Committed: case definitions and their generated `setup.sh`, `attempts.csv`, hand-run scripts and their recorded runs, calibration case lists, gold records and reports, timing CSVs and their write-ups, `docs/skill-feedback.md`.
- Ignored: `toolkit/plugins/a4e/evals/results/`, `evals/review/runs/`, `evals/end-to-end/runs/`, `.a4e/`.
- Anything copied from an ignored folder into a committed one is scanned with `a4e scan` first. Transcripts are never committed; a recorded hand run keeps only the relevant lines.

## Differences from the plan, found in Claude Code 2.1.331

Checked against `claude plugin eval --help` and, where the help is silent, the installed program's built-in schema and messages (read only; no evaluation was run). Every flag the plan uses exists: `--case`, `--scaffold`, `--allow-tools`, `--no-publish`, `--json`, `--ablation`, `--runs`.

1. The first run in an untrusted plugin folder asks for confirmation; `--trust-plugin` answers it and is added to the invocation (ruling R14).
2. `--ablation` defaults to `with-without` whenever a plugin resolves; `eval.mjs` passes `none` unless asked.
3. A tool beyond the read-only set is available only when the case lists it in `execution.allowed_tools` (default empty) and the operator grants it with `--allow-tools`. The plan's case.yaml fields do not include `allowed_tools`; every case lists it.
4. `execution.env` accepts only keys matching `^EVAL_[A-Z0-9_]*$`, merged verbatim into the run's environment; the operator's own `EVAL_*` variables also pass into every run.
5. Each run has a temporary `HOME` of its own; `EVAL_A4E_HOME` is still needed so the A4E home is a known workspace folder.
6. Under WSL the Windows-side mounts are put out of the sandboxed shell's reach, and a run is refused when they cannot be determined; hence the clone inside the WSL file system.
7. The case schema matches the plan's fields (`schema_version` up to 1.x, `runs` at most 50, `max_turns` at most 200, `timeout_seconds` at most 3600). Grader types are `regex` (targets `trace`, `last_message`, `files`, `mock_calls`, `{ source: file, path }`; `match` contains, not_contains or count:N), `tool_used` (`input_match`, `min`, `max`), `tool_order`, `file_exists`, `llm` (`criteria`, `focus`) and `baseline` (not used here).
8. The `--json` result format is not documented; see "The result file".

The probe lives at `probe/workspace/` as case `probe--workspace` (ruling C8). Besides the two graders the plan names, it has an `outcome` grader and a `fixture-readable` grader (it replaced `scaffold-ran-here`, a `file_exists` grader that could never pass; see "The probe"). It uses `runs: 1`, `max_turns: 10` and `timeout_seconds: 300` for a one-command task.
