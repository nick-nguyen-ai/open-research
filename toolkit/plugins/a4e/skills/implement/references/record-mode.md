# Recording past work

Practical detail for the Implement skill in record mode: which facts can be observed and which only remembered, how to read the history for a code version, how to check a result for hard-coded values, what the `record` command accepts and refuses, and what a record with `unknown` in it can still support. The rules themselves are in `SKILL.md`.

## Observed facts and recollections

An observed fact is something you can point at: a line a file holds (read through `show`), a line `history` prints, or a command written in a shell history file the person named or in a log the run wrote. A README or notes say how a script is meant to be run, not what was run. You may offer a README's command to the person to confirm; once they confirm it, it is their recollection. A recollection is something the person tells you. A run record holds both: `record` takes the hash of each output itself (the `observed` part), and everything else goes under `supplied`, because after the fact it comes from the person or from what the files say about the run.

| Field | Observed when | Otherwise |
|---|---|---|
| `command` | the shell history file the person named, or a log the run wrote, shows the command that wrote the result, and nothing contradicts it | ask (you may offer a README's command for them to confirm); if they do not know, `unknown` |
| `exit_code` | rarely: a log the run wrote that states its exit code | ask; if they do not know, `unknown` |
| `role` | the person says it (baseline, treatment or other) | ask; it has no `unknown` |
| `code` | never observed: in the two cases below it is inferred from the history, and reported as inferred; `dirty` always comes from the person | ask; if they do not know, `unknown` |
| `runtime`, `started`, `ended` | a file the run wrote states them | `unknown`; do not ask unless the person offers them |
| `seeds`, `settings`, `models`, `data`, `hardware` | a file the run used or wrote states them, or the person says them | leave the field out |
| `synthetic` | the person declares that the data is synthetic and names its generator | leave it out |
| `environment_clean` | the person declares it | leave it out |

A commit's date is when the commit was made, not when the run started or ended: never use it for `started` or `ended`. A file's modification time is not evidence either: copying or checking out a project changes it.

When the person's statement and a file disagree (they say exit code 0 and the run's log shows a traceback), do not record. Tell them what the file shows, with its locator, and ask.

## The code version from the history

`code` is either `unknown` or a mapping of three fields:

```yaml
code:
  repository: faq-project   # the last part of the top level `history` prints, never an address
  commit: "1087433"         # the short hash as `history` prints it, always in quotes
  dirty: false
```

Write the commit in quotes: a short hash can be all digits, and without quotes YAML reads it as a number, which `record` refuses.

A code version taken from the history is a third kind of fact, neither observed nor recalled: it is inferred. This section is the whole rule; `SKILL.md` only points here. Apply it in order.

1. Find the result's commit: the commit that last added or changed the result file, in the `history` list. If the result is not committed, or has uncommitted changes (listed under `not committed`, for example as ` M`), there is no result's commit for the file as it now is: ask the person which version produced it.
2. **Infer the version, with no question, in two cases only.**
   - Each file the run used (the script, and each configuration or prompt file it reads) has exactly one committed version up to and including the result's commit. Apply this test for each file the run used, not to the set as a whole. A commit that adds the code for the first time together with the result counts (a rename or a move does not: see the cases below). The code version is then the result's commit.
   - The result's commit subject names the version: a commit hash, or words such as "results of the code in this commit". A commit subject links a result to a version only when it names the version. The code version is then the commit the subject names, or the result's commit when the subject names that commit.

   A subject that only names the script links the result to the script, not to a version, and settles nothing. For example, "Results of the first evaluation run (python evaluate.py)" names only the script, so it decides nothing: the first case decides that history, because `evaluate.py` has one committed version up to the result's commit.
3. **Otherwise ask the person, one question**: which version of the code produced the result. If they do not know, write `code: unknown`.
4. **In your summary**, say that a code version taken in step 2 was inferred from the history, not observed: the history shows when files were committed, not which code ran.

After the steps, the cases below say what to do in each situation:

- The code was modified in the result's commit: the result may come from the code before or after that change. Ask, unless the subject names the version (step 2); a subject that names the script does not.
- One file the run used has two or more committed versions up to and including the result's commit, even if the others have one: commit order does not show which one ran. Ask, unless the subject names the version (step 2). A result changed after it was added is anchored on its last change: in the order code v1, result added, code v2, result changed, the code has two versions up to the result's commit, so ask.
- A rename or a move is not a first add. `history` on one folder shows a file moved in from another folder as `A`, so before you count the first `A` of a code file as a first add, find that commit in `history` of the repository's top level: an `R` for the file, or a `D` of a file with the same name in that commit, means it was moved. Then run `history` on the old folder (the `R` or `D` line names it; otherwise ask the person to name it) and apply this rule to the versions in both folders together: the move adds no version of the code and is not the result's commit when it moved the result too. If the old folder cannot be named, ask.
- The code changed after the result's commit (in a later commit, or with uncommitted changes) while the result is committed and has no uncommitted changes: the result is older than the current code and was not produced by it. Never record it against the current version. Step 2 may still give its earlier version; when the person asked about the current version, tell them what you found and ask whether to record the result as a run of the earlier version.
- The result is not committed, or has uncommitted changes: step 1 applies, so ask. It may come from the current code, committed or not, so never call it older than the current version.
- The result or a code file is listed under `state not known` (stored through a filter such as Git LFS, routine after a clone): the history cannot show whether it changed. Ask the person which version produced it, and write `code: unknown` only if they do not know.
- `history` printed `not committed: not listed`: it could not show what is uncommitted. Ask first whether the code had changes that were not committed when the run was made (`dirty`); then whether the result file has changed since its commit. If the person confirms the result file is unchanged since its commit, apply this rule as for a listed history. If they do not know, ask which version produced the result; if they do not know that either, write `code: unknown`.
- `dirty` is a different fact: whether the code had changes that were not committed when the run was made. The history cannot show that, so `dirty` comes from the person. Use what they said (for example "nothing had changed since my last commit" is `dirty: false`); if they did not say, ask. If they do not know, the code version as a whole is `code: unknown`, because `code` needs all three fields.
- The code lies outside the folder you ran `history` on: run `history` on its folder too, and apply the same rule to it.
- There is no history (no repository, no commits, or git could not read it): ask; if the person does not know, write `code: unknown`.

Two files, two results or two versions are related only when evidence links them: a commit, a commit subject that says so ("rerun with the fixed seed"), a configuration both name, or the person's statement. A later commit or a name like `final` or `v2` is not evidence. For a code version, the rule above decides.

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
- An output over 5 MB, or a data file (`.csv`, `.tsv`, `.jsonl`) over 200 KB whose run input does not declare `synthetic`, is refused (exit 1) and nothing is copied. Ask the person for a summary file that holds the numbers they report, then record the summary in place of the original with `--derived-from <summary>=<original> --method <text>`, where the method is the command or procedure that made the summary. The record keeps the original's hash, size and path, but not the file.
- An output named as an image (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`) must hold that kind of image; otherwise the command exits 2.
- A run id already used in the work folder is refused (exit 1); run ids are never reused, so choose the next number.
- A field not given is left out of the record. The command writes `recorded: after-the-fact`, `role` at the top, the outputs' hashes and the time of recording under `observed`, and the rest under `supplied`.
- Exit 0: recorded. Exit 1: a refusal, nothing written. Exit 2: a mistake in the command, the input file or an output name; nothing written. The message says which.

## What a record can still support

This follows release 2026.12.5 of the A4E standard, in which the Note is the only available contribution type. Tell the person what applies to their record.

- `exit_code: unknown`: the record cannot back a result value. The script checks refuse a registered result whose run's exit code is not 0 (check C-S3). Its outputs still count as evidence that exists (check N3.s), and the script checks allow such an output to be the artifact of an observation, which names no run.
- `exit_code: 0` with `code`, `command`, `runtime`, `started` or `ended` as `unknown`: the script checks allow the record to back a result value, because they check only the exit code, that the run lists the file and that the file's hash matches. No check of the Note names a run record's fields. This is a reading of the checks, not a rule of the standard: a reviewer may weigh an unknown field when answering whether every statement is supported by the evidence provided (N4) and whether a claim is stronger than its evidence (C-R4); N5 asks that the method be enough to repeat a comparison; and N3.r applies when the record's output is the artifact of an observation, which must be enough to reproduce the observation. The standard has no rule that settles how a reviewer weighs an unknown code version or command; say so plainly, and do not promise a pass.
- Tutorials, Technical reports and Papers are not available in this version, and the standard has no checks for them yet, so nothing can be said about what a record supports there.

## Honest records

- A negative or disappointing result is recorded like any other. Do not leave a run out because its numbers are poor, and do not prefer one run over another without evidence.
- Record what was run, not what was meant to be run: the command and code that produced the file, even if the person has since fixed the script.
- When a fact is lost, `unknown` is the complete and correct answer.
