# Recording past work

Practical detail for the Implement skill in record mode: which facts can be observed and which only remembered, how to get a code version with the `code-version` command, how to check a result for hard-coded values, what the `record` command accepts and refuses, and what a record with `unknown` in it can still support. `SKILL.md` states the principles; this file says how to follow them.

## Observed facts and recollections

An observed fact is something you can point at: a line a file holds (read through `show`), a line `history` prints, or a command written in a shell history file the person named or in a log the run wrote. A README or notes say how a script is meant to be run, not what was run. You may offer a README's command to the person to confirm; once they confirm it, it is their recollection. A recollection is something the person tells you. A run record holds both: `record` takes the hash of each output itself (the `observed` part), and everything else goes under `supplied`, because after the fact it comes from the person or from what the files say about the run.

| Field | Observed when | Otherwise |
|---|---|---|
| `command` | the shell history file the person named, or a log the run wrote, shows the command that wrote the result, and nothing contradicts it | ask (you may offer a README's command for them to confirm); if they do not know, `unknown` |
| `exit_code` | rarely: a log the run wrote that states its exit code | ask; if they do not know, `unknown` |
| `role` | the person says it (baseline, treatment or other) | ask; it has no `unknown` |
| `code` | never observed: when `code-version` prints a commit, it is inferred from the history and reported as inferred; `dirty` always comes from the person | ask; if they do not know, `unknown` |
| `runtime` (the program that ran the command, with its version: `python 3.12.4`, `gh 2.96.0`; not how long the run took), `started`, `ended` | a file the run wrote states them, or the person does | `unknown`; do not ask unless the person offers them |
| `seeds`, `settings`, `models`, `data`, `hardware` | a file the run used or wrote states them, or the person says them | leave the field out |
| `synthetic` | the person declares that the data is synthetic and names its generator | leave it out |
| `environment_clean` | the person declares it | leave it out |
| `tools` (each other tool the run used, with its version: `- { name: claude-code, version: 2.1.331 }`) | the person names the version, or a file the run wrote states it | leave it out; never look a version up |

A commit's date is when the commit was made, not when the run started or ended: never use it for `started` or `ended`. A file's modification time is not evidence either: copying or checking out a project changes it.

When the person's statement and a file disagree (they say exit code 0 and the run's log shows a traceback), do not record. Tell them what the file shows, with its locator, and ask.

## A fetch or a download

Some evidence is not a script's result but a file the person fetched or copied (with `gh api`, `curl` or a browser), kept so an observation can point at it. Record it as a run like any other:

- `role` is still the person's to give, as the table says. A fetch is usually `other`: offer that in your one question, unless they already said.
- `command` is the fetch command as the person or a log gives it, and `exit_code` as they give it.
- `code` is `unknown`: the run used none of the person's code, so there is no code file to give `code-version`. Say so in your summary, so that `unknown` is not read as a lost fact. A commit or tag named in the command (the version of the fetched file) stays in the command, as the person recorded it.
- `runtime` is the tool that fetched it and its version (`gh 2.96.0`), when the person or a file states it. Any other tool's version the person gives goes under `tools` (`- { name: claude-code, version: 2.1.331 }`). For a model the Note names, tell the person its version goes to `a4e:write` for the Note's `tools`, as their own statement.
- `started` and `ended` come from a file the person kept or from the person; otherwise `unknown`.
- The fetched file is the output (`--output`). An excerpt of it is recorded in the same command with `--derived-from <excerpt>=<fetched file> --method <text>` (see `SKILL.md`, step 7).

## The code version

`code` is either `unknown` or a mapping of three fields:

```yaml
code:
  repository: faq-project   # the last part of the top level `history` prints, never an address
  commit: "1087433"         # the commit as `code-version` printed it, quotes included
  dirty: false
```

Never decide the code version yourself from the history. Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" code-version --result <result file> --code <file> [--code <file>]...
```

Give the result file, and one `--code` for every file of code the run used: the script, and each configuration or prompt file it reads, including one deleted since. The command reads the whole history of those files and compares committed content only to find moves and copies; it prints no content. It prints one answer:

- `inferred from the history (not observed): "<commit>"`: record that commit as the code version, as printed, quotes included: a short hash can be all digits, and without quotes YAML reads it as a number, which `record` refuses. It is followed by a `checked:` line, which also names what was not checked: a file moved in with edits from a file deleted earlier, a copy edited so much that git no longer sees the resemblance, and code brought in from outside the repository. In your summary, always say that the code version was inferred from the history, not observed. Also tell the person what was checked and what was not, as that line says; this needs no question.
- `not established: <reason>`: the history cannot show which version produced the result. Ask the person one question: which version of the code produced it, and tell them the reason. If they do not know, write `code: unknown`.

After either answer it may print `older than the current code: <file> changed after the result's commit; ...`. The result was not produced by the current code: never record it against the current version, and never tell the person it was. If they asked about the current version, tell them what the command found, and ask whether to record the result as a run of the earlier version.

`dirty` is a different fact: whether the code had changes that were not committed when the run was made. The history cannot show that, so `dirty` comes from the person. Use what they said (for example "nothing had changed since my last commit" is `dirty: false`); if they did not say, ask. If they do not know, the code version as a whole is `code: unknown`, because `code` needs all three fields.

When a run wrote several output files, run `code-version` once for each output, with the same `--code` files. If any output is not established, or the outputs give different commits, the code version of the run is not established: ask the person one question. If the person cannot name any code file the run used, the code version is not established: ask them one question; if they do not know, write `code: unknown`.

Exit 2 means a name given to the command does not work: a folder, a file outside the result's repository, or a file in no commit and not on disk. If you typed a name wrong, correct it and run the command again. If a file the run used no longer exists and was never committed, or you cannot name or find it (it lies in another repository, say), treat the code version as not established and ask the person. Never leave out a file the run used to get an answer. A name printed as `<name withheld: ...>` is one the safety scan flagged; do not try to recover it.

Two files, two results or two versions are related only when evidence links them: a commit, a commit message that says so ("rerun with the fixed seed"), a configuration both name, or the person's statement. A later commit or a name like `final` or `v2` is not evidence. For a code version, only `code-version` decides.

## Checking for hard-coded results

Before recording a result, read the lines of the script or notebook that produce each value in it, and follow the value back to the data. A result is not evidence when:

- the value is a literal in the code (`accuracy = 0.92`, `print("F1: 0.87")`, a dictionary of fixed scores) instead of being computed from predictions and labels or from measurements;
- the computation is there but its result is not used for the value written (predictions are made and then ignored);
- the value comes from a random number, a placeholder, a sample or test switch left on, or a "mock" or "dummy" path;
- the result file holds numbers that the script could not have written (keys it never writes, more items than its data has).

When you find one, do not record that result. Tell the person what you found, with the file and line number, and that the value is not valid evidence until the script computes it and they run it again. A value you cannot trace (the script is missing or `show` refused it) is not hard-coded as far as you know: say that you could not check it.

## The run input file

Write the run input with Write to `<project-folder>/.a4e/run-inputs/<id>/<run-id>.yaml`, where the project folder is the one that holds `.a4e/work/` (see `SKILL.md`, step 6). It lies outside the work folder, so it never becomes part of the contribution. It holds `role` and the `supplied` fields, exactly as established:

```yaml
role: baseline
command: python evaluate.py --questions data/questions.jsonl --out results/scores.json
exit_code: 0
code:
  repository: faq-project
  commit: "1087433"
  dirty: false
runtime: unknown
started: unknown
ended: unknown
```

- `command`, `exit_code` and `role` are required. A field you have no value for is left out, never written empty.
- The literal `unknown` is accepted only for `command`, `exit_code`, `code`, `runtime`, `started` and `ended`. For any other field, leave it out.
- `exit_code` is a number (`0`), not text. `started` and `ended` are date-times such as `2026-01-01T09:14:00Z`.
- Write each value as it was established. Do not tidy a command, round a number or fill in a seed.

## What the `record` command does

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" record --work-dir <dir> --id <run-id> --from <input.yaml> --output <path>
```

- `--work-dir` is required: the command never guesses which work folder to write to. Paths are relative to the folder the command runs in.
- Give one `--output <path>` per result file. Each is copied to `evidence/results/<run-id>/` under its file name; two outputs with the same name need different names, given as `--output <path>=<name>`. A name is a plain file name.
- Before anything is copied, the run input and every output are scanned. A finding is a refusal (exit 1) naming the file, the kind and the line, never the value; nothing is copied. Tell the person, suggest they remove the value (and revoke it, if it is a real secret), then record again.
- The path of the person's home folder in a field of the run input or in `--method` (`run input field command: the path of your home folder`) is refused the same way, since the record would name them. Never rewrite the field yourself, even a command found in a shell history file: tell the person which field it is, and record it again only as they give it (a path relative to the project, say), as their recollection.
- An output over 5 MB, or a data file (`.csv`, `.tsv`, `.jsonl`) over 200 KB whose run input does not declare `synthetic`, is refused (exit 1) and nothing is copied. Ask the person for a summary file that holds the numbers they report, then record the summary in place of the original with `--derived-from <summary>=<original> --method <text>`, where the method is the command or procedure that made the summary. The record keeps the original's hash, size and path, but not the file.
- An output named as an image (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`) must hold that kind of image; otherwise the command exits 2.
- A run id already used in the work folder is refused (exit 1); run ids are never reused, so choose the next number.
- A field not given is left out of the record. The command writes `recorded: after-the-fact`, `role` at the top, the outputs' hashes and the time of recording under `observed`, and the rest under `supplied`.
- Exit 0: recorded. Exit 1: a refusal, nothing written. Exit 2: a mistake in the command, the input file or an output name; nothing written. The message says which.

## What a record can still support

This follows release 2026.12.18 of the A4E standard, in which the Note, the Tutorial and the Technical report are the available contribution types. Tell the person what applies to their record.

- `exit_code: unknown`: the record cannot back a result value. The script checks refuse a registered result whose run's exit code is not 0 (check C-S3). Its outputs still count as evidence that exists (check N3.s), and the script checks allow such an output to be the artifact of an observation, which names no run.
- `exit_code: 0` with `code`, `command`, `runtime`, `started` or `ended` as `unknown`: the script checks allow the record to back a result value, because they check only the exit code, that the run lists the file and that the file's hash matches. No check of the Note names a run record's fields. This is a reading of the checks, not a rule of the standard: a reviewer may weigh an unknown field when answering whether every statement is supported by the evidence provided (N4) and whether a claim is stronger than its evidence (C-R4); N5 asks that the method be enough to repeat a comparison; and N3.r applies when the record's output is the artifact of an observation, which must be enough to reproduce the observation. The standard has no rule that settles how a reviewer weighs an unknown code version or command; say so plainly, and do not promise a pass.
- For a Tutorial, a record made here cannot be the one clean run that check U12 asks for: U12 needs an exit code observed while the run happened, and this command records the exit code the person states. With `exit_code: 0`, an output of the record can still be the file an output block shows (check U4).
- For a Technical report, check T4.s asks for one run with `role: baseline` and one with `role: treatment`, each with exit code 0 and each named by a registered result. A record made here with `exit_code: 0` and the right `role` can be either run; one with `exit_code: unknown` cannot.
- Papers are not available in this version, and the standard has no checks for them yet, so nothing can be said about what a record supports there.

## Honest records

- A negative or disappointing result is recorded like any other. Do not leave a run out because its numbers are poor, and do not prefer one run over another without evidence.
- Record what was run, not what was meant to be run: the command and code that produced the file, even if the person has since fixed the script.
- When a fact is lost, `unknown` is the complete and correct answer.
