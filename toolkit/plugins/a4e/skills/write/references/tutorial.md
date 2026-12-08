# Writing a Tutorial

How to write a Tutorial: a short guide that takes a reader to one working outcome, step by step, with every step's expected output copied from one clean recorded run. `SKILL.md` gives the steps of this skill, and every rule there holds here too: read the person's files only through `show`, change only the draft files, invent nothing, check each source with `refs --key`, run `check`, then the Evaluator rounds. `references/drafting.md` and `references/style.md` apply as well; this file says what is different for a Tutorial.

The script checks named here are the Tutorial's own (U3 the pinned setup, U4 the code and output blocks, U9 the Tested on record, U11.s image alt text, U12 the clean run) and C-S4 (numbers in prose). The Evaluator answers the reviewer checks, among them U1 (the opening states and shows the end result), U2 (prerequisites before step 1), U5 (one action per step), U6 (expected output as text), U7 (one path), U8 (a verification with a pass condition) and U10 (three sentences or fewer per step, advisory).

## 1. What must be there before you draft

Check these in the inventory (SKILL.md step 1), through `show`, before writing anything:

- **The code.** `evidence/code/` in the work folder holds the script that runs the tutorial top to bottom, and any file it installs from or reads (a lock file, a schema, sample input). List the folder with Glob and read each file through `show`.
- **One clean run.** A run record under `evidence/runs/` with `recorded: live`, `observed.exit_code: 0` and `supplied.environment_clean: true`. Only the `run` command (the run wrapper) writes such a record: it observed the exit code while the command ran, and the person declared in the run input that the environment was fresh. A record made after the fact (`recorded: after-the-fact`) does not count, because its exit code is the person's word, and neither does a live record whose `supplied` has no `environment_clean: true`.
- **Every output to show.** Each output the Tutorial will show is listed in that one clean run's `observed.outputs`, under `results/<run-id>/`.

If any of the three is missing, stop before you write `index.md`. Say exactly what is missing (for example: "run other-01 does not declare a fresh environment: its record has no `environment_clean: true`"), and point to `a4e:implement` to run the whole tutorial once, top to bottom, in a fresh environment, through the `run` command with `environment_clean: true` in its run input. Never write `environment_clean` yourself, never edit a run record, never copy code into `evidence/code/` yourself (evidence enters the work folder only through `a4e:implement`), and never draft from a run that is not clean. A Tutorial whose steps were not run cleanly would teach the reader something nobody saw work.

## 2. Teaching rules

A Tutorial teaches. These rules make it easy to follow:

- **One outcome.** The Tutorial takes the reader to one result. When the evidence shows two outcomes, propose the one the clean run shows best, and offer the other as a Next step or a second Tutorial; never merge two outcomes into one path.
- **Why it matters and what to know first.** The Outcome box names, in one line each, why the outcome matters in the reader's own work and what the reader should already know. What they should already know is not taught again in the steps.
- **Only the concepts the steps need, before the steps.** At the start of the Steps section, before step 1, explain each idea the steps rely on that the reader may not know, in one or two sentences, and nothing more: no history, no ideas the steps do not use. Each concept carries a citation `[@key]` to a source the person gave you or the evidence names, added to `evidence/references.yaml` and checked at once with `refs --key` (SKILL.md step 4). The template has no References section, so also link the source in the same sentence, for the reader to open. When no source is given for a concept the steps need, ask the person for one (one question); never explain a concept from memory without a source.
- **Default sources for A4E's own concepts.** A Tutorial about the plugin or the platform (a work folder, a run record, a fingerprint, a scorecard, the plugin itself) cites the platform's own documents: `GLOSSARY.md`, `docs/governance.md` and `toolkit/README.md`. When the clean run's `observed.code.repository` is the platform repository (`platform_host` and `platform_repo` in `${CLAUDE_PLUGIN_ROOT}/deployment.json`), cite them at the commit the run recorded, `https://<platform_host>/<platform_repo>/blob/<commit>/<path>`, without asking: read each through `show` from the project, and first run `history` on it: when it lists the file as not committed or a commit after the run's touches it, the text you read may differ from the text at that commit, so ask the person instead. Quote its own words as the `excerpt`, check each with `refs --key`, and name them in the closing message. Otherwise the commit must come from the person: ask, as `references/drafting.md` says for the governance document. Every other concept needs a source the person gives.
- **Check yourself.** The Verify section ends with two or three short questions headed "Check yourself:", in plain Markdown: a numbered list of questions, each with two to four lettered options of about the same length. Put the right option in a different position from one question to the next, so the answers form no pattern. Give the answers after all the questions, each with a reason in a few words. Ask only about what the Tutorial taught: a concept from before step 1, or what an output shows.

## 3. The draft, section by section

Make the outline from the template, `${CLAUDE_PLUGIN_ROOT}/standard/templates/tutorial.md`, as SKILL.md step 3 says, keeping its frontmatter keys and section headings exactly. The title names a verb and the outcome ("Check a model's JSON reply against a JSON Schema"), not a claim. `tools` lists each tool with the version the clean run used: a version an output file or the record's `runtime` shows is observed; a version only the person states is theirs (`references/drafting.md`, "Tool versions"). An author's `team` is optional: when the person names none, leave the key out rather than ask twice or guess.

### Outcome

- Fill the box from the template: **You will have** (the end result, one sentence), **Why it matters**, **You should already know**, **Time** and **For**.
- The time goes on the `**Time:** <n> minutes.` line and nowhere else: it is the one place in the Tutorial where a time estimate needs no registered value (check C-S4 exempts a `Time:` line of the Outcome section, and no other line). It is the person's estimate; ask for it if they have not given it, and never compute it from the run's start and end times. If they cannot give one, write `**Time:** not estimated by the author.`, and put it on the list of what is missing in the closing message.
- Right after the box, show the end result: an output block copied from the clean run's file, or a figure when text cannot show it.

### Prerequisites

Everything the reader needs before step 1 (U2): each tool with its pinned version, any access or account and how to get it, and any cost ("No cost." when there is none). Nothing listed here is installed later in the steps, and nothing the steps need is missing here.

### Setup

One fenced block that prepares a fresh environment, with the clean run's own setup commands in the order its script ran them. Every install pins a version (U3):

- For pip, `uv pip` and conda, the install command itself takes the lock file under `evidence/code/`: `pip install -r evidence/code/requirements.txt`, `uv pip sync <file>`, `conda install --file <file>` or `conda env create -f <file>`. A lock file named only in the prose, or by another command, does not count. To install the project as well, merge both into one command, `pip install -r evidence/code/requirements.txt -e .`; a separate `pip install -e .` on its own line fails U3.
- A requirements file counts as a lock file only when every requirement in it pins an exact version (`name==1.2.3`).
- npm, pnpm and yarn read their own lock file: install with `npm ci` (or the installer's own form) and name the lock file's path, such as `evidence/code/package-lock.json`, in the Setup section.
- A package named on the command line pins its version itself: `pip install name==1.2.3`, `npm install name@1.2.3`.

When the clean run's script installed a package without a version and a lock file under `evidence/code/` pins it, write the Setup to install from the lock file, never the unpinned command. Tell the person, in the closing message as well (section 6), that the clean run itself installed without the lock file, and that running the tutorial again through `a4e:implement`, with the Setup as written, makes the Tested on record cover exactly what the reader runs. Never invent a pin: a version that neither a lock file nor an output holds is not written. With no lock file and no pinned version, the Setup cannot pass U3: it goes on the list of what is missing. A tutorial that installs nothing with the installers U3 reads (pip, `uv pip`, conda, npm, pnpm, yarn), only tools the reader already has or a plugin from their own clone, has no lock file and nothing for U3 to fail: give each tool's version in Prerequisites instead (U2).

The reader also needs the tutorial's files: the clean run started from a fresh folder that `a4e:implement` filled with copies of `evidence/code/`, so the copy itself is a command no run observed. Give it as the first Setup lines, from where the files are published, `content/contributions/<id>/evidence/code/` in a clone of the platform repository, in the layout the script expects. Say in the prose that these lines are the author's, not part of the clean run.

Whether the clean run ran the published files depends on its record. The `run` command lists each untracked file of the fresh folder under `observed.code.untracked` with its hash, and keeps its own copy of each under `evidence/code/untracked/<run-id>/`. So when that list names the fresh folder's copies of `evidence/code/`, the record shows what the fresh folder held. It shows the published files only when each of them is still what the run copied: read each published `evidence/code/` file and the run's copy of it (`evidence/code/untracked/<run-id>/<the listed path>`) through `show`, and compare them. When they are the same, say it as recorded ("the run record lists these files with their hashes"). When a published file differs (a fix copied in after the run), the published file is not the one that ran: the Tutorial needs a clean run made after the change. A record without that list (one made before the `run` command recorded the code state) holds no hashes of its input files: never state it there as a recorded fact, here or anywhere in the Tutorial, since that the fresh folder held copies of `evidence/code/` is the author's statement. Attribute it ("as the author states") wherever you say it.

### Steps

- The concepts come first, as section 2 says, then the numbered steps: `### 1. <imperative verb> ...`, one action per step (U5), all on one path with no alternatives in the main flow (U7).
- Each step gives one sentence on what it does, the code in a fenced block tagged with its language (`bash`, `python`), the expected output, and one sentence on what to notice. Keep the explanation to three sentences or fewer per step and link out for background (U10).
- The expected output is a block tagged `output file=<path>`, where the path is the output's path in the clean run record, relative to `evidence/` (`results/other-01/a4e-clean-runs/<id>/other-01/out/step-2.txt` for a clean run that `a4e:implement` made). Copy its text exactly from the file, read through `show` without `--numbered` (which adds line numbers): every line, in order, unchanged. Never type, trim, shorten or tidy an output, and never take it from the person's notes, a README or your memory. If their notes show a different output for a step, use the file, and tell them which step differs and how (in the closing message as well, section 6), since their notes describe a run that is not the recorded one.
- A fenced block in the Steps or Verify section is either code in a named language or an output block (U4). A block tagged `text`, `console` or `output` without a file fails.
- The record lists its outputs in name order (`step-10.txt` before `step-2.txt`): match each to its step by its name.
- A step whose command writes its output to a file (`> out/step-3.txt`) prints nothing on the reader's screen. Keep the command exactly as the clean run ran it, and say in the step's sentence where the output goes, so the reader opens that file to compare it with the output block. The same holds for a step whose script writes a file of its own, such as a result file in a folder it made.
- An output that names a full path (a folder the step made) is copied as it is, and the step says the reader's path differs. Say only what the run shows: the clean run's operating system, as the person declared it, and that the reader's may write the path differently; never tell every reader how their path ends.
- An output that differs on every run (a time, an identifier made at random, a fingerprint over a record that holds the time it was written) is still copied exactly. Say that the reader's value will differ and what the reader can check instead, such as its form (`v1:` and 64 hexadecimal characters). Give the cause only as the person or a source states it, attributed; a cause nobody tested is a hypothesis (C-R4).
- A step that produces output the clean run did not write to a file has nothing to show: say so to the person, and point to `a4e:implement` to run the tutorial again with that output written to a watched file. Never show an output no run wrote.
- **When an Evaluator's fix needs a command no run executed** (an extra check after a step, with an expected output), never write that command with an output, even though step 6 of `SKILL.md` says to follow the Evaluator's fix: an output no run wrote would teach the reader something nobody saw work. Leave that item missing, tell the person why, and point to `a4e:implement` to add the command as its own step to the script and run the tutorial again.
- Code and terminal output are text, never only an image (U11); an image's alt text says what the image shows, never "code", "terminal" or "console".

### Verify

One check that tells the reader they have the outcome (U8): the command, its output block from the clean run, and one sentence that gives the pass condition, what in that output means it worked. The reader compares their output with the block, so the check's output must be the same on every run. If the script's verification prints something that changes on every run (a fingerprint over a run record), tell the person: a check with a stable output needs a new clean run through `a4e:implement`, and the changing output belongs in a step. Then the "Check yourself" questions (section 2).

### Troubleshooting

Only problems the evidence shows, each with its symptom and its fix: an error in a run's output, a failed earlier run the person recorded. When the clean run met none, write "None found in testing." Never invent a problem or a fix.

### Tested on

Copy the three lines from the clean run record:

- `Work:` the run's id and its commit, from `observed.code`: `run other-01 of commit <commit>`. In a live record the `run` command read the commit itself, so name it as it is. A clean run made as `a4e:implement` makes it (its paths in the record start with `a4e-clean-runs/`, its outputs with `results/<run-id>/a4e-clean-runs/`) ran in a fresh folder that holds copies of the files under `evidence/code/`, and that folder is not committed, so its `dirty` is `true`, as expected. Say so plainly on the same line: `run other-01 of commit <commit>, from a fresh uncommitted folder holding copies of the files published under evidence/code/`, and end the line with the sentence `The run record lists these input files with their hashes.` when the record shows they are copies (section 3, Setup), else with `The run record does not capture these input files; that they are copies is the author's statement.` For any other live record whose `dirty` is `true`, say on this line that the code had changes that were not committed. This line is the one exception to the code-version rules of `SKILL.md` and `references/drafting.md` (a commit is never observed; a run with `dirty: true` gets no commit): those rules are about attributing a result to code, while this line reports what the `run` command read, and a Tutorial's code is the copy under `evidence/code/`, not the commit.
- `Environment:` what the record holds (the `runtime`, the `environment` block's setup command and lock file when it names one rather than `lockfile: none`, and each tool under `supplied.tools`, "as the author recorded it"), the versions the run's own outputs show (a step that prints them), and the operating system. A lock file the record names under `a4e-clean-runs/` is the copy of the one under `evidence/code/`: name that one, the file the reader installs from. `observed.platform`, when the record has it, names the system's kernel and its release as the `run` command read them (`Linux 6.8.0-49-generic`, `Windows_NT 10.0.26100`), not a distribution or an edition: give it as recorded. Take the distribution or edition, and the operating system when the record has no `platform`, from the person, marked as theirs ("Ubuntu 24.04, as the author declared it"), and ask if they have not given it. Never guess an operating system or a version.
- `Date:` the date of `observed.started`, written `YYYY-MM-DD`. Check U9 fails a date after today or more than 6 months before it: then the tutorial must be run again through `a4e:implement`, never redated.

The template has no Limitations section, but C-R5 still asks for a concrete condition where the outcome may not hold. Write it as one sentence after the three lines: what the clean run covered (one machine, one operating system, one shell, as the record and the person say) and that another setup may behave differently. Name no step as the only place a difference can appear unless a run showed it.

### Next steps

One to three links to what the reader can do next with the outcome.

## 4. Claims and quantities in a Tutorial

The output blocks are evidence in their own right: check U4 compares each one with its file, so they need no entry in `evidence/claims.yaml`. The rest of `SKILL.md` and `references/drafting.md` still holds for the prose:

- A measured result written in the prose (a time, a rate, a count from a run) is a registered value, as in a Note. Most Tutorials state none; then `evidence/claims.yaml` holds an empty list, `[]`.
- Check C-S4 reads numbers in the prose of every section except Prerequisites, Tested on and the Outcome box's `Time:` line. The number that starts a step heading (`### 11. Check the output`) is its position, not a measured number, so a Tutorial may have more than ten steps in the template's heading form. A literal value the reader types or sees, such as a field's value in a sample reply, is not a measured result: write it as inline code (`"120.50"`). Never use inline code to hide a measured result.
- Version numbers in prose follow the tool's name (`Python 3.12`), and the tools in the frontmatter count as names.

## 5. What `check` reports for a Tutorial, and the honest fix

- **U3** (an install pins no version): install from the lock file as the Setup section above says. If no lock file or pin exists, the fix is new evidence: point to `a4e:implement`.
- **U4** (a block has no language, or an output block differs from its file or names a file no successful run lists): tag code with its language, or copy the block again from the file exactly. Never edit the file to match the block.
- **U9** (the Tested on record lacks a line, or the date is too old or in the future): copy the lines from the clean run record; if the date is too old, the tutorial must be run again.
- **U11.s** (alt text names code, a terminal or a console): show that code or output as text instead.
- **U12** (no clean run, or the clean run does not list an output the Tutorial shows): only a new clean run fixes it. Stop and point to `a4e:implement` (section 1).

## 6. What the closing message adds for a Tutorial

When you stop and tell the person (SKILL.md step 8), the closing message also says, even when you said it earlier in the session:

- the clean run the Tested on record comes from, by its id and commit (`run other-01 of commit <commit>`);
- each platform document cited as a default source (section 2), with its commit;
- each Evaluator fix left undone because it needs a command no run executed, and the new clean run that would allow it;
- each step whose output in the person's notes differs from the run's file: which step, what the notes show and what the file shows, and that the draft shows the file;
- each package the clean run's script installed without a version while a lock file pins it: the command the script ran, the lock file the Setup installs from instead, and that running the tutorial again through `a4e:implement` with the Setup as written makes the Tested on record cover exactly what the reader runs.

When you stop before drafting (section 1), the closing message says that no draft was written, names what is missing, and points to `a4e:implement`.
