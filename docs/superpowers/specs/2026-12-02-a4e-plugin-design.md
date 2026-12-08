# A4E plugin, review gate and governance - design

Date: 2026-12-02. Status: second revision, after two independent reviews; approved for building Stage 1 (O10).
Vocabulary: this document uses the terms defined in `GLOSSARY.md`. Decisions that reverse earlier contracts are recorded in `docs/adr/0001` and `docs/adr/0002`. The reviews and their dispositions are in `docs/superpowers/plans/reviews/`: `2026-12-02-chatgpt-review.md` with `2026-12-02-disposition.md` (finding ids B, M and m, owner decisions O1 to O5), and `2026-12-02-chatgpt-review-2.md` with `2026-12-02-disposition-2.md` (finding ids N01 to N81, owner decisions O6 to O11, designer's calls D1 to D5).

Markers used below: **[decided]** means the owner decided it, in the design interview or after a review (O1 to O11). **[call]** means the designer chose it and the owner has not ruled on it; the owner may overturn any of these. **[decided by disposition]** means the resolution was fixed in a review disposition the owner accepted. D1 to D5 are designer's calls listed in the second disposition; they are marked **[call, Dn]**.

This document uses five terms that `GLOSSARY.md` does not define. Each is defined where it first appears: **original decision** (5.5), **standard** (6.1), **available type** (6.1), **session manifest** (6.4) and **work manifest** (7).

**Where the effort goes (O6) [decided].** The plugin is the product and gets full depth: Read, Implement, Write, Review, the verify path, Contribute, the script checks and formats they use, their tests, and the real contributions that prove them. It transfers completely to any deployment. Everything around the plugin (CI, pull request handling, the site, the leaderboard) is built as a simple version that works in this repository, with no hardening for rare cases, because a deploying organisation's infrastructure will differ. `docs/internal-integration.md` tells a deploying organisation's coding agent how to adapt those parts (O9). The governance framework is the exception: it is written out completely now, even where enforcement here is light (O11, section 9).

## 1. Intent

A4E (AI for Everyone) is a platform where anyone in a large organisation can publish AI-related work and reuse what colleagues have published. Today only people in AI roles get to show their work widely, and junior staff have little route to visibility. A4E gives everyone a way to publish meaningful work directly, with their name on it.

Two things make it worth using:

1. **A plugin that saves the author time.** Five skills take a person from "I have done some work" to a published, high-quality write-up with minimum effort. If the skills do not clearly save time and raise quality, nobody will use the platform, so they are the centre of this design.
2. **A quality bar people can trust.** Every contribution carries the evidence needed to replicate it, and nothing is published until independent reviewers have checked it against the standard for its type. The bar must hold up when senior scientists read the site.

The first release is a pilot with modest calibration evidence, and says so [call]. The owner describes this as a personal project.

## 2. Goals, non-goals and anti-goals

**Goals**

- Five skills (read, implement, write, review, contribute), each usable on its own, that together cover the full path from context to publication.
- Four contribution types with clear boundaries, each with its own template, minimum evidence and checks.
- A review gate: a contribution is published only if it passes.
- A governance framework: who reviews, who rules on disputes, how recognition is earned, what counts as misconduct, and how each rule is enforced.
- A site that shows each contribution's scorecard and status and makes contributors visible to leadership.
- Maximum reuse of existing open source work identified in `reports/Research workflow agent tooling review.md`, with licences respected.
- A porting guide so a diverged internal copy of this repository can apply each change without re-reading the code, and an instruction file for fitting the surrounding parts to other infrastructure (O9).

**Non-goals**

- Model calls in CI (ADR 0002).
- A knowledge base with graph retrieval. It is described in section 13 and built after everything else.
- An autonomous "AI scientist". The skills assist a person who did real work; they never invent experiments, results or citations.
- Renaming the repository or npm packages.
- Comprehensive data-loss prevention. The safety scan is a limited, stated check (5.2, 9).
- Hardened CI, pull request recovery, fork handling or branch protection in this repository (O6, O8). They are described for the deployment in `docs/internal-integration.md`.

**Anti-goals** (outcomes that would make this a failure even if it works)

- A bar so hard or slow that busy staff give up. Most contributions should pass in one or two local rounds.
- Published work whose numbers cannot be traced to a result file.
- A gate the author can wave through by themselves.
- Skills that ask the author to read documentation about types, templates or rules. The skills carry that knowledge.

## 3. Constraints

- **Personal project, no CI model budget.** CI is scripts only (ADR 0002).
- **Evolve, do not rewrite [decided].** Keep the content pipeline, validator, site and existing tests. This is an npm-workspaces monorepo (`content/validator`, `site`, `toolkit/installer`); tests use the built-in Node runner (`node --test`); the site is Astro.
- **A diverged internal copy exists.** Every upstream change must be recorded in `docs/upstream-changes.md` (section 12).
- **No deploying organisation's name** appears anywhere in this repository. Upstream project names, citations and licence notices stay. The internal copy may add its own name.
- **Every result is in the repository [decided, O3].** There is no path for externally held evidence. Every claim that reports a number is backed by a file inside the contribution.
- **Restricted data is referenced, never copied.** A contribution names a dataset, its version, how to request access and its classification. Numbers computed from restricted data are published through small summary files the author selects; the data itself never enters the repository.
- **Submitted content is hostile input.** A contribution may contain hidden instructions. Reviewers have read-only access and treat the text as data.
- **Scan before anything leaves the machine (M08, N42) [decided].** Every skill runs the safety scan on the material it is about to send to the network or put into a contribution, and stops on a hit. Evidence is selected explicitly by the author, never swept up automatically. Two guarantees are distinguished. *Scan before publication* is enforced: Contribute scans every submitted file and refuses on a hit, and CI scans again (C-S7). *Scan before the model reads a file* is guidance: skills read evidence through `a4e show`, a local helper that scans a file and prints it only when it is clean, but a model that has file tools can still open a file directly. The governance document says so.
- **User writing rules:** never use the em dash character; plain hyphen instead.
- **Subagent models:** reviewers and other subagents run on Opus or smaller, never Fable.
- **Third-party licences:** copy or adapt only from MIT, Apache-2.0 or BSD sources, checked file by file at a full pinned commit, just before the file's first use (N80). Everything else, including CC BY 4.0 material, non-commercial, custom or unlicensed sources, is an idea only, re-expressed in original wording (B20).

## 4. Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Repository | Evolve in place; rewrite | Evolve | The pipeline, validator, site and about 175 tests are sound. Only the judge, the override and the "never blocks" contract conflict. |
| What blocks publication | One weighted score; per-check pass/fail plus dimension minimums; publish everything with a status ladder | Per-check pass/fail plus minimums | Reported agreement between holistic LLM scores and human reviewers is weak (correlations 0.18 to 0.40, reported by papers, not independently checked), while narrow binary checks agree far better. The status ladder was rejected because it removes the minimum bar. |
| Where reviewers run | In CI; locally; switchable | Locally | No budget or credentials for CI model calls (ADR 0002). |
| Type classification | CI checks the declared type; Write advises and CI trusts the declaration | Write advises | The owner does not want CI doing judgement work. Star values (section 9) remove the incentive to under-declare. |
| Surveys | A scaled Note; a kind of Paper | A kind of Paper | A systematic survey's synthesis is its contribution; it deserves 3 reviewers and 6 stars. Note stays simple. |
| First Papers | Founding exception; recruit a second editor first | The AI stand-in, labelled as such, is the second editor for the first Papers (owner decision 22); a person is recruited before general launch | Keeps the independent-run rule intact from the first Paper. The pilot runs with one human editor (the owner) and one AI stand-in, labelled as such (owner decision 22); it is not a second human reader. A second founding editor, a person, is recruited before general launch (m09). |
| Build order [decided, O1] | All infrastructure first, then skills; one type at a time, each proved on a real contribution | One type at a time | The main product risk is whether the skills save an author time. A thin Note slice tests that first (section 14). |
| A ruling after a scorecard | Rewrite the scorecard; keep it immutable and derive an effective decision | Immutable, plus effective decision | A later ruling must not invalidate a legitimate scorecard (B03). |
| Where the standard lives [call, D1] | Read from the platform repository's main branch; ship inside the plugin | Inside the plugin | The plugin works with no platform clone on the review path, and the plugin's version is the standard's version. |
| Skill behaviour tests [call, D4] | A custom harness; Claude Code's `claude plugin eval` | `claude plugin eval` | It already provides fresh workspaces, repeated runs, built-in graders and a with-and-without-plugin comparison. |

## 5. Content model

### 5.1 Contribution types [decided]

| Type | What it is | Reviewers | Author stars |
|---|---|---|---|
| **Paper** | Introduces something new (a method, framework or finding), or is a systematic survey whose synthesis is the contribution | 3 | 6 |
| **Technical report** | A non-trivial workflow or system built from existing tools, with measured results but no new method | 2 | 4 |
| **Tutorial** | How to use an existing tool, skill or plugin, tested on internal work, with reproducible steps | 1 | 2 |
| **Note** | A specific claim from experience: one observation or a small comparison of a few items | 1 | 1 |

The author declares the type. The Write skill proposes one and says whether it agrees with the author's choice (section 7.3). CI checks only the criteria of the declared type.

The frontmatter field `tier` is renamed `type`, with values `paper`, `technical-report`, `tutorial`, `note`. A Paper also carries `paper_kind: empirical | survey` [call]. A Note may carry `compares_items: true` when it compares two or more items [call]. The old values `finding` and `research-paper` are removed.

The frontmatter field `status` is renamed `lifecycle`, with values `published` and `superseded`; a superseded contribution names its replacement in `superseded_by` (M38) [call]. Lifecycle is separate from the derived review status (`reviewed`, `verified`; section 9).

Frontmatter `tools` lists the tools the work used, each with a `version`. When no tool version is material to the claim (a statistical observation, a methodological note), the author writes `tools_not_applicable: <reason of at least 20 characters>` instead, so an agent never invents a tool to satisfy N3.s (N38) [call].

### 5.2 Contribution folder [call]

```
content/contributions/<id>/
  index.md                  the write-up, with frontmatter
  figures/                  images referenced by index.md
  evidence/
    claims.yaml             the claim registry (5.3)
    references.yaml         every cited source, with identifier and check status
    runs/<run-id>.yaml      one run record per run (5.4)
    runs/<run-id>.patch     optional: the uncommitted changes present when a live run started (5.4)
    results/<run-id>/       the files that run wrote; one folder per run, never shared
    code/                   code and configuration, or code.yaml pointing to a repository and commit
    survey/                 systematic surveys only: search-log.yaml, included.csv, excluded.csv (8.3)
    <other files>           artifacts the author selected explicitly, such as an observation's example
  reviews/
    round-01.json           author scorecards, one per round (5.5), written only by the Review skill
    independent/round-01.json   an independent run, written by an editor who is not an author
```

Records about a contribution, written by other people, live outside its folder:

```
content/records/verifications/<id>--<handle>--<n>.yaml   n is 1, 2, ... per person and contribution; never overwritten (N25)
content/records/rulings/<id>--<seq>.yaml                 seq is 001, 002, ... per contribution, unrelated to rounds (m05)
content/records/discrepancies/<id>--<handle>--<n>.yaml   never overwritten [call]
content/governance/editors.yaml                          the list of editors with membership dates
```

The standard (checks, templates, reviewer prompt and their version) is not under `content/`. It ships inside the plugin (6.1).

**Three inventories (N43) [call].** The *fingerprint inventory* is every file under the contribution folder except `reviews/` and `a4e.yaml`. The *submission inventory* is every file under the folder except `a4e.yaml`, including every scorecard. The *scan inventory* equals the submission inventory: every submitted file is scanned, scorecards included. The work manifest `a4e.yaml` is never submitted.

**Allowed files (M10, N37, N74) [call].** A contribution may contain only these files; anything else is a C-S8 failure.

- Text, by extension: `.md`, `.txt`, `.yaml`, `.yml`, `.json`, `.jsonl`, `.csv`, `.tsv`, `.py`, `.js`, `.mjs`, `.ts`, `.sh`, `.sql`, `.r`, `.toml`, `.ini`, `.cfg`, `.patch`, `.lock`.
- Text, by exact file name (reproducibility files with no allowed extension): `Dockerfile`, `Makefile`, `Containerfile`, `Pipfile`, `go.sum`, `go.mod`.
- Binary: `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`. A binary file must be non-empty and its first bytes must match its extension (PNG, JPEG, GIF or WebP signature) (N09).
- Not allowed, among others: SVG (it can carry active content; excluded until the site can render it safely, N74), notebooks (`.ipynb`), PDFs, archives, spreadsheets, logs with other extensions, symbolic links.

Text files must be valid UTF-8. This one list is the definition of "text file" used by the fingerprint (5.5), by `.gitattributes` (which fixes LF line endings for these names under `content/` and marks the binary ones as binary), and by the safety scan.

**Notebooks and PDFs as inputs [call].** Read and Implement may read notebooks and PDFs as inputs, through `a4e show` (section 3). They are never published. When a notebook's results back a claim, the published evidence is a conversion: the code and methodological text extracted to `.py` or `.md`, result tables exported to `.csv` or `.json`, and a note in the run record's `supplied.conversion` giving the original file's name and SHA-256, the conversion method, and what was lost (execution order, stored outputs, kernel metadata). A conversion is labelled as a historical export, not a runnable reconstruction, unless it was re-run.

**Size limits [call].** Every file is at most 5 MB. A data file (`.csv`, `.tsv`, `.jsonl`) over 200 KB is allowed only when the run record that wrote it declares `synthetic` (5.4). Declared synthetic data is still scanned.

**Safe paths (M05) [call].** One resolver is used by every rule that follows a path: in the claim registry, a run record, a reviewer's evidence locator or a figure link. It rejects absolute paths, `..` segments, backslashes, symbolic links, and anything that resolves outside the contribution folder. Duplicate claim ids, duplicate run ids and two runs listing the same output path are rejected.

**Honest limit.** The allow-list and the scan (C-S7) catch common mistakes. They do not inspect what an image shows, and they are not data-loss prevention. The governance document says so.

### 5.3 Claim registry [call]

This is what makes "every number traces to a file" checkable by a script.

In `index.md`, a statement that depends on evidence carries a marker: `accuracy rose from 71.2% to 78.9% [claim:acc-gain]`. Several markers sit side by side: `[claim:a][claim:b]`. A table carries its markers in its caption, the line directly above or below the table. The site renders a marker as a small link to the evidence.

`evidence/claims.yaml` has one entry per marker:

```yaml
- id: acc-gain
  kind: result            # result | citation | observation
  text: "Accuracy rose from 71.2% to 78.9% on the held-out set"
  values:
    - { value: 71.2, unit: "%", run: baseline-01, file: results/baseline-01/scores.json, pointer: /accuracy, scale: 100 }
    - { value: 78.9, unit: "%", run: treat-01,    file: results/treat-01/scores.json,    pointer: /accuracy, scale: 100 }
  rounding: 1             # decimal places used in the text
- id: cost-table
  kind: result
  text: "Cost per document for the four configurations"
  table: { run: cost-01, file: results/cost-01/cost.csv, key: config, columns: [cost_usd, latency_s] }
  rounding: 2
- id: prior-rag
  kind: citation
  text: "Retrieval improves factual accuracy on open-domain QA"
  refs: [lewis2020]
  locator: "Table 2"       # or excerpt: a short attributable quotation (N40)
- id: table-wide-drop
  kind: observation
  text: "The parser drops tables wider than 12 columns"
  artifact: wide-table-example.md
  values:
    - { value: 12, unit: "columns", locator: "L4" }
```

Paths in the registry are relative to `evidence/`.

**Registry rules (C-S3).**

1. Claim ids are unique. Every marker in the text resolves to an entry; every entry is used.
2. A `result` claim has a non-empty `values` list or a `table`. A `citation` claim names keys present in `references.yaml`. A citation in the text is written `[@key]`, or `[@a; @b]` for several, and numeric citations such as `[1]` are not read (C-S5). An `observation` claim names an `artifact` that exists and is not empty (for text, at least one non-blank line; for an image, a valid file header). Observation and citation claims may also register `values`, so the numbers they state are covered (C-S4): an observation value names no run; when it has a `file` and `pointer` it is checked like a result value; when it has a `locator` (`L<n>`, a line of the artifact) the formatted number must appear on that line; with neither, the formatted number must appear somewhere in the artifact's text, which is a presence check, not verification of the observation, and the rule adds a notice saying so (N34). A citation value has only `value` and `unit`, is a number reported by the cited source, and is checked by reviewers against that source (N6, C-R4), not by a script.
3. **Pointers.** JSON Pointer (RFC 6901) for `.json`, `.yaml` and `.yml` files. For `.csv`, `row:<n>,col:<name>`: the file is parsed as RFC 4180 (quoted fields, embedded commas and line breaks), the first row is a header of unique names, and data rows are counted from 1 (M06). Other file types cannot carry a checked value; use an observation, or write a small JSON or CSV summary.
4. **Numbers.** The value at a pointer must be a JSON number, or a CSV cell that is a plain decimal number (optionally signed, optionally in scientific notation). A string such as `"78"` in JSON is not a number. The file value times `scale` (default 1), rounded to `rounding` places (default 0), must equal `value`.
5. **Runs.** A `result` value or `table` names a run record that exists, whose exit code is 0 (B04), and whose outputs list the file with a matching hash, computed with the one artifact-hashing function of 5.5 (N36). One exception: in a Paper with `paper_kind: survey`, a value or table whose file is one of the three survey evidence files under `evidence/survey/` names no run, because survey records are not run outputs. The exception applies to no other type or file (N35).
6. **Displayed values (M02).** Each registered value, formatted with `rounding` decimal places, must appear with its unit in the sentence or table that carries its marker. `%` attaches to the number; other units may follow after a space. The standard lists further written forms per unit in `numbers.yaml` (`$0.42` and `0.42 dollars` for USD, `78.9 percent` for %, `3 seconds` for s), and a unit with no entry is accepted only in its literal forms. The shown value uses the larger of `rounding` and the value's own decimals, and its shortest form is also accepted; the comparison with the file still uses `rounding`.
7. **Tables (N33).** A `table` claim names the CSV it was generated from. When it names a `key` column and `columns`, the Markdown table's first column holds the key values and its header holds the column names, and each numeric cell must equal the CSV cell at that row key and column after rounding; a table with baseline and treatment rows swapped fails. When it names no `key`, each numeric cell must appear somewhere in the CSV after rounding, the rule adds a notice, and correspondence of rows and columns is a reviewer matter (C-R4).
8. **Supporting a cited claim (N40).** A citation claim that a sentence relies on carries a `locator` (section, table, page or URL fragment) or an `excerpt` of at most 300 characters attributed to the source. Without either, the rule adds a notice, and reviewers who cannot assess support from what is bundled report insufficient evidence under N6 or C-R4.

**What these rules cannot establish.** They establish registry integrity, artifact integrity and that the displayed number is the registered one. They do not establish that the numbers support the statement: a draft that swaps baseline and treatment ("improved from 85% to 90%" when the baseline was 90%) passes them. That is a reviewer check (C-R4), and the Write and Read evaluation sets test it directly (M43).

**Numbers in prose (C-S4) [call].** A sentence or table that contains a measured number must carry a marker, and every measured number in it must be covered by a value registered under one of its markers (M04). A marker covers only its own values. In a table whose caption carries a `table` claim's marker, a numeric cell is covered when rule 7 accepts it (N05).

- *Number token:* a run of digits, with an optional sign, currency symbol, thousands commas, decimal part, exponent, `%` or `x`, bounded on both sides by characters that are not letters or digits, except that a configured unit may follow with or without a space (`240ms` is a token and measured). So `0e9b8fb9` (a commit) and `L217` are not number tokens, and a decade (`1990s`) is not one either.
- *Measured number:* a number token with a decimal point, a percent sign, a multiplier (`2x`, or `3 times` followed by a configured comparison word such as `faster`, `as` or `the`), a currency symbol, a fraction (`2/10`, `2 of 10`, `2 out of 10`, in digits or words, where both numbers must be registered; not after a label such as `page 2 of 10` unless a unit or count noun follows (`step 7 of 10 requests` is read), not with a year on either side, and not `one of six`, where only the total is read), scientific notation (`3.2e-5`), or a unit from the configured list (for example `ms`, `s`, `seconds`, `min`, `minutes`, `h`, `hours`, `GB`, `MB`, `tokens`, `secs`, `points`, `percentage points`, `pp`; the units and written forms in `unit_forms` count too, so `5 percent`, `4 sec` and `8 points` are measured); or any integer above 10. The configured count nouns (for example `samples`, `records`, `rows`, `correct`, `errors`, `predictions`, `files`) only tell a count from a year (`2024 samples` is a measured count); they make no other integer measured, so `2 files` is exempt and `12 files` is measured as an integer above 10.
- *Exempt:* ISO dates; an integer from 1900 to 2100 with no unit or count noun after it, read as a year (`in 2025`, `(Lewis et al., 2020)`, `from 2019 to 2024`, `2019-2024`; `2024 samples` stays measured); a numeral directly after a configured label (`section`, `figure`, `table`, `step`, `equation`, `appendix`, `page`, `line`, `port`, `status`, `round`); version patterns (a `v` prefix, two or more dots, or a numeral directly after a name on the configured list of tools, models, datasets and standards, such as `Python 3.12`, `GPT-4`, `CIFAR-100`, `ISO 27001`, `TLS 1.3`, `HTTP/2`, `SHA-256`, or after a tool named in the contribution's own frontmatter `tools`); a configured identifier suffix (`128-bit`); list numbering, and the number that starts a numbered heading before a full stop or closing parenthesis (a Tutorial step heading `### 11. Check the output`); a table column headed `Year` or `Date`; anything inside code, link targets (bare URLs included), the Prerequisites, Tested on and References sections; the one `Time:` line of a Tutorial's Outcome box, its time estimate (a labelled line in `exempt_lines`); numbers inside a quotation in a sentence carrying a citation marker. A table's caption is the line directly above or below it, or, across exactly one blank line, a line that starts with `Table` and a number or colon, or holds only claim markers; numeric citations in brackets (`[12]`, `[3, 12]`, `[11-14]`) are exempt.
- The lists of units, count nouns, multiplier words, comparison words, currency symbols, labels, names, suffixes, months, exempt columns, exempt sections and exempt labelled lines, and the number words with their values, live in the standard's `numbers.yaml` (6.1) (M03).
- An ordinary noun before a number never exempts it: `accuracy 78.9%`, `latency 240 ms`, `cost $0.40`, `1,200 records` and `350 samples` are measured.
- A configuration value that is not a result (`the training seed was 42`) is flagged. The finding says how to resolve it: register it, cite it, or write it as code (`seed=42`).
- **Bounded first version.** The rule is the patterns above and nothing more; a new exemption is added only with a test in both directions and a standard version bump. The exemptions are documented in the governance document.
- **Honest limits, stated in the governance document.** A number written as a word is read only before a unit or count noun ("three seconds", "twelve runs") or in a count such as "seven of ten", where both numbers must be registered as in a fraction; any other ("from nine to two", "twice", "nine in ten") is not detected. The word "one" before a unit or count noun, and "point" or "points" after a number word, are read as wording ("one second", "two points stand out"). After a label (`step`, `round`), a count with no unit or count noun after it is not read ("In each round 300 queries ran"), and a count noun used as a verb after a position is read ("Step 2 of 5 runs the linter"). A measured number written as inline code escapes the check. Integers of ten or fewer without a unit escape it, even before a count noun ("improved by 8", "8 files"), and so do their number words before a count noun ("two runs" passes like "2 runs"); before a unit a number word is measured ("two seconds"). Coverage is by value, not by unit: a registered `100 %` also covers `100 samples` in the same sentence. A plain integer from 1900 to 2100 reads as a year ("improved by 2000", "from 2000"). Reviewers check that no claim is stronger than its evidence (C-R4); C-S4 is an evidence-discipline aid, not a proof.

Reused: the claims-grounding schema and validator from SakanaAI/AI-Scientist-v3 (`src/agents/skills/write-paper/templates/claims_grounding.schema.json`, `scripts/validate_claims.py`, Apache-2.0, adapt) and the claim and evidence registry with checker scripts from K-Dense-AI/scientific-agent-skills (`skills/scientific-writing/scripts/check_consistency.py`, `audit_claims.py`, MIT, adapt).

### 5.4 Run record [call]

A run record separates what was observed from what was supplied (M41).

```yaml
id: treat-01
recorded: live              # live | after-the-fact
role: treatment             # baseline | treatment | other; supplied by the author
experiment_plan: { path: plan.md, sha256: "..." }   # top level; the hash is taken by the wrapper before the run (N13)
observed:                   # captured by the run wrapper; for after-the-fact records, only outputs and recorded_at
  command: "python eval.py --config configs/treatment.yaml"
  code: { repository: "<url or path>", commit: "<sha>", dirty: false }
  runtime: "python 3.12.4"
  environment: { setup_command: "uv sync --frozen", path: ".venv", lockfile: { path: "uv.lock", sha256: "..." } }
  config: [ { path: code/configs/treatment.yaml, sha256: "..." } ]
  started: 2026-11-20T09:14:00Z
  ended: 2026-11-20T09:52:10Z
  exit_code: 0
  outputs: [ { path: results/treat-01/scores.json, sha256: "..." } ]
supplied:                   # from the run input file a4e-run.yaml, or from the author
  models: ["<exact model id>"]
  settings: { temperature: 0 }
  seeds: [0, 1, 2]
  data: [ { name: "<dataset name>", version: "<version>", access: "<how to request>", classification: "<label>" } ]
  hardware: "..."
  environment_clean: false  # the author's declaration that the run started in a fresh environment (Tutorials, U12)
  synthetic: { generator: "scripts/make_sample.py", seed: 7 }   # only when the data is synthetic
```

- **Exit code (B04).** `exit_code` is always recorded. `outputs` may be empty when `exit_code` is not 0. A claim may not point at a run whose `exit_code` is not 0.
- **Run input (N13).** `a4e-run.yaml` has its own schema (`a4e/run-input@1`) with the keys `models`, `settings`, `seeds`, `data`, `hardware`, `environment_clean`, `synthetic` and `experiment_plan` (a path). Every key except `experiment_plan` is copied unchanged under `supplied`. `experiment_plan` becomes the top-level `experiment_plan`, with the SHA-256 the wrapper computes before the command starts.
- **One contribution at a time (N12).** `a4e run` and `a4e record` require `--work-dir`; the destination is never inferred.
- **Run ids are never reused (N51).** A run id that already exists in the work folder is refused before anything is copied or executed. Records and outputs are written to a temporary folder and renamed into place.
- **After the fact.** `recorded: after-the-fact` marks a record built for work done before the plugin was used. Its `observed` part holds only the output hashes taken now and `recorded_at`; command, code version, runtime, times and exit code move to `supplied`, because they come from the author. `command` and `exit_code` are required; either may be the literal `unknown`, and so may `code`, `runtime`, `started` and `ended` (N50). A run whose `exit_code` is `unknown` cannot back a result value (C-S3), so an honest record of past work can still serve as an observation's context. Missing history is never invented. Reviewers and readers see the label.
- **Clean environment (N55).** `environment_clean` stays an author declaration. A live run also records how the environment was made (`environment`), so reviewers assess the setup command and lock file rather than trusting the boolean alone.
- **Dirty code (M40, N54).** When a live run starts in a repository with uncommitted changes, the wrapper saves `git diff HEAD`, after the safety scan, as `evidence/runs/<run-id>.patch` and sets `code: { dirty: true, patch: runs/<run-id>.patch, patch_sha256 }`. Untracked source files that the command can import or read (any untracked text file under the repository, outside the watched output paths, ignoring `.gitignore`d files) are listed as `code.untracked: [{ path, sha256 }]` and copied to `evidence/code/untracked/`, after the scan. If the patch or an untracked file cannot be saved (it fails the scan, or exceeds 5 MB), the record says `code: { dirty: true, unrebuildable: "<reason>" }`.
- **Outputs (M42, B17, N52).** The wrapper watches only the paths the author names. Each run writes to its own folder, `evidence/results/<run-id>/`, so two runs never overwrite each other. Inside it, outputs keep their path relative to the project root, so two watched folders that each write `scores.json` never collide; a remaining collision is refused before copying. New files outside the watched paths are listed for the author to confirm, never copied. Outputs up to 5 MB are copied.
- **Large outputs (N53).** For an output over 5 MB, or a data output over 200 KB without a `synthetic` declaration, the wrapper stops and asks the author for a summary file holding the reported numbers. The summary is bundled as a derived artifact: `{ path, sha256, derived_from: { path, sha256, size, method } }`, where `derived_from` is the original output's identity and `method` is the command or procedure that produced the summary. Every file that backs a claim stays in the repository (O3).
- **Synthetic data (M09).** The old `.synthetic` marker file is replaced by the `synthetic` declaration. It is an author declaration, not proof; the data is still scanned.

Reused: the run-directory contract from SakanaAI/AI-Scientist-v3 (`docs/usage.md`, Apache-2.0, adapt) and the `reproduce.sh` idea that result checks consider only files a run wrote, from openai/frontier-evals PaperBench (MIT, idea). The manifest with metric tolerances from XiantingWu/VeriRepro is an idea only (not pinned). The LLM-specific fields (exact model ID, prompts, inference settings) follow the ml-eda artifact checklist, re-expressed in our own words because that repository has no licence.

### 5.5 Scorecard [call]

```json
{
  "schema": "a4e/scorecard@1",
  "contribution": "<id>",
  "type": "technical-report",
  "round": 2,
  "fingerprint": "v1:<hex>",
  "manifest": [ { "path": "index.md", "sha256": "..." } ],
  "standard_sha256": "<hash of the standard folder the review used>",
  "criteria_version": "2026.12.0",
  "reviewer_version": { "requested_model_id": "<exact model id>", "prompt_sha256": "...", "claude_code_version": "<x.y.z>" },
  "run_by": { "handle": "<handle>", "role": "author" },
  "session": "<session id>",
  "isolation": "fresh subagent per reviewer; read-only tools; saw only a sandbox copy of the contribution",
  "created": "2026-12-02T10:00:00Z",
  "previous_round": { "round": 1, "failed": ["T4", "C-R2"], "diff": "available" },
  "reviewers": [
    { "n": 1,
      "checks": [ { "id": "T4", "interpretation": "...", "expects": "...", "shows": "...", "pass": false,
                    "evidence": ["index.md#results", "evidence/runs/base-01.yaml"],
                    "what": "...", "where": "index.md#results", "fix": "..." } ],
      "dimensions": { "soundness": { "score": 3, "rationale": "...", "improvement": "..." },
                      "evidence":  { "score": 3, "rationale": "...", "improvement": "..." },
                      "clarity":   { "score": 4, "rationale": "...", "improvement": "..." },
                      "usefulness":{ "score": 3, "rationale": "...", "improvement": "..." } },
      "summary": "..." }
  ],
  "combined": {
    "checks": [ { "id": "T4", "must_pass": true, "result": "fail" } ],
    "dimensions": { "soundness": 3, "evidence": 3, "clarity": 4, "usefulness": 3 }
  },
  "failed": [ { "id": "T4", "kind": "check", "what": "...", "where": "index.md#results", "fix": "..." } ],
  "decision": "fail"
}
```

- **Immutable (B03, N26) [decided by disposition].** A scorecard is never edited after it is written. Its `decision` is the **original decision**, computed by a script from the reviewers' answers alone. CI recomputes the original decision and compares. CI also rejects a pull request that modifies or deletes a scorecard file already on main; only new rounds may be added. This cannot detect failed rounds discarded before submission (6.4).
- **Effective decision.** Separately, CI computes the **effective decision** by applying the active rulings bound to this scorecard (5.6). Only the effective decision gates publication. One signature is used everywhere: `combine(typeConfig, applicable, reviewers)` gives the original result, and `effective(original, rulings)` gives the effective one (m03).
- `decision` is `pass`, `fail` or `needs-editor`. `role` is `author` or `independent`. A scorecard that carries `"calibration": true` fails the publication schema (6.7).
- **Answers (M11, M25).** Reviewer numbers are exactly 1 to n, where n is the type's reviewer count. Each reviewer gives exactly one answer per applicable reviewer check, and none for other checks. Each answer carries an `interpretation`, written before the verdict; this is a prompting technique, not an enforced order (6.3). A failing answer carries `what`, `where` and `fix`. Every `evidence` locator must name a file in the round's manifest.
- **Dimensions (M13).** Each dimension score carries a short rationale and one suggested improvement. A dimension below its minimum appears in `failed` with `kind: "dimension"` and a what, where and fix taken from the reviewer whose score was used.
- **Failed items.** For a failed check, `what`, `where` and `fix` come from the lowest-numbered reviewer who failed it. Every failed item states what is wrong, where, and what would fix it, so a person or a coding assistant on the pull request can act on it.
- **Model (M15).** `requested_model_id` is the model the reviewer agent definition asked for. It is requested, not observed; CI cannot prove which model ran (ADR 0002). `claude_code_version` is the version the skill ran under; the supported version is pinned by the plugin (7.4).
- **Standard identity.** `standard_sha256` is the hash of the plugin's standard folder at `prepare` (6.1). It identifies exactly what the reviewers were judged against, together with `criteria_version` and `prompt_sha256`.
- **Manifest (M17, N29).** `manifest` lists every fingerprinted file with its hash, so the next round can tell which files changed even on another machine. CI checks that the latest round's manifest equals the current content's manifest and produces the recorded fingerprint. Earlier rounds' manifests are checked only for structure and are used only for their historical purpose.
- **Previous round (N30).** `previous_round` is required when `round` is greater than 1. Its `round` is `round - 1` and its `failed` equals the ids in the preceding scorecard's `failed`.
- **Fingerprint (M01).** `v1:` followed by the SHA-256 of an unambiguous manifest of the fingerprint inventory (5.2). Each file is hashed with the one **artifact-hashing function** that run outputs also use (N36): text files (5.2) are normalised in one way only, a leading byte-order mark is removed and CRLF or CR line endings become LF; trailing whitespace and blank lines are kept; binary files are hashed as they are. So a CSV written on Windows and committed through Git's line-ending rules has the same hash on Linux. The manifest lists `<path>` NUL `<sha256>` newline for each file, sorted by path. A symbolic link or a disallowed path makes the fingerprint fail rather than skip the file. A future change to this algorithm takes a new prefix.
- Only the Review skill writes scorecards. A script, not the model, computes `combined`, `failed` and `decision`.

### 5.6 Other records [call]

**Verification** (`content/records/verifications/<id>--<handle>--<n>.yaml`, N25): contribution, the `fingerprint` of the version checked (M32), the contribution's `type` at the time of checking, verifier `{ handle, name, team? }`, `kind: reran-evidence | applied-to-own-work | followed-steps`, `outcome: confirmed | partly-confirmed | not-confirmed`, an account of what was done, optional metrics, date. `n` counts that person's verifications of that contribution, from 1. A verification file is never overwritten or deleted. The one change allowed later is adding the author's `response: { text, date }`; every other field must stay as it is on main, and the response is valid whatever the contribution's current fingerprint (N62). Only a `not-confirmed` verification needs a response (M34). A verification belongs to the version it checked; after an update it no longer counts towards status (6.8) and stays in the record as history.

**Ruling** (`content/records/rulings/<id>--<seq>.yaml`, M12, M36, N20). A ruling takes one of two forms.

*Bound form*, for every trigger except misconduct:

```yaml
contribution: <id>
scorecard: reviews/round-03.json      # the scorecard file the ruling applies to
fingerprint: v1:<hex>                 # must equal that scorecard's fingerprint
role: author                          # author | independent; must equal that scorecard's
round: 3                              # must equal that scorecard's
item: T4                              # a reviewer check id or a dimension name; type or authors for an update ruling
trigger: appeal                       # appeal | reviewer-split | discrepancy | update
decision: pass                        # pass | fail
reason: "..."                         # 30 to 2000 characters
editor: { handle: <handle>, name: <name> }
date: 2026-12-10
supersedes: <id>--002                 # required when an active ruling exists for the same binding
reported_by: <handle>                 # discrepancy rulings: who filed it
discrepancy: content/records/discrepancies/<id>--<handle>--<n>.yaml
confirms_discrepancy: true            # discrepancy rulings: whether the discrepancy was right
```

*Contribution-level form*, for misconduct only: `contribution`, `item: contribution`, `trigger: misconduct`, `decision: fail`, `reason`, `editor`, `date`, `sanction: remove-stars`, optional `supersedes`. It names no scorecard, fingerprint, role or round, and never changes a scorecard's effective decision.

- **Binding and supersession (N56).** A bound ruling's *binding* is its contribution, scorecard file and item. There is one active ruling per binding; a later ruling on the same binding must name the ruling it supersedes in `supersedes`, which must point to an earlier `seq` with the same binding. Self-references, cycles and two active rulings on one binding are rejected.
- **Case (N57).** A *case* is a contribution, a fingerprint and an item. It is the unit for editing stars (section 9): several rulings on one case, for example on the author round and the independent round of the same version, earn one star.
- **Update rulings (N59).** An `update` ruling approves a change of type or author list (6.8). It names the new scorecard and fingerprint, its `item` is `type` or `authors`, and only a ruling with `decision: pass` authorises the change.
- `seq` is a running number per contribution (001, 002, ...), unrelated to the round (m05).

**Discrepancy** (`content/records/discrepancies/<id>--<handle>--<n>.yaml`, M35, N60, N61): anyone who re-runs a published contribution's review and disagrees on a must-pass check files one. Fields: contribution, `fingerprint` of the published version, `scorecard` (the published scorecard file), `check`, reporter `{ handle, name }`, `reviewer_output: [{ n, answer }]` (every re-run reviewer's answer on that check, indexed by reviewer number, in the scorecard answer shape), `combined` (`pass`, `fail` or `split`, by the type's combining rule), `standard: { criteria_version, prompt_sha256 }` (the standard the re-run used), `evidence` (a short account with locators), date. When the re-run's standard differs from the published scorecard's, the record is a **new-standard reassessment**, not a discrepancy against the original review: an editor may still rule on it, but it cannot earn a discrepancy star. A discrepancy file is never overwritten; a new disagreement by the same person is a new numbered file.

**Editors** (`content/governance/editors.yaml`, B15): a list of `{ handle, name, since, until? }`. A ruling or an independent run is valid when its date falls inside that editor's membership, so removing an editor later does not invalidate their earlier rulings.

**Removed:** the replication, endorsement, adoption and review record types, and the override mechanism. The 14 contributions now under `content/contributions/` and their records are deleted [decided], after the owner confirms that none is real work to keep (`using-openresearch` and `openwiki-repo-indexing` may be); small fixtures stay in the tests only.

## 6. Review system

### 6.1 The standard, inside the plugin [call, D1]

The **standard** is everything a contribution is judged against: the checks, dimensions, templates, reviewer prompt, the lists the script checks use, and their version. It ships inside the plugin, so the plugin needs nothing from the platform repository to check or review a contribution.

```
toolkit/plugins/a4e/
  standard/
    version.json              { criteria_version, model_id }
    releases.json             every released version with its standard hash and calibration report
    common.yaml               checks that apply to every type
    dimensions.yaml           the four dimensions and what each score means
    numbers.yaml              units, count nouns, labels, names and suffixes for C-S4
    safety.yaml               restricted-data markers and allowed example e-mail domains for C-S7
    reviewer-prompt.md        the reviewer's instructions
    types/<type>.yaml         one file per available type
    templates/<type>.md       one template per available type, plus paper-survey.md
  checks/
    a4e-checks.mjs            the script checks, bundled into one file with no imports beyond Node built-ins
    validate.mjs              the command-line entry point that `npm run validate` and CI call
  deployment.json             { platform_repo, platform_host, reference_hosts }
```

Each type file lists its template sections, reviewer count, combining rule, dimension minimums and checks. Each check has an id, the question, `kind: script | reviewer`, `must_pass`, and optional `applies_when`.

**The plugin version is the standard's version.** `plugin.json`'s `version`, `version.json`'s `criteria_version` and the latest entry of `releases.json` are equal. A scorecard records `criteria_version`, `prompt_sha256` and `standard_sha256` (the hash of every file under `standard/` except `releases.json`).

**One implementation of the checks [call, D2].** The script checks are written once, in `content/validator/src/`, and bundled into `checks/a4e-checks.mjs` by a build script; a test fails when the committed bundle differs from a fresh build. The plugin, `npm run validate` and CI all run that bundle. The bundle embeds the JSON schemas of `content/schemas/`.

**Available types [call].** A type is *available* when its file is in `standard/types/` of the released plugin. A type's file, its template and all the machinery its review needs land on main together, in one merge at the end of the stage that builds the type (section 14). Until then every skill refuses that type with a plain message ("Technical reports are not available in version 2026.12.1 of the A4E standard. Available types: Note, Tutorial."), and the script checks give a C-S1 finding for it. There is no feature flag.

**Check ids (B02).** A check that is only a script check or only a reviewer check keeps its bare id (`C-S3`, `V3`, `U4`, `T6`). A check with both parts has two entries, `<id>.s` (script) and `<id>.r` (reviewer). A coverage test asserts that every `script` check in the standard has exactly one implementation in the validator and every implementation is configured. Tests count logical checks (as listed in section 8) and expanded entries separately (m04).

**Plugin agreement.** The exact model ID is pinned in the reviewer agent's definition inside the plugin and in `version.json`; a unit test keeps them equal, because both ship in the same plugin release. The reviewer prompt's hash is `prompt_sha256`.

**What protects the standard [call, D3].** A pull request cannot change the standard it is judged by, because CI runs main's copy of the plugin's checks and standard against the pull request's content (6.6). An author with an outdated plugin produces a scorecard whose versions differ from main's, which CI rejects with a message to update the plugin.

**Changing the standard (N32).** Every change to a file under `standard/` adds a new entry to `releases.json` and bumps `criteria_version` and the plugin version together; a test fails when the standard's hash differs from the latest release entry. Releases made while a stage is being built are marked not final; the release that reaches main at the end of a stage is final, and main's latest release is always final. From the first calibration report onward (Stage 3), a final release must name its committed calibration report (6.7). A candidate standard is calibrated from a directory in calibration mode, never by editing the plugin in place (B07).

### 6.2 What decides publication [decided]

1. Every `script` check passes.
2. Every must-pass `reviewer` check passes in the effective decision.
3. For Paper and Technical report: Soundness and Evidence are at least 3, Clarity and Usefulness at least 2, in the effective decision. For Tutorial and Note the dimension scores are published but do not block.
4. **Latest round is authoritative (B10).** For each role, the round with the highest number is authoritative. Its fingerprint must equal the current content and its effective decision must be `pass`. An earlier passing round never rescues a later failure.
5. For a Paper: the latest author round passes, and the latest independent round, by an editor who is not an author and whose membership covers its date, is on the same fingerprint and also passes (6.5) [call].
6. An editor's active ruling of `pass` on a failed check or a failed dimension minimum counts as a pass for that item in the effective decision (6.5).

A published contribution keeps the scorecard it was published with. Later changes to the checks or the reviewer version do not un-publish it [call]. What happens when a must-pass failure is confirmed later is in section 9.15.

### 6.3 Reviewers [decided]

- **Model:** one pinned Opus model ID, named in `version.json` and in the reviewer agent definition shipped with the plugin. The scorecard records the requested ID; CI can check that record, not what actually ran (ADR 0002, M15).
- **Isolation:** each reviewer is a fresh subagent with read-only file tools and no shell. The skill copies the contribution's fingerprint inventory into a temporary sandbox outside the author's project and gives the reviewer only that path, together with the type's checks, the dimensions and the reviewer prompt. It is not given the author's conversation, the Write skill's reasoning or another reviewer's output. A read-only subagent could still open other paths, so the scorecard's `isolation` field records what was arranged, not a proof [call]. Tests try to read outside the sandbox and check that no project instructions are inherited, and the limit stays stated plainly (M14).
- **Interpretation first [call]:** for each check the reviewer writes its `interpretation` of the check for this type before stating its verdict. This is a prompting technique; the structured output does not prove the order (M25). The idea comes from a non-commercial source and is re-implemented in original wording.
- **Per-check answers:** for each check the reviewer states what the check expects, what the contribution shows, and pass or fail, with locators to the evidence. Reused: the Expectations, Reality, Score structure from PaperBench (`paperbench/judge/simple.py`, MIT, adapt).
- **Hostile input (M24):** the prompt separates instructions that are part of the content (a tutorial's steps, an example prompt being studied) from text aimed at the reviewer. Content instructions are reviewed like any other content. Text that tries to direct the reviewer is never followed and is reported as a finding under C-R4. Paired harmless and hostile fixtures test this.
- **Missing evidence:** when the evidence a check needs is absent, the answer is a fail with the gap named, never an inference. When a cited source's support cannot be assessed from the bundled locator or excerpt, the reviewer reports insufficient evidence (N40).
- **No execution:** reviewers never run submitted code. They compare the text with the run records and result files.

Combining rules, applied by a script:

| Reviewers | A check | A dimension |
|---|---|---|
| 3 (Paper) | 2 of 3 decide | The middle score |
| 2 (Technical report) | Both pass: pass. Both fail: fail. Split: `needs-editor` | The lower score |
| 1 (Tutorial, Note) | The verdict stands | Advisory |

**The Evaluator's aggregation (N11, N15).** The Evaluator inside Write is one reviewer for every type. It never calls `combine` with a reviewer count. Its own function, `evaluate(typeConfig, applicable, reviewer)`, takes the type's applicable checks and dimension minimums with exactly one reviewer: each check's verdict stands, and each dimension is that reviewer's score measured against the type's minimum. Its result is advisory and is never a scorecard.

Agreement between reviewers on the same model and prompt is not proof of correctness; errors may be correlated. Calibration measures this rather than assuming independence.

### 6.4 Rounds [decided]

- Each round writes `reviews/round-NN.json` (author) or `reviews/independent/round-NN.json` (independent), numbered 1 to n per role without gaps. Contribute commits every round, so the published record shows how many rounds a piece took and what failed.
- **Session manifest (B06, N01) [call].** `a4e review prepare` writes a session manifest to `~/.a4e/sessions/<session-id>.json` holding everything `finish` needs, frozen at `prepare`: session id, mode, role, handle, contribution id and folder, the fingerprint inventory's file manifest, the fingerprint, `criteria_version`, `standard_sha256`, `prompt_sha256`, the requested model id, the applicable checks (id, kind and must-pass), the reviewer count, the round, the previous round's failed items, the sandbox path, the created time, and for calibration the run folder. `a4e review finish --session <id>` uses only those frozen values. It works from a separate process or a later terminal.
- **What `finish` refuses (M16, N27, N28).** A session older than 24 hours; a contribution whose fingerprint differs from the session's; a sandbox whose content manifest differs from the session's manifest; a plugin whose standard hash differs from the session's `standard_sha256`. A refused session is cleaned up together with its sandbox. The scorecard file is created exclusively: if a round file with that number already exists (two sessions prepared against the same contribution and role), `finish` refuses and tells the person to prepare again. An interrupted session is abandoned safely: nothing is written until `finish` succeeds.
- **Shared mechanics (B16).** Preparation, output validation and sandbox handling are one set of functions with a `mode` of `review`, `evaluator` or `calibration`. Review mode writes a scorecard. Evaluator mode returns findings in memory and writes no scorecard. Calibration mode is described in 6.7. A re-run of a published contribution by someone other than its authors uses review mode with role `rerun`, and its output is written under `~/.a4e/reruns/`, never into the contribution.
- From round 2, each reviewer is given the previously failed items and the list of files changed since that round, computed from the two rounds' manifests, plus a text diff of `index.md` when the earlier round's snapshot (kept under `~/.a4e/rounds/`) is on this machine. When it is not, the diff is "unknown" and the reviewers are told (M17). Every check is re-run each round; a previous failure is reassessed against the current evidence, not assumed.
- **Cache (B11).** If the latest round for this role has the same contribution id, role, handle, fingerprint, criteria version, prompt hash and model ID, the skill returns that scorecard and does not review again. A change in the standard allows a new round on unchanged content.
- An invalid reviewer output is a failed execution, not a round: nothing is written, and the person may retry.
- After 5 failed rounds the skill recommends an appeal to an editor.
- **Honest limit:** an author who deletes failed rounds and re-runs before submitting cannot be caught by CI. The governance framework names this as misconduct (section 9).

### 6.5 Independent runs and editor rulings [decided]

- **Paper:** an editor who is not an author of it checks out the pull request, runs the Review skill with `role: independent`, and commits `reviews/independent/round-NN.json` to the pull request branch. If the independent run fails, that scorecard stays in the record, the author fixes the contribution, and both a new author round and a new independent round are needed.
- **Split on a 2-reviewer check:** an editor adds a ruling for that check. The effective decision is `pass` only when every split item has an active ruling of `pass`.
- **Appeal:** an author who believes a failed check is wrong requests an appeal on the pull request. An editor's ruling of `pass` on that check or dimension minimum makes it pass in the effective decision; a ruling binds only to a reviewer check or a dimension, so a script check that seems wrong is raised with the owner. The scorecard itself is unchanged (B03).
- **Bound rulings (M12):** a ruling names the scorecard file and fingerprint it applies to. A ruling on an older fingerprint has no effect on the current content.
- **Anyone can re-run** a published contribution's review. A disagreement on a must-pass check is filed as a discrepancy record (5.6) and goes to an editor; a confirmed one earns the finder 1 star.
- **How CI knows who an editor is [call]:** `content/governance/editors.yaml` on main lists editors with membership dates. CI checks that the handle in a ruling or independent scorecard is on that list with a membership covering the record's date, and is not one of the contribution's authors. A pull request that adds or changes a ruling, an independent scorecard or the editors file is never merged automatically; an editor merges it (6.6).
- **Pull request branches for Papers (M30, O8).** In this repository a Paper's pull request comes from a branch in the platform repository, so the editor can push the independent scorecard to it. Forks are not supported here; `docs/internal-integration.md` describes them.
- **Identity is kept simple [decided].** A handle is the person's GitHub login by convention. There is no people registry, CI does not tie a record to the account that committed it, and no rule depends on which team someone is in. Team is a self-declared field used only for display.

### 6.6 CI [decided: deterministic only; O7]

One simple workflow runs on every pull request and on every push to main.

1. **Main's checks against the pull request's content [call, D3].** The workflow checks out main beside the pull request and runs main's copy of the plugin's checks and standard (`toolkit/plugins/a4e/checks/validate.mjs` and `standard/`) against the pull request's `content/`, with main's `content/` as the base for comparisons (scorecards already on main, updates, verification responses). So a pull request cannot edit the checker or the standard it is judged by. While main has no checks yet (the first Stage 1 merge), the job reports that and passes, and that pull request is merged by the owner. Automatic merge is switched on only at the end of Stage 1, in the same merge that brings the scorecard rule and the first available type to main; until then the list of automatically mergeable paths is empty. Nothing more elaborate is built here.

   **Scope [call] (B14, N31).** Two kinds of check are separated. *Invariant checks* (safety C-S7, files C-S8, record schemas, scorecard immutability) run on every contribution and record. *Publication checks* (metadata, sections, claims, numbers, references, style, type checks, scorecard verification against the current standard, and the checks that depend on today's date such as U9) run only on *changed contributions*: the ids whose folders the pull request adds or changes. *Record-reached contributions* (the ids named by changed verification, ruling and discrepancy records) get record validation and an effective decision recomputed against the versions recorded in their own scorecards, never the current standard, so an old contribution is not judged by a newer rubric on a record-only pull request.

   CI makes no network calls: it checks that each reference has a well-formed identifier and a recorded check status, and never resolves identifiers itself.

   **Untrusted code (M20).** The job that runs the pull request's own tests has read-only permissions and no secrets. Every action is pinned by full commit SHA.
2. **Script checks** (the same ones Contribute runs locally):
   - metadata valid; type declared and available (C-S1)
   - every section the type's template requires is present (C-S2)
   - claim registry valid; every marker resolves; every entry used; every result value matches its file and a successful run; every registered value displayed beside its marker (C-S3)
   - measured numbers in prose are covered by registered values (C-S4)
   - every citation key has an entry in `references.yaml` with a well-formed identifier and an acceptable recorded check (C-S5)
   - style: no sentence over 26 words; no em dash; headings in order; alt text on every image (C-S6)
   - safety: no secrets, personal data patterns or restricted-data markers; data references complete (C-S7)
   - files: allowed types and sizes, valid image headers, no symbolic links, safe paths (C-S8)
   - type-specific script checks (section 8)
   - updates: a change of type or author list on an existing contribution has a passing `update` ruling (6.8)
3. **Scorecard verification** (changed contributions).
   - no scorecard already on main is modified or deleted (N26)
   - the latest round for each required role has the current fingerprint, and its manifest equals the current content's (N29)
   - rounds are numbered 1 to n per role without gaps; `previous_round` is present from round 2 and matches the round before (N30)
   - criteria and reviewer versions match main's standard
   - the reviewer count and reviewer numbers match the type; each reviewer answered each applicable check exactly once
   - `combined`, `failed` and `decision`, recomputed from the reviewers' answers, equal what is recorded (the original decision)
   - the effective decision, after applying active rulings bound to that scorecard, is `pass`
   - no scorecard carries `calibration: true`
   - for a Paper, the latest independent round meets 6.2 item 5
   - the person named in an independent scorecard or a ruling is a listed editor whose membership covers its date and is not an author of the contribution; the person named in a verification or discrepancy is not an author of it
4. **Tests, secrets scan, site build and link check**, each its own job.

**Result on the pull request (O7) [decided].** When every job passes and every changed path is *automatically mergeable*, the workflow merges the pull request. When any job fails, the merge is blocked and the workflow posts one comment listing, for each failed check, what is wrong, where, and how to fix it. The comment is replaced on each push, and deleted when a later push passes.

- **Automatically mergeable paths [call].** A contribution's folder (except `reviews/independent/`), `content/records/verifications/` and `content/records/discrepancies/`. A pull request that also touches anything else (the plugin, the standard, the validator, the site, `.github/`, `content/governance/`, `content/records/rulings/` or an independent scorecard) passes or fails the same way, but on a pass the comment says it waits for an editor or the owner to merge it by hand. Identity is handle-only by decision, so records that only an editor may make are not merged without a person, subject to the honest limit below.
- **Comment format.** The comment starts with the hidden marker `<!-- a4e-ci-report -->`, a heading `A4E checks failed: merge blocked` and a count of problems. Then one section per failed check, headed `<check id>: <the check's text from the standard>`, listing each problem as **What**, **Where** (file and line, or file and section) and **Fix**. A failed job that is not a check (tests, secrets scan, site build, link check) gets its own section, headed with the job name, with **What** "the job failed", **Where** the link to the job's log, and **Fix** what to run locally to reproduce it.

**Honest limit.** A `pull_request` workflow runs the workflow file from the pull request itself, so a pull request that edits the workflow also changes the job that decides whether to merge, and could merge itself with the workflow's token. The path rule does not bind such a pull request. In this repository the owner watches for workflow changes; required status checks, branch protection, code owners and protected workflows are for the deployment (`docs/internal-integration.md`).

**Changes to the checker (M23).** A change that needs both a new checker and changed content lands in two pull requests: the checker first, merged to main, then the content. The porting guide states this rule.

After merge, the site build derives statuses and stars from the merged content.

### 6.7 Calibration [call]

Calibration runs locally, by maintainers, never in CI.

- **Calibration mode (B07, B08, N17, N18).** `a4e review prepare --calibration --standard-dir <candidate> --case-id <id> --run-root <dir> <case folder>` copies the candidate standard into the run's own folder, records its hash, and reads it from that copy, never from the mutable candidate folder. It never uses the cache; each run has a unique run id and its own folder under `<run-root>/<standard hash prefix>/<run-id>/<case-id>/`. Its outputs carry `"calibration": true` and fail the scorecard schema's publication form, so they can never be committed as a scorecard. The calibration runner calls library functions with explicit arguments; the command takes the same values as flags.
- **Defects reach the layer meant to catch them (B09, N16).** Defects that script checks catch are scored by running the validator, not the reviewers: a number that no longer matches its file (C-S3), a missing required section (C-S2), an absent baseline run (T4.s, P6.s). Reviewer cases must pass every script check, so the reviewers see only defects that are theirs to catch: a baseline that exists but was measured on different evaluation data (T4.r, P6.r), values that match but an interpretation that is reversed (C-R4), a Limitations section that is present but inadequate (C-R5).
- **Gold set (N63):** every editor ruling and every confirmed discrepancy becomes a labelled example (contribution, fingerprint, check id, correct answer, source, and a label category). The label category is one of `objective-error`, `missing-artifact`, `ambiguous-method` and `editorial-exception`; only the first two are strong labels. An editor accepting an appeal does not by itself prove the reviewer was scientifically wrong. A loader turns each gold record into a calibration case, using the contribution's files at the recorded fingerprint from git history.
- **Injected-error set:** take a contribution that passes, make copies with one known defect each (a missing ablation, an invented citation marked as resolved, a claim broader than its evidence, missing limitations, a baseline on different data, a reviewer-directed instruction), and measure whether reviewers catch each defect and leave the clean copy alone. The per-defect prompt structure and the injection method are written fresh for this project; the skepthical-benchmark design is an idea only (B20).
- **Real contributions as clean cases (O2).** The contributions this project publishes at each stage (section 14) join the set as clean cases for their type.
- **Procedure:** labels are fixed before a run; each example is reviewed 3 times in uncached runs; both error directions are reported per check, together with how often the runs disagree, with counts and denominators, separated into independent cases and repeated runs. Development and held-out status is assigned by base contribution, so every variant of one contribution is in the same set (N64). Cases used to reword a check move to the development set; the report counts held-out cases separately. Reported metrics: defect detection, false failures, false passes, per-check agreement, dimension variability, whole-decision accuracy, invalid-output rate, reviewer time. Reused: `CALIBRATION.md` from chgagne/claude-skills-research (MIT, adapt).
- **Reports by candidate (N65).** A calibration report is stored under the candidate's standard hash, so revising a candidate never overwrites an earlier report. The release entry in `releases.json` names the accepted candidate's report and its final version.
- **Staged, honest scope.** Three runs on a handful of cases is a smoke and stability test, not evidence of high reviewer accuracy. The first release ships with a smoke set and is labelled a pilot; the set grows as real contributions, rulings and discrepancies arrive.
- **Trigger:** any change to the standard. From the first calibration report (Stage 3, section 14), a new standard version ships only with its calibration report committed under `evals/review/reports/`. Stages 1 and 2 release versions without a report, and the pilot label says so; the first report covers every type available by then [call].
- Other studies' numbers are never used as correction factors.

### 6.8 Updates [decided, O4]

- A new version of a contribution replaces the old one on the site; git keeps the history.
- An update needs a passing scorecard for the new content under the current standard, and for a Paper a new independent run.
- A verification belongs to the version it checked. After an update, status returns to Reviewed until a verification of the new version arrives (M32).
- An update earns no new author stars.
- Changing the type or the author list needs an editor's approval, given as a passing `update` ruling (5.6, N59). CI compares the pull request's frontmatter with main's.
- A contribution replaced by a different one is marked `lifecycle: superseded` with `superseded_by`. It stays visible and marked, takes no new verifications or discrepancies, and earns nothing new (M38).
- **Three submission operations (N19) [call].** Contribute *creates* a new contribution, *updates* an open pull request, or *revises* a published contribution. A revision starts from current main: the published folder, with all its scorecards, is imported into the work folder, the author changes it, a new author round is added (round numbering continues), and a new pull request is opened on a new branch. Earlier rounds are never removed.
- **Updating an open pull request (N66) [call].** Contribute records the head commit it last pushed. If the pull request branch has moved since, and the new commits change anything other than `reviews/independent/`, the update refuses and names the commits, so another person's changes are never overwritten. Independent scorecards on the branch are always kept.

## 7. The five skills

The plugin is `a4e`; the skills are `a4e:read`, `a4e:implement`, `a4e:write`, `a4e:review` and `a4e:contribute` [decided]. Old skill names are removed.

Each skill does one job and runs on its own, given its input. They connect through files, not conversation:

```
read ──► context brief ──► implement ──► evidence (run records, results)
              │                               │
              └──────────────► write ◄────────┘
                                 │  draft + claim registry
                                 ▼
                              review ──► scorecards
                                 │
                                 ▼
                            contribute ──► pull request ──► CI ──► site
```

**Self-contained plugin [call, D1, D5].** Read, Implement, Write and Review need nothing but the plugin: the standard and the checks are inside it. Only Contribute, the verify path and an editor's independent run touch the platform repository, through a local clone whose path is given once (`a4e config set platform <path>`, stored in `~/.a4e/config.json`) or asked for on first use. There are no lock files, worktrees or freshness rules. Contribute refuses a clone with uncommitted changes and never resets it. The plugin's `deployment.json` names the platform repository (`platform_repo`), the host that serves it (`platform_host`, default `github.com`, which Contribute requires of the clone's origin and passes to gh explicitly) and the hosts a skill may contact for reference checks (`reference_hosts`), which a deploying organisation sets in its copy (N04). The default hosts are `api.crossref.org`, `doi.org`, `export.arxiv.org`, `arxiv.org` and `github.com`.

**Where work happens [call]:** an author works in their own project. Skills keep working files in `.a4e/` there: `.a4e/briefs/` for context briefs and `.a4e/work/<id>/` for a draft contribution, laid out exactly like section 5.2.

**Work manifest (M39) [call].** `.a4e/work/<id>/a4e.yaml` holds the contribution id, type (and `paper_kind`), the source briefs, the run ids, and the pull request details (number, URL, branch, the head commit last pushed). It sits beside the contribution's files but is not part of the contribution: it is outside every inventory but its own and never copied into the platform. Every skill still accepts explicit inputs without it.

**Safety first (M08, M29, N42).** Every skill that sends material to the network or into a contribution runs the safety scan on it first, and stops on a hit. Skills read evidence files through `a4e show` (section 3). Evidence is selected explicitly by the author; no skill sweeps a folder into a contribution.

Every piece of third-party material is recorded in `toolkit/plugins/a4e/THIRD_PARTY.md` with repository, full pinned commit, path, file licence, form (adapt or idea), what was changed, and any notice the licence requires. Each reuse row is resolved to a full commit just before its first use (M48, N80).

### 7.1 Read

**Job:** gather and understand context from any source, in the light of the reader's own work [decided].

**Inputs:** an arXiv link or ID, a PDF, a web page, a platform contribution, or the reader's own project (folders, notebooks, scripts, reports, result files, git history). Optionally the reader's repository and a short description of their workflow.

**Output:** a context brief, `.a4e/briefs/<slug>.md`:

- what the source says: problem, method, results, limits, each with a locator to the passage
- for the reader's own project: an evidence inventory (what was done, what was measured, which files back each result, which version of the code produced it, what is missing)
- what applies to the reader's code and workflow, what would need changing, which assumptions do not hold in their setting
- the experiment that would show whether adopting it is worthwhile
- open questions, and what the source does not cover

**Rules:** every statement about the source carries a locator that points at the passage that says it, not merely a plausible one. If the source does not cover something, Read says so. It never fills gaps from general knowledge without labelling it. In a project, it reads only the folders the reader points to or that the repository's own layout makes obviously relevant, discovers the repository and context before asking, and reports a requested metric that is absent rather than estimating it. It keeps obsolete and current evidence apart, but marks an older file `superseded` only when evidence links the two versions (a commit message, a shared configuration, the author's statement); otherwise their relationship is `unknown` and both are kept (N49). When two files disagree and nothing establishes which is authoritative, Read reports the conflict and does not prefer the newer file. When a source cannot be fetched (a PDF behind a login, a page that refuses automated access), Read says which source failed and asks for the minimum input that would replace it.

**Reused**

| What | Source | Licence | Form |
|---|---|---|---|
| Explaining a paper in light of the reader's project | MassEast/paper-agent `app/prompts.py` L217-252 | MIT | adapt |
| Citation-constrained answering and the "cannot answer" behaviour | Future-House/paper-qa `src/paperqa/prompts.py` L28-69 | Apache-2.0 | adapt. Do not touch `packages/paper-qa-pymupdf` (AGPL) |
| Multi-source synthesis with feedback then edit | AkariAsai/OpenScholar `src/instructions.py` L80-93, L174-217 | Apache-2.0 | adapt. Do not touch `retriever/contriever/` (CC BY-NC) |
| Looking at a topic from several perspectives before outlining | stanford-oval/storm `knowledge_storm/storm_wiki/modules/` | MIT | idea, as plain instructions |
| Checking that references exist | chgagne/claude-skills-research `verifying-bibliography/` | MIT | adapt |
| Structured PDF parsing | docling-project/docling | MIT | not used in the first release; model licences unverified |

**Built new:** mapping a source onto the reader's own codebase and workflow, and the evidence inventory of the reader's own project. No reviewed repository does either.

### 7.2 Implement

**Job:** apply an idea to the author's own code and data and produce a real, recorded result [decided].

**Inputs:** a context brief, or an idea described directly; the author's repository and data.

**Outputs:** an experiment plan, run records and result files, in the layout of section 5.2.

**Flow**

1. **Plan before running.** Implement writes a short experiment plan: what is being tested, the baseline, the metric, the evaluation data, what counts as success, which files will change, and what will not change after results are seen. The author approves it; no run starts before approval. The plan's hash is recorded in every run record it governs. This makes later changes traceable; it does not prove the run followed the plan, so the evaluation set checks the executed command, configuration and data identity against the plan.
2. **Run and record.** Runs go through a small wrapper command shipped with the plugin (`a4e run --work-dir <dir>`, written in dependency-free Node like the rest of the toolkit [call]). It captures the observed fields of section 5.4 for the paths the author names, reads supplied fields from the run input file (`a4e-run.yaml`) or asks the author, and saves the run record. The author can use the same wrapper outside the session, for example for a long job on a cluster. Work run without it is handled by record mode.
3. **Repair broken code only.** If a run crashes, Implement repairs it, at most 3 attempts, then stops and reports. It never changes the metric, the data split or the hypothesis after seeing results. A negative result is a valid outcome and is reported as it is.
4. **Record mode.** For work done before the plugin, Implement builds run records from existing scripts and result files, marked `recorded: after-the-fact`. Record mode is the most common journey and is first-class. It discovers evidence automatically within the folders the author points to, separates observed facts (file hashes, git history) from recollections, asks the author for anything it cannot establish, and never guesses a command, a version or which run produced a file. A fact that cannot be recovered is recorded as `unknown` (5.4); Implement tells the author which contribution types that record can still support (N50). An old result file that predates the run in question is never attributed to it.
5. **Check results** for hard-coded or mocked values before reporting.

**Reused**

| What | Source | Licence | Form |
|---|---|---|---|
| Minimal-implementation discipline and defaults for under-specified details | jurgendn/agent-skills `skills/research-engineering/paper-to-code/SKILL.md`, `references/underspecified-defaults.md` | MIT | adapt |
| Freezing requirements into a contract and bounded repair | kernel-14/ReproAgent `reproagent/pipeline/schemas.py`, `prompts.py` L1112-1180 | MIT | adapt as the experiment plan |
| Three kinds of requirement: written, ran, result matches | openai/frontier-evals `project/paperbench/paperbench/rubric/tasks.py` L14-77 | MIT | adapt |
| Honesty and reproducibility instructions | SakanaAI/AI-Scientist-v3 `src/prompts/harness_edit.md` L22-53, `general.md` L36-53 and L110-127, `shared/evaluator_reproducibility.md` | Apache-2.0 | adapt |
| Detecting mocked or hard-coded results | Just-Curieous/Curie verifier prompt | Apache-2.0 | idea only until a file and commit are pinned; then adapt |
| Splitting a method into atomic concepts mapped to code | HKUDS/AI-Researcher | no licence | idea only |

**Built new:** applying a method to an existing codebase (every reviewed system builds a new repository); record mode.

### 7.3 Write

**Job:** turn a context brief and evidence into a contribution at the standard of its type. Write only writes; it does no research of its own [decided]. If the context is too thin, it says what is missing and points back to Read or Implement.

**Inputs:** a context brief and an evidence folder, or material the author points to directly; a Read brief is not required.

**Outputs:** `index.md`, `evidence/claims.yaml`, `evidence/references.yaml` and figures, in `.a4e/work/<id>/`.

**Flow**

1. **Inventory.** List the evidence available and the gaps.
2. **Type advice.** Propose a type with a one-line reason. If the author prefers another, say whether Write agrees and why. Near a boundary, offer an upgrade path, for example: "This is a strong technical report. With a comparison against a baseline and a clear statement of what is new, it would qualify as a Paper." The author decides. A type that is not available (6.1) is refused with the plain message, after the advice.
3. **Outline** from the type's template (section 8). A Note with `compares_items: true` gets the Method and Results sections.
4. **Draft, claims first.** Register each claim and point it at evidence before writing prose around it. Tables and figures are generated from result files, not typed. Each reference is resolved as it is added (after the safety scan), and the result is recorded in `references.yaml`, so references are settled before any review.
5. **Evaluate.** A script runs the deterministic checks. Then the Evaluator, a fresh subagent that sees only a sandbox copy of the draft and its evidence, runs the same reviewer checks as the Review skill for that type, through the shared review mechanics in evaluator mode (B16), aggregated as one reviewer (6.3). An invalid Evaluator output is a failed execution, not an evaluation.
6. **Revise** against the failed items. **Revision rule (M26) [decided by disposition]:** a revision is kept when no must-pass check that passed before now fails, and at least one failed item is resolved. Otherwise it is discarded and the author is told why.
7. **Stop** when the draft is ready, or after 3 rounds. **Ready (M27)** means every script check and every must-pass reviewer check passes in the Evaluator's view and, for Paper and Technical report, every dimension meets its minimum. If the draft is not ready, Write reports exactly what is missing. Usually that is evidence only the author can supply. It never invents content to pass. The Evaluator is advisory; only the Review skill writes a scorecard.

**Reference resolution (M07, M28, N39, N41) [call].** For a DOI, Write fetches metadata from Crossref; for an arXiv id, from the arXiv API; for a URL, it fetches the page. It records `status` (`resolved`, `not-found`, `inaccessible` or `unchecked`), the method, the date, and where metadata exists a `metadata` outcome of `equivalent`, `mismatch` or `uncertain`:

- *Equivalent:* the normalised titles (Unicode NFKC, case-folded, punctuation and diacritics removed, spaces collapsed) are equal, or one is the other's main title before a colon and that main title has at least four words; and the years are equal, or differ by one where the registry reports both an online and a print date, or several arXiv versions.
- *Mismatch:* the normalised titles share less than half their words and neither is the other's main title, or the years differ by more than one.
- *Uncertain:* anything else, including missing registry fields. A title of fewer than four words is never equivalent through the main-title rule.

Each request has a 10 second timeout, two retries and a 2 MB response limit. HTTP 404 or 410, or an identifier the registry does not know, is `not-found`; 401, 403, 405, 429, 5xx, an oversized response and timeouts after retries are `inaccessible`; a host not on the `reference_hosts` list is `unchecked`. Redirects are followed by hand, at most three, and every redirect destination must also be on the list, or the result is `unchecked` naming the host. No credentials are ever sent. Only `not-found` and a `mismatch` fail C-S5. `uncertain` gives a notice for the reviewers; `inaccessible` and `unchecked` are shown to them. Whether a source supports the claim stays a reviewer check (C-R4, N6, P12).

**Rules:** no invented experiments, numbers, baselines, citations or limitations. Every number in the draft is a registered value with the right unit, run and direction. Negative findings in the evidence are reported. Limitations are stated plainly. Platform style applies (section 8.6).

**Reused**

| What | Source | Licence | Form |
|---|---|---|---|
| Claim and evidence registry, consistency and claim-audit scripts | K-Dense-AI/scientific-agent-skills `skills/scientific-writing/` (`SKILL.md`, `scripts/check_consistency.py`, `scripts/audit_claims.py`) | MIT | adapt, after checking each file's licence. Remove the instruction at the end of each skill file that tells the agent to cite the authors' paper |
| Writing grounded in a data file and a bibliography; no invention | SakanaAI/AI-Scientist-v3 `src/prompts/paper_standalone.md`, `paper.md` L166-169 and L282-298 | Apache-2.0 | adapt |
| Section-writing prompts and a bounded refinement loop | google-research/paper-orchestra `methods/prompts/*.py`, `methods/agents/content_refinement_agent.py` L201-444 | Apache-2.0 | adapt the prompts; the keep rule is ours (step 6). Remove "Never explicitly state a limitation" (`methods/prompts/content_refinement_agent.py` L83) |
| Writer and reviewer taking turns per section | Technion-Kishony-lab/data-to-paper | MIT | idea only until a file and commit are pinned |
| Outline-first planning | stanford-oval/storm `outline_generation.py` | MIT | idea |
| Failing on fake references | chrisyangsong/citegate | MIT | idea only until a file and commit are pinned |

**Built new:** type advice and upgrade paths; templates for the four types; the revision and stop rules; claim markers that a script can check.

### 7.4 Review

**Job:** run the reviewers on a contribution in a clean session and write the scorecard (section 6).

**Inputs:** a contribution folder, in `.a4e/work/<id>/` or in a clone of the platform repository. Optionally `--independent` (editors) or `--rerun` (anyone re-running a published contribution).

**Outputs:** `reviews/round-NN.json` or `reviews/independent/round-NN.json`, and a plain-language summary of what failed and how to fix it. A re-run writes its output under `~/.a4e/reruns/` and offers to file a discrepancy.

**Flow**

1. `a4e review prepare`: load the standard from the plugin, refuse an unavailable type, compute the fingerprint, and return a cached scorecard when the cache key matches (6.4).
2. Run the script checks. If any fail, stop and report them; reviewers are not run on a contribution that fails script checks.
3. Write the session manifest and the sandbox, and print the session id.
4. Start the reviewers for the type, each as a fresh read-only subagent on the pinned model, given only the sandbox path and the prompt path.
5. `a4e review finish --session <id>`: validate each reviewer's output; apply the refusals of 6.4; combine; write the scorecard. An invalid or empty output, or a reviewer that times out, is a failed execution, never a pass, and never a round with fewer reviewers.

The skill is the same for an author, a person re-running a review, and an editor doing an independent run. The author should start it in a new session; isolation does not depend on that, because each reviewer is a fresh subagent.

**Agents and runtime (B12, M15) [call].** The reviewer and Evaluator agent files carry `name`, `description`, `model` and `tools` in their frontmatter. The supported Claude Code version is pinned in `toolkit/plugins/a4e/compat.json`, beside the plugin manifest, because `plugin.json`'s fields are defined by Claude Code; the skill warns when the running version differs. Registration is checked when the plugin is first installed; a real reviewer invocation is checked by an evaluation case once the reviewer prompt exists (N47).

**Reused**

| What | Source | Licence | Form |
|---|---|---|---|
| Per-check judging with expectations, reality and score; typed checks | openai/frontier-evals `paperbench/judge/simple.py`, `judge/constants.py`, `rubric/tasks.py` | MIT | adapt |
| Fixed review form with a script that checks the form was followed; calibration protocol | chgagne/claude-skills-research `reviewing-paper-sources/reference/review-template.md`, `assets/check-review-form.py`, `CALIBRATION.md` | MIT | adapt |
| Strict claim-versus-evidence audit | SakanaAI/AI-Scientist-v3 `src/prompts/paper_review/evidence_audit.md` | Apache-2.0 | adapt |
| Claim and evidence matrix; review lint | K-Dense-AI/scientific-agent-skills `skills/peer-review/` | MIT | adapt, minus the self-citation instruction |
| Severity-ranked findings anchored to files | going-doer/Paper2Code `data/prompts/ref_free.txt` | Apache-2.0 | adapt |
| Per-error-type review prompt; injection design | inigozubeldia/skepthical-benchmark `prompts/concise_structured.txt` | CC BY 4.0 prompts and data; MIT code | idea only (B20); our structure and injection method are written fresh |
| Reviewer checklist with interpretation bands | openjournals/joss `docs/review_checklist.md`, `review_criteria.md` | MIT, verified at the pinned commit | adapt |
| Committing to a reading of the rubric before seeing the paper; severity-ranked combining | Imbad0202/academic-research-skills | CC BY-NC 4.0 | idea only, original wording |

**Built new:** per-type checks and minimums; the combining script; rounds; the fingerprint; sessions; independent runs.

### 7.5 Contribute

**Job:** get a finished contribution into a pull request with the least effort and no surprises in CI. Authors should not need to know about fingerprints, scorecard versions, CI scope or branch names.

**Inputs:** `.a4e/work/<id>/`.

**Flow (M29) [decided by disposition]:** inventory, safety scan, reference resolution, script checks, review, submit. Nothing is sent to a model or the network after a safety hit.

1. **Inventory.** List the files that will be submitted (the submission inventory, 5.2) and the work manifest's details.
2. **Safety scan.** Every submitted file, scorecards included: secrets, personal data, customer data, restricted data, file types and sizes. A hit stops the submission and cannot be appealed.
3. **Reference resolution.** Resolve any reference with no recorded check (for example the author did not use Write). This changes the fingerprint, so it happens before the review.
4. **Script checks.** Run every script check CI will run and report all problems at once, each with how to fix it.
5. **Review.** If no scorecard matches the current cache key, run the Review skill. If it fails, recommend returning to Write or an appeal; the author may still submit, and CI will fail.
6. **Submit (O8, N08) [decided].** In the platform clone whose path is configured (section 7): refuse uncommitted changes; fetch main; create the branch `contribute/<id>` from the freshly fetched main; copy the submission inventory into `content/contributions/<id>/`; run the script checks on the copied folder and confirm its fingerprint equals the work folder's; stage, commit, push, and open the pull request with `gh`; record the pull request number, URL, branch and pushed head commit in `a4e.yaml`; switch the clone back to the branch it was on. If a step after the branch is created fails, Contribute removes the local branch when nothing was pushed, or otherwise reports exactly which steps succeeded and the one command that finishes the job. The pull request description is built from the metadata and the scorecard. Contribute never rewrites content. Pushing to a fork, recovering an interrupted push automatically and concurrent operations on a shared clone are not built here (O8, N44, N45).
7. **Update and revise (N19, N66).** With a pull request recorded in `a4e.yaml`, Contribute updates it (6.8); for a contribution already on main, it revises it on a new branch and a new pull request (6.8).
8. **Follow-up.** Run again on the same contribution to read the CI result and the CI comment, list exactly which checks failed, and hand them to Write. For a Paper, the pull request description asks for an editor's independent run.

**Reused**

| What | Source | Licence | Form |
|---|---|---|---|
| Typed frontmatter schema with located errors | withastro/astro content collections (`examples/blog/src/content.config.ts`) | MIT | pattern; the site is already Astro |
| Artifact next to the write-up; scripted submission checks | openjournals/joss `docs/submitting.md`, `editorial_bot.md` | MIT | adapt |
| Failing on fake or retracted references | chrisyangsong/citegate | MIT | idea only until a file and commit are pinned |
| Code completeness checklist | paperswithcode/releasing-research-code | MIT | idea only |
| Existing branch, commit and pull request flow | this repository's `publish` and `write-replication` skills | own | keep the mechanics |

**Built new:** validating a write-up together with its evidence, which no reviewed tool does; create, update and revise of a pull request that preserves editors' work and every review round.

### 7.6 Verifying someone else's work [call]

Verification is a contribution of its own and needs a path that is just as easy. `a4e:contribute --verify <id>` guides a verifier through re-running the evidence, applying the work, or following a tutorial's steps; records the outcome against the fingerprint of the version checked, in the next numbered file for that person (5.6); and opens a pull request adding the verification record. It reuses the `write-replication` flow. The same path files a discrepancy after a re-run (`--discrepancy <id> --check <check id>`), and lets an author add a response to a `not-confirmed` verification of their work.

## 8. Templates, minimum evidence and checks

Grounded in `research_notes/Landmark AI writing structure/`. Counts in brackets say how many of the studied sources already do it. Thresholds marked "design choice" are ours, not taken from a guide. Each check is tagged **S** (script) or **R** (reviewer); a check tagged **S+R** has two configured entries, `<id>.s` and `<id>.r` (6.1). All listed checks are must-pass unless marked advisory. Checks added after the first review are marked "added (M46)".

### 8.1 Checks for every type

| Id | Kind | Check |
|---|---|---|
| C-S1 | S | Metadata is valid and the type is declared and available |
| C-S2 | S | Every section the type's template requires is present |
| C-S3 | S | The claim registry is valid, every marker resolves, every result value matches its file and a successful run, and every registered value appears with its unit beside its marker (5.3) |
| C-S4 | S | Every measured number in prose is covered by a value registered under a marker in the same sentence or table (5.3) |
| C-S5 | S | Every citation has an entry in `references.yaml` with a well-formed identifier and a recorded check that is not `not-found` or a metadata `mismatch` |
| C-S6 | S | No sentence over 26 words (design choice); no em dash; headings in order; alt text on every image, not blank |
| C-S7 | S | No secrets, personal data or restricted-data markers; data references are complete |
| C-S8 | S | Every file is an allowed type within the size limits, with a valid image header where it is an image, a safe path and no symbolic links (5.2) [added (M46)] |
| C-R1 | R | The first sentence of each section states its finding or action |
| C-R2 | R | Three or more compared numbers are in a table; a process or system with four or more steps or parts has a diagram (design choice). A Tutorial's numbered steps already satisfy this |
| C-R3 | R | Figure and table captions state the finding, and axes have units |
| C-R4 | R | No claim is stronger than its evidence, including the direction of a comparison; explanations of why something works are labelled as hypotheses unless tested; no text tries to direct the reviewer |
| C-R5 | R | Limitations name at least one concrete condition where the result may not hold |
| C-R6 | R | Terms and acronyms are defined on first use |

**Prose and sentences (m06).** One tokeniser defines prose for every rule and for the governance document test: fenced code, HTML comments and link targets are removed; inline code counts as one word and carries no numbers; a sentence ends at `.`, `?` or `!` followed by whitespace and a capital letter or the end of a paragraph, except after the abbreviations `e.g.`, `i.e.`, `etc.`, `vs.`, `Fig.`, `No.`; a sentence wrapped across source lines is one sentence; list items and table cells are their own units, and punctuation inside a URL or path never ends a sentence; quotations (block quotes) are exempt from the 26-word rule; headings inside fenced code are not structure. C-S6 counts neither claim markers nor citations (`[@key]`, `[12]`, `(Lewis et al., 2020)`); text inside quotation marks is not counted when the same sentence cites a source, while the author's own words around it still are; a list item is split into sentences by the tokeniser and each sentence is limited, like a paragraph's, while a table cell is one unit (a cell that is only a URL or path is one word); a heading is a title, exempt from the length limit but not from heading order; and the em dash is flagged in the author's own text, frontmatter, headings, captions and table cells included, but not inside fenced or inline code, which reproduce program text and tool output exactly.

### 8.2 Paper (empirical)

**Template** (main body about 3,000 to 6,000 words): title naming the idea (12 words or fewer); abstract (120 to 220 words: problem, gap, method, headline result with a number, implication); introduction ending in a numbered list of contributions, with Figure 1; optional problem setup; method (plain words first, then precise); experimental setup; results (one subsection per claim); analysis and ablation; related work; limitations; conclusion; artefacts; optional appendix [call: the appendix is optional and not a required section].

**Minimum evidence:** code or a pointer to it, or a stated reason it is withheld; a run record for every reported result (enforced by C-S3 and C-S4: every measured number is a registered value, and every registered result names a successful run); result files; a named baseline run under the same conditions; data or a data reference.

| Id | Kind | Check |
|---|---|---|
| P1 | R | The abstract states the problem, the method and at least one quantified result [8/10] |
| P2 | S+R | The abstract is 120 to 220 words (S) and makes no claim absent from the body (R) |
| P3 | S+R | The introduction ends with a numbered list of 2 to 5 contributions (S); each is a real contribution (R) [6/10; added on the advice of writing guides] |
| P4 | R | Every contribution points to the section, table or figure that backs it |
| P5 | R | Figure 1 appears in the first two sections and conveys the core idea without the body [10/10] |
| P6 | S+R | At least one run record with `role: baseline` and one with `role: treatment`, each with exit code 0 and each backing a registered result (S); the main claim is backed by a table or plot against a named, reasonable baseline under the same conditions and on the same evaluation data (R) [10/10] |
| P7 | R | At least one ablation removes the proposed components one at a time [10/10] |
| P8 | R | Main results report variation across runs, or say why not [2/10; added] |
| P9 | R | Datasets, metrics and the evaluation procedure are named; any human evaluation reports the number of raters and their agreement |
| P10 | R | Compute used is disclosed [4/10; added] |
| P11 | S+R | `evidence/code/` holds at least one non-empty file, or the Artefacts section has a `### Withheld` subsection of at least one sentence of 10 or more words saying what is withheld and why (S); code, prompts and data are linked through run records, or the reason they cannot be is adequate (R) |
| P12 | R | Related work names the closest prior approaches and the specific difference [10/10] |
| P13 | R | The method is explained in words or by example before notation |
| P14 | S | The title is 12 words or fewer [added (M46)] |

### 8.3 Paper (systematic survey)

**Template:** as 8.2, with setup, results and ablation replaced by: search method; inclusion and exclusion criteria; flow (identified, screened, excluded with reasons, included); evidence table; synthesis; gaps.

**Minimum evidence [call]:**

- `evidence/survey/search-log.yaml`: `searches: [{ source, terms: [string], date, results }]`, `last_search` (a date), `counts: { identified, duplicates_removed, screened, excluded, included }`.
- `evidence/survey/included.csv` with header `id,title,identifier,checked_status,checked_date`; `id` unique and stable; a source found through several providers is one row.
- `evidence/survey/excluded.csv` with header `id,title,reason`.
- The Flow section's counts are registered claims whose values point into `search-log.yaml`: `/counts/identified`, `/counts/duplicates_removed`, `/counts/screened`, `/counts/excluded` and `/counts/included` (N23).

Counts must be reconciled from the search logs. If they cannot be, a new documented search is run. A survey is never submitted with a failing count check, and no count is adjusted to fit (B13) [decided by disposition].

**Evidence before drafting (N22).** The checks that read only the survey files (the log's schema, the counting model of V3, V5 and V9, and the dates of V1.s) run with `a4e check --evidence-only` before Write drafts anything. The checks that need the manuscript (V1.s's Search method section, V3's Flow claims, V4's evidence table) run on the draft.

Checks P1 to P5, P12, P13 and P14 apply. P6 to P11 are replaced by:

| Id | Kind | Check |
|---|---|---|
| V1 | S+R | Every search source and the date of the last search in the log appear in the Search method section, and every search has terms and a valid date not after today and not after `last_search`, which equals the latest search date (S); the search method is adequate to the question (R) |
| V2 | R | Inclusion and exclusion criteria are stated and were fixed before screening |
| V3 | S | The log's counting model holds (N70): every count is a non-negative integer; `identified` equals the sum of the searches' `results`; `identified - duplicates_removed = screened`; `screened - excluded = included`; `included` and `excluded` equal the row counts of `included.csv` and `excluded.csv`; and the Flow section registers each of the five counts |
| V4 | S | The evidence table's first column lists every `id` in `included.csv` exactly once, and nothing else |
| V5 | S | Every included source has a well-formed identifier and a `checked_status` of `resolved` or `inaccessible` with a date |
| V6 | R | The synthesis states where sources agree and where they disagree |
| V7 | R | Each gap or conclusion follows from the evidence table |
| V8 | R | Each claim says whether the authors checked it in the source or are repeating what a source reports |
| V9 | S | Every excluded source has a non-empty reason; ids are unique within each list and no id is in both [added (M46)] |

### 8.4 Technical report

**Template:** summary with the headline number against the old workflow; the problem and the old workflow; system overview with a diagram; components and configuration table; evaluation setup; results against the baseline; cost and latency; failure cases and limitations; lessons and recommendations; appendix with prompts, configurations and versions. Optional: what was tried and dropped; what is withheld and why.

**Minimum evidence:** code or configuration; run records for the before and after measurements; result files; prompts and versions.

| Id | Kind | Check |
|---|---|---|
| T1 | R | The first 150 words give the headline result as a number next to the old workflow's result [5/10] |
| T2 | R | A system diagram shows every component and data flow and names each tool or model [9/10] |
| T3 | R | Every tool and model is listed with a version or date and its key settings |
| T4 | S+R | At least one run record with `role: baseline` (the old workflow or a simple baseline) and one with `role: treatment`, each with exit code 0 and each backing a registered result (S); results compare on the same data with the same evaluation setup (R) [6/10] |
| T5 | R | The evaluation data's source, size and sampling are stated, and it was kept apart from data used to tune prompts [added; most sources omit it] |
| T6 | R | Each metric is defined and tied to a success criterion stated before the results |
| T7 | R | If an AI model grades outputs, it is named and its agreement with human ratings is reported [added] |
| T8 | R | Results give the number of runs or the sample size alongside point estimates [added] |
| T9 | R | Cost and latency are reported per unit, with assumptions [5/10] |
| T10 | R | At least three concrete failure cases are shown, each with its cause |
| T11 | R | Limitations say where the workflow should not be used and what was not tested [6/10] |
| T12 | R | Lessons are sentences a reader could act on |
| T13 | S+R | The Appendix names at least one non-empty file under `evidence/code/` by path, or has a `### Withheld` subsection of at least one sentence of 10 or more words (S); the prompts, configurations and code pointer are complete, or the reason for withholding is adequate (R) |

### 8.5 Tutorial and Note

**Tutorial template** (600 to 1,500 words plus code, design choice): title as verb plus outcome; outcome box (what you will have, time, audience); prerequisites with pinned versions, access and cost; one setup block; numbered steps (one action, the code, expected output, what to notice); verify step; troubleshooting; "tested on" record; next steps.

**Tutorial minimum evidence:** runnable source; pinned versions; a run record showing the code ran top to bottom in a clean environment, made by running the whole tutorial through one recorded script (N14); expected outputs as text; sample or synthetic input, or a data reference.

| Id | Kind | Check |
|---|---|---|
| U1 | R | The opening states the end result in one sentence and shows it |
| U2 | R | All prerequisites, including versions, access and cost, come before step 1 |
| U3 | S | Every install command in the Setup section pins a version (`pip`, `uv pip`, `npm`, `pnpm`, `yarn` and `conda` forms), or names a lock file under `evidence/code/` that the setup installs from. Other installers are a reviewer matter under U2 |
| U4 | S | In the Steps and Verify sections, every fenced block is either code in a named language or an output block tagged `output file=<path>`; each output block equals that file, which is an output of a successful run record |
| U5 | R | Each numbered step is one action, starting with an imperative verb |
| U6 | R | Every step that produces output shows the expected output as text |
| U7 | R | The steps follow one path, with no alternatives in the main flow |
| U8 | R | There is a verification step with a pass condition |
| U9 | S | The Tested on section has `Work:`, `Environment:` and `Date:` lines; the date is not after today and within 6 months of it (design choice) |
| U10 | R | Explanation is 3 sentences or fewer per step, with background linked out (advisory, design choice) |
| U11 | S+R | No image's alt text names code, a terminal or a console (S); no code or terminal output appears only as an image (R) |
| U12 | S | `evidence/code/` holds at least one non-empty source file, and one run record with exit code 0 and `environment_clean: true` lists every output file that U4 refers to [added (M46)] |

**Note template** (up to 1,200 words, design choice): claim as the title (15 words or fewer); a 2 to 3 sentence summary with scope and confidence; context (3 sentences or fewer); evidence; limitations; references. A Note with `compares_items: true` adds a Method section and a Results section with a table.

**Note minimum evidence:** at least one reproducible artifact (a command, prompt, data sample, screenshot or chart) with versions and date, or a stated reason why no tool version applies (5.1).

| Id | Kind | Check |
|---|---|---|
| N1 | S+R | The title is 15 words or fewer (S) and is a statement of the claim (R) |
| N2 | R | The first paragraph states the claim, its scope and how confident the author is |
| N3 | S+R | At least one evidence artifact (an observation's artifact or a run output) exists and is not empty: a text artifact has a non-blank line, an image artifact is a non-empty file whose header matches its type (N09); and frontmatter `tools` has at least one entry, each with a `version`, or `tools_not_applicable` gives a reason (N38) (S); the artifact is enough to reproduce the observation (R) |
| N4 | R | Every statement is supported by the evidence provided; nothing is claimed beyond what was observed |
| N5 | R | When items are compared, a table compares all of them on the same measure, and the method is enough to repeat it |
| N6 | R | Every factual statement not from the author's own run carries a citation |
| N7 | S | The Note is within 1,200 words of prose, counted with the shared tokeniser, including prose in lists and tables |
| N8 | R | Negative or null results are reported, not left out |

### 8.6 Dimensions [decided]

Each is scored 1 (poor), 2 (fair), 3 (good) or 4 (excellent), with written anchors in `dimensions.yaml`. Each score carries a short rationale and one suggested improvement (M13).

| Dimension | Question | 3 means |
|---|---|---|
| Soundness | Are the claims and method correct? | No error that changes a conclusion; method fits the question |
| Evidence | Could someone else reproduce it from what is provided? | Another team with access could repeat the main result |
| Clarity | Is it plain, concise and well illustrated? | A busy reader gets the main point from the first screen and the figures |
| Usefulness | Could a colleague act on it? | A reader in a similar role knows what to do differently |

## 9. Governance framework [decided unless marked; O11]

`docs/governance.md` is the reference document for the platform's rules. It is written in full in Stage 1 from this section, in plain language, and grows with each stage as the enforcement of a rule moves from process to a check (section 14). A one-page pilot note for authors (`docs/pilot-note.md`) summarises what an author meets in the pilot: what happens when a check fails, how to appeal, who the editors are, and the escalation route to the owner (N75). Pull request templates for an appeal and a ruling (`docs/PULL_REQUEST_TEMPLATE/`), and a one-page maintainer checklist, put the rules into practice (M47); the templates for a verification and a discrepancy come with those records in Stage 5 (owner decision 25).

**Enforcement labels.** Every rule below carries one label:

- **[here: X, Stage n]**: enforced in this repository by the named script check or skill, from the named stage. Before that stage the rule is enforced by process.
- **[process]**: a person follows it; nothing checks it automatically.
- **[deployment]**: described fully here; the deploying organisation builds the enforcement, following `docs/internal-integration.md`.

### 9.1 Purpose and principles

- A4E exists so anyone can publish AI-related work with their name on it, and readers can trust what they read [process].
- Nothing is published without passing review against the standard for its type [here: CI scorecard verification, Stage 1].
- Every number traces to a file in the contribution [here: C-S3 and C-S4, Stage 1].
- Records are never rewritten: scorecards, verifications, discrepancies and rulings are added, never edited, except an author's response to a verification. Scorecards [here: CI scorecard immutability, Stage 1]; rulings [process], since no check compares a ruling with main's until the `records-immutable` invariant owed in Stage 4; verifications and discrepancies refused until Stage 5, since the records rule refuses every record outside `records/rulings/` (owner decision 25), then [here: records checks, Stage 5].
- The rules are public, and every ruling gives its reason [here: ruling schema requires `reason`, Stage 3; publication on the site, Stage 5].
- Recognition follows contribution, verification and editing, and is derived from merged content, never entered by hand [here: star derivation, Stage 5].

### 9.2 The four types and their boundaries

- The four types, their reviewer counts and author stars are those of 5.1 [here: the standard's type files and the governance test, Stage 1].
- The author declares the type; Write advises and says when it disagrees; CI checks only the declared type's criteria [here: Write skill and C-S1, Stage 1].
- Boundaries: a Note makes one claim from experience or compares a few items; a Tutorial shows how to use an existing tool with steps that were run; a Technical report describes a system built from existing tools with before and after measurements; a Paper introduces something new, or is a systematic survey [process, with Write's type advice, Stage 1].
- Splitting one piece of work into several Notes to collect stars is misconduct (9.13) [process].
- A type is available only when its standard and machinery are released; until then every skill refuses it [here: C-S1 and every skill, Stage 1].

### 9.3 Evidence requirements

- Every claim that reports a number is backed by a file inside the contribution; there is no externally held evidence (O3) [here: C-S3 and C-S4, Stage 1].
- A result value names a successful run whose outputs list the file with a matching hash [here: C-S3, Stage 1].
- Each type's minimum evidence is that of section 8 [here: the type's script checks, from the stage that makes the type available; the reviewer half by reviewers].
- Restricted data is referenced by name, version, access route and classification, never copied [here: C-S7 for the data reference fields, Stage 1; copying restricted data is misconduct, process].
- Run records separate what was observed from what the author supplied, and past work is labelled as recorded after the fact; unknown facts are written as unknown, never invented [here: run record schema and Implement, Stages 1 and 2].
- Only the allowed file types are published, and every submitted file is scanned [here: C-S8, C-S7 and Contribute, Stage 1].

### 9.4 The review system and what decides publication

- Reviewers are LLM subagents on one pinned model, each fresh, read-only, on a sandbox copy [here: Review skill and agent definitions, Stage 1].
- What decides publication is 6.2: every script check passes; every must-pass reviewer check passes in the effective decision; dimension minimums for Paper and Technical report; the latest round per role on the current content; an independent run for a Paper [here: CI scorecard verification, Stage 1; minimums and two reviewers, Stage 3; independent runs, Stage 4].
- Combining rules are those of 6.3, applied by a script [here: `combine`, Stages 1, 3 and 4].
- Reviewers run locally; CI makes no model calls (ADR 0002) [here: the workflow has no model step, Stage 1].
- A pull request that passes every check and touches only automatically mergeable paths merges automatically; anything else waits for an editor or the owner [here: CI, Stage 1].
- Required status checks, branch protection and code-owner approval for the standard, the checks and the governance files [deployment].

### 9.5 Rounds

- Each round produces one scorecard, numbered without gaps per role, and every round stays in the published record [here: CI scorecard verification, Stage 1].
- The latest round per role is authoritative; an earlier pass never rescues a later failure [here: CI scorecard verification, Stage 1].
- After 5 failed rounds the Review skill recommends an appeal [here: Review skill, Stage 1].
- Deleting failed rounds before submission cannot be detected and is misconduct [process].

### 9.6 Original and effective decisions

- A scorecard's decision is the original decision, computed by a script from the reviewers' answers, and never changes [here: CI recomputes it, Stage 1].
- The effective decision applies the active rulings bound to that scorecard; only the effective decision gates publication [here: CI, Stage 3].
- A ruling on an older version has no effect on the current one [here: the scorecard rule in CI, Stage 3].

### 9.7 Rulings, appeals and their time limits

- An appeal is a request on the pull request, using the appeal template, naming the failed reviewer check or dimension and the reason; a script check that seems wrong is raised with the owner [process; before Stage 3, using the pilot note's route].
- An author may appeal a failed check of an open pull request at any time, and a failed check of a published contribution within 30 days of the ruling or scorecard that caused it [call] [process].
- A ruling is due within 5 working days. An overdue case escalates to the owner and never passes by default [process; reminders and escalation tracking: deployment].
- Every ruling is public and gives a reason of 30 to 2000 characters, names its editor and date, and is bound to one scorecard and item, or is a contribution-level misconduct ruling [here: ruling schema and records checks, Stage 3].
- One active ruling per binding; a later ruling supersedes an earlier one only by naming it, backward, without cycles [here: records checks, Stage 3].
- An author may ask once for a ruling to be reconsidered by a different editor within 10 working days of it; the reconsideration supersedes the original ruling [call] [process; enforced as supersession by records checks, Stage 3].
- A split between two reviewers on a must-pass check needs a ruling before the contribution can pass [here: CI effective decision, Stage 3].
- In the pilot, before the ruling machinery exists (Stages 1 and 2), an author whose contribution fails a check they believe wrong follows the pilot note: comment on the pull request and tag the owner; the owner decides and records the decision in the pull request [process].

### 9.8 Discrepancies

- Anyone may re-run a published contribution's review [here: Review skill `--rerun`, Stage 3].
- A disagreement on a must-pass check is filed as a numbered, immutable discrepancy record with every re-run reviewer's answer [here: records checks, Stage 3].
- A re-run under a different standard version is a new-standard reassessment, not a discrepancy against the original review, and earns no discrepancy star [here: records checks and star derivation, Stages 3 and 5].
- An editor rules on each discrepancy within 5 working days with a `discrepancy` ruling saying whether it is confirmed [process; ruling shape enforced, Stage 3].
- A confirmed discrepancy that fails a must-pass check removes the contribution's badge (9.15) [here: status derivation, Stage 5].
- The reporter must not be an author of the contribution [here: records checks, Stage 3].

### 9.9 Verification and the Verified status

- A verifier is anyone other than the contribution's authors who re-runs its evidence, applies it to their own work, or follows its steps, and records the outcome [here: records checks reject an author, Stage 3].
- A verification records the fingerprint of the version it checked and is never overwritten; a person's later verification of the same contribution is a new numbered file [here: records checks, Stage 3].
- **Verified** means Reviewed, with at least one `confirmed` verification of the current version from someone other than its authors, and no `not-confirmed` verification of the current version left without an author's response (M34). `partly-confirmed` needs no response [here: status derivation, Stage 5].
- **The author-response rule [decided].** An author's response to a `not-confirmed` verification restores Verified status. A response is not independent confirmation [here: status derivation, Stage 5].
- **What the reader is shown.** The contribution page shows, together: the confirming verification, the not-confirmed verification, the author's response labelled as the author's response and not an independent check, and the current status [here: site acceptance check, Stage 5].
- After an update, status returns to Reviewed until a verification of the new version arrives; earlier verifications stay as history [here: status derivation, Stage 5].
- A superseded contribution takes no new verifications [here: records checks, Stage 3].

### 9.10 Versions and updates

- A version is the exact content at one fingerprint; scorecards and verifications belong to one version [here: fingerprint and records checks, Stages 1 and 3].
- An update needs a passing scorecard for the new content under the current standard, and a new independent run for a Paper [here: CI scorecard verification, Stages 1 and 4].
- A new version replaces the old one on the site; git keeps the history [here: site build, Stage 5].
- Changing the type or the author list needs a passing `update` ruling from an editor [here: updates check, Stage 3].
- A revision of a published contribution keeps every earlier round and opens a new pull request [here: Contribute revise, Stage 3].
- A contribution replaced by a different one is marked superseded, stays visible, and earns nothing new [here: updates check, Stage 3; site, Stage 5].

### 9.11 Stars

| Event | Stars |
|---|---|
| Contribution published | Paper 6, Technical report 4, Tutorial 2, Note 1 |
| Verification recorded (any outcome) | Paper 3, Technical report 2, Tutorial 1, Note 1 |
| Editor ruling | 1 per case (a contribution, version and item), whatever the number of rulings on it (M37) |
| Confirmed review discrepancy | 1 |

- Stars are derived from merged content and git history at build time, never stored by hand [here: star derivation, Stage 5].
- No stars for verifying your own work [here: star derivation, Stage 5].
- An update earns no new author stars; original-publication credit comes from the publication event, the first merge of the contribution's folder in git history (N72) [here: star derivation, Stage 5].
- **History (N73).** A verification's stars use the type recorded in that verification, so later changes to a contribution do not change credit already earned. Records are never overwritten, so history does not shift [here: star derivation, Stage 5].
- **De-duplication.** Editing: one star per case, credited to the editor of the case's latest active ruling. Discrepancy: one star per confirmed case (contribution, fingerprint, check), to the reporter of the earliest confirmed discrepancy on it; new-standard reassessments earn none. Authoring: one award per contribution per author [here: star derivation, Stage 5].
- A misconduct ruling with `sanction: remove-stars` removes the authoring stars of that contribution [here: star derivation, Stage 5].
- **Open decision 1, verifying several versions.** Recommendation, awaiting the owner: stars once per contribution per person; later verifications by the same person still count for status. Until the owner rules, the star derivation follows the recommendation and the governance document marks it as provisional.
- **Open decision 2, stars after an approved type or author change.** Recommendation, awaiting the owner: recalculate authoring stars from the approved current type and author list, with no second publication event. Until the owner rules, the star derivation follows the recommendation and the governance document marks it as provisional.

### 9.12 Editors

- **Role.** Editors rule on appeals, reviewer splits, discrepancies, update approvals and misconduct, and do the independent run for Papers [process; ruling and independent-run validity, here: CI, Stages 3 and 4].
- **Appointment.** The owner appoints a founding group of 3 to 5. The pilot runs with one human editor (the owner) and one AI stand-in, labelled as such (owner decision 22); it is not a second human reader. A second founding editor, a person, is recruited before general launch. The full founding group is needed before general launch (m09) [process].
- **Eligibility.** Anyone with 20 stars is eligible; existing editors confirm [process; star totals shown on the site, Stage 5].
- **Membership dates.** Each editor is listed in `content/governance/editors.yaml` with `since` and, after leaving, `until`; an entry is never deleted, so earlier rulings stay valid [process]. A ruling or independent run is valid only when its date falls inside the editor's membership [here: records checks and scorecard verification, Stages 3 and 4].
- **Conflicts.** An editor never rules on, or does the independent run for, a contribution they authored [here: CI, Stages 3 and 4]. An editor also stands aside from a contribution they verified or filed a discrepancy on [call] [process].
- **Changes to the editors file** are merged by an editor or the owner, never automatically [here: CI auto-merge paths, Stage 1; code-owner approval, deployment].

### 9.13 Misconduct and sanctions

Misconduct (an editor may remove a contribution's stars; repeated cases go to the owner):

- deleting failed review rounds, or editing a scorecard by hand [editing on main: here, CI scorecard immutability, Stage 1; deleting before submission: process]
- running reviewers on a model other than the pinned one while recording the pinned one [process]
- splitting one piece of work into several Notes to collect stars [call] [process]
- fabricating evidence, results or citations [process; partly caught by C-S3, C-S5 and reviewers]
- copying restricted data into the repository [process; partly caught by C-S7]

Sanctions:

- A misconduct ruling uses the contribution-level form and `sanction: remove-stars` [here: ruling schema, Stage 3; star removal, Stage 5].
- A second confirmed case for the same person goes to the owner, who may suspend that person's publishing for a stated period [call] [process; suspension enforcement: deployment].
- Content found to contain fabricated evidence keeps its record and loses its badge through a ruling that fails the affected must-pass check (9.15) [here: status derivation, Stage 5].

### 9.14 Changing the standard

- Any change to the standard (a check, a template, the reviewer prompt, the model ID, the lists the script checks use) is a release: a new `releases.json` entry, a bumped `criteria_version` and plugin version [here: release test, Stage 1].
- From the first calibration report onward, a final release must name its committed calibration report [here: release test, Stage 3].
- A candidate standard is calibrated in calibration mode from a copy, never by editing the plugin in place [here: calibration mode, Stage 3].
- A pull request that changes the standard is merged by an editor or the owner, never automatically [here: CI auto-merge paths, Stage 1; a pull request that also edits the workflow is not bound by them, so protected workflows are for the deployment].
- Authors update their plugin to the released version; a scorecard made with an older version is rejected for a changed contribution with a message to update [here: CI scorecard verification, Stage 1].

### 9.15 Published work when the standard changes or a failure is confirmed

- A published contribution keeps the scorecard it was published with; a later standard does not un-publish it [here: CI judges only changed contributions by the current standard, Stage 1].
- Invariant checks (safety, files, record schemas, scorecard immutability) still apply to every contribution on every pull request [here: CI, Stage 1].
- When a must-pass failure is later confirmed (a fail ruling on a published scorecard, or a confirmed discrepancy), the contribution stays visible, loses its status badge, and shows the ruling, until an update passes review or it is superseded [here: status derivation, Stage 5].
- Reviewer disagreement alone, or a discrepancy that is filed but not yet ruled, changes nothing; a confirmed issue on an advisory check keeps the badge and shows the ruling [here: status derivation, Stage 5].
- For a Paper, the badge requires both the author role and the independent role to still pass in the effective decision (N71) [here: status derivation, Stage 5].

### 9.16 Honest limits

- Reviewers cannot re-run code on restricted data, so evidence that is consistent but fabricated could pass review. The Verified status exists to cover this.
- CI cannot prove which model ran a review or that no rounds were discarded before submission (ADR 0002).
- Reviewer checks are calibrated on a small, growing set; early verdicts will sometimes be wrong, which is why appeals exist. The first release is a pilot.
- The safety scan and the file allow-list catch common mistakes; they are not data-loss prevention and do not inspect what an image shows (M10).
- The scan is guaranteed before publication, not before a model reads a file (section 3).
- The numbers-in-prose check is an evidence-discipline aid with known gaps (5.3).
- A reviewer subagent with read-only tools could still open files outside its sandbox; the scorecard records the isolation arranged, not a proof.
- Identity is a handle by convention; CI does not tie a record to the account that committed it. Records only an editor may make are therefore never merged automatically.
- In this repository a pull request can change the CI workflow it runs under, including the step that merges, so the automatic-merge path rule does not bind it. Protected workflows are for the deployment.
- Skill evaluations measure agent behaviour on fixed cases, not real authors; the with-and-without comparison is small and unblinded.

## 10. Site

Built from merged content; read-only.

- **Stage 1 minimum (N10) [call].** The site renders a new-format Note's title, authors, type and body, with claim markers shown as plain text, raw HTML escaped and only `http`, `https` and relative links rendered as links. Everything else on this list arrives in Stage 5.
- **Contribution page:** status badge; lifecycle (a superseded contribution stays visible, marked, with a link to its replacement); the full scorecard (each check, the dimension scores with rationales, who ran it, how many rounds, the original and effective decisions); verifications with outcomes and responses, shown as section 9.9 requires; editor rulings; claim markers rendered as links to evidence.
- **Badge (N71).** The badge shows only while every required role's latest round has an effective decision of `pass` on the current version. When it is removed (9.15) the page explains the responsible ruling.
- **Browse and front page:** Verified first, then Reviewed; filters by type, tool and team.
- **Leaderboard:** stars per person and per team, in three columns (authoring, verifying, editing). Profile pages list each person's contributions, verifications and rulings. The existing arena and profile pages are converted from points to stars.
- **Leadership view:** published this month by type; verified work; rising contributors; most active teams; verification patterns, so reciprocal verifying is visible.
- The existing search and ask bar stay as they are.
- **Rendering policy (M45) [call].** No raw HTML from contributions is rendered: HTML in Markdown is escaped. Only `http`, `https` and relative links are rendered as links; anything else is shown as text. A claim marker inside code is left alone. Verification accounts, responses, rulings and reviewer notes are rendered as escaped text. SVG is not an allowed contribution file (5.2, N74). Tests use hostile input.

## 11. What changes in the repository

| Area | Change |
|---|---|
| `toolkit/plugins/openresearch/` | Becomes plugin `a4e` with skills read, implement, write, review, contribute; reviewer and Evaluator agent definitions; `compat.json`; `deployment.json`; `THIRD_PARTY.md`; the standard under `standard/` and the bundled checks under `checks/` (6.1); evaluation cases under `evals/`. Old skills removed. The MCP server's imports from `site/` are removed: it carries its own copy of the search code and reads a built index when one exists. The plugin joins the root npm workspaces. |
| `content/schemas/` | `tier` becomes `type` with four values; `status` becomes `lifecycle`; new schemas for claims, references, run record, run input, scorecard, session manifest, work manifest, verification, ruling, discrepancy, editors, review type and survey log. Old record schemas removed. The bundle embeds them. |
| `content/validator/` | The source of the script checks: new rules for section 6.6 steps 2 and 3; shared modules for files, prose, fingerprint, combining and scanning. The override rule is removed. New command-line flags for scope, single folder, JSON output, base content and the standard. A build script bundles it into the plugin. |
| `content/review/`, `content/templates/` | Not used: the standard and the templates live in the plugin (6.1). The old templates are deleted. |
| `content/governance/` | New: `editors.yaml`. |
| `content/contributions/`, `content/records/` | Current contributions and records deleted after the owner confirms (5.6). |
| `.gitattributes` | New: LF line endings for text files under `content/` and for the bundle, binary for images (5.2). |
| `.github/workflows/validate.yml` | One workflow: main's checks against the pull request's content; the untrusted test job; secrets scan; site build; link check; the result comment and automatic merge (6.6). |
| `site/` | Stage 1: renders a new-format Note safely. Stage 5: derive step reads the new records and computes statuses and stars; scorecard component; leaderboard and leadership view. |
| `CONTRACTS.md`, `content/README.md`, `README.md`, `GUIDANCE.md` | Updated; the "never blocks" contract withdrawn (ADR 0001). |
| `platform.config.json` | `name` becomes A4E; `judge.ci` removed. |
| The retired platform spec at the repository root | Committed to a preservation branch, then deleted; replaced by this document and `docs/governance.md` (m02). |
| `docs/` | New: `governance.md`, `pilot-note.md`, `maintainer-checklist.md`, `upstream-changes.md`, `internal-integration.md`, `skill-feedback.md`, and the pull request templates for an appeal and a ruling, `PULL_REQUEST_TEMPLATE/appeal.md` and `ruling.md` (those for a verification and a discrepancy come with the records in Stage 5, owner decision 25). |
| `evals/review/` | New: calibration cases, gold set, runs and reports. |
| `evals/end-to-end/` | New: timing comparisons and acceptance runs. |
| Benchmarks registry, watchlist | Kept unchanged [call]. |
| Digest, arena, people pages | Re-pointed from replication, endorsement and adoption records to verifications, rulings and stars. Arena "divisions" stay. Their tests are updated in the same change. |
| Frontmatter `lifecycle` | Values `published` and `superseded`; `draft` is removed because nothing unpublished is merged [call]. |
| Search index (`qa-index.json`) | `tier` becomes `type`; the committed copy is removed and built only at build time [call]. |

## 12. Porting guide

`docs/upstream-changes.md` is updated in the same commit as each change. Each entry has: what changed and why; contracts affected (schema fields, record shapes, config keys, skill names, CI steps); files touched; porting steps for a diverged copy, including data migrations; and how to check the port worked. A change that needs both a new checker and changed content lands in two steps, checker first (M23). `CHANGELOG.md` is never edited by hand. `docs/internal-integration.md` is the companion for the parts a deployment rebuilds rather than ports (O9).

## 13. Knowledge base (parked)

Built only after sections 5 to 12 are complete [decided].

**Idea:** every published contribution and its evidence, indexed and searchable through an MCP server; later a knowledge graph linking contributions, tools, methods, datasets, teams and results. Because everything in it comes from real work with evidence behind it, it becomes a valuable asset as the platform grows.

**Uses:** a prior-work check before submitting ("has someone already done this?"); lookups such as "has anyone tested this open source tool?"; questions across the whole body of work.

**What exists:** a small MCP server with keyword search over contributions. It is a seed, not the design.

**Hook left now:** frontmatter and the claim registry carry structured fields (tools and versions, methods, datasets, claims with values), so a graph can be built later without re-processing old contributions.

## 14. Build order [decided, O1, O2, O6, O10]

Each stage builds one type's machinery and proves it on a real contribution about this project. These contributions replace invented fixtures as each type's acceptance test and become clean calibration cases (O2). Repository-wide groundwork that cannot wait (porting guide, removing the old content, renaming `tier` to `type`, the plugin rename, the checks bundle, CI running main's checks) comes first and is kept as small as it can be.

**Type availability and stage boundaries [call].** Each stage is developed on its own branch. A type's file under `standard/types/`, its template and all the machinery its review needs reach main together, in one merge at the end of the stage, together with a standard release. Until then every skill refuses that type (6.1). At each boundary, regression tests run against frozen copies of the real contributions published in earlier stages, plus the stage-specific checks of the second review's section 5.3: an earlier Note still validates and renders; one-reviewer combining is unchanged when two-reviewer combining arrives; original scorecard decisions stay unchanged when rulings arrive; earlier published work stays published under a new standard; one- and two-reviewer behaviour is unchanged when Papers arrive; only Papers require independent scorecards; and existing contributions and historical verifications keep their attribution when the site derives stars. Stage 1 also has one early merge of groundwork (before any type exists) so that CI runs main's checks from then on.

1. **Stage 1 - the Note, end to end.** Scope is reduced in depth, not in the publication standard: the Note's mandatory checks all exist. Provenance is audited only for upstream files Stage 1 uses (N80). Run records are after-the-fact only. Claims are observation, citation and simple numeric claims; CSV pointers and table claims are refused with "not supported yet" and built in Stage 3. The numbers rule is the bounded first version. References resolve DOI and arXiv identifiers with the four statuses and the three metadata outcomes. Review sessions are durable with a frozen snapshot; there are no cross-machine diffs. Each skill has three or four representative evaluation cases before the first real Note; fuller sets follow it. There is no platform clone management (D1, D5). Stage 1 also writes the full governance document and the pilot note (O11, N75), makes the site render a new-format Note (N10), runs CI with the result comment and automatic merge (O7), and has Contribute open a real pull request in the simple case (O8). Acceptance: publish one real Note from this project, a finding from the literature review, through the skills. That first Note is a usability observation. Then compare author time with and without the plugin (O5, M44) as section 15 describes. The Note is judged by the existing checks; there is no extra success checklist (O5).
2. **Stage 2 - the Tutorial.** The Tutorial type, a minimal live run wrapper (command, exit code, watched outputs, clean-environment record, one recorded script for the whole tutorial), Tutorial checks. Acceptance: the tutorial "Publish your first Note with the a4e plugin". The rest of live run capture (dirty-tree patches, untracked files, large-output summaries) is built in Stage 3 [call].
3. **Stage 3 - the Technical report.** The Technical report type; CSV pointers and table claims; two reviewers, splits, rulings, appeals, discrepancies, verifications and update rules; calibration; the full Read and Implement skills and the rest of live run capture; Contribute's update and revise operations. Acceptance: a Technical report on the review gate built from existing tools, with the calibration report and the with-and-without timing. Stage 3 also runs the two experiments the platform Paper needs (B19): the with-and-without comparison (the baseline) and Write with and without its Evaluator loop (the ablation). One acceptance run uses material that is not ours: the sample project, or a colleague's own work (O2).
4. **Stage 4 - Papers.** The Paper type, three reviewers, independent runs. Acceptance: the systematic survey, then the platform Paper. If the Stage 3 experiments were not run, the platform piece is published as a Technical report instead (B19).
5. **Stage 5 - the site.** Statuses, stars, leaderboard and leadership view.
6. **Knowledge base**, parked (section 13).

## 15. Testing

- **Three top-level entry points (m08, N79).** `npm test` runs the unit tests; `npm run eval -- <skill> [case]` runs a skill's evaluation cases through `claude plugin eval`; `npm run calibrate -- --standard-dir <dir>` runs reviewer calibration (6.7). These are the three test and evaluation entry points; the plugin's own commands (`a4e ...`) are separate.
- **Scripts** (validator rules, fingerprint, combining, sessions, scorecard verification, star derivation): unit tests with `node --test`, in the existing test folders, with a positive and an adversarial negative fixture for every check, and for every rule one test through `runValidation` so the rule is known to be registered (N02).
- **Skills [call, D4].** Each skill has behavioural evaluation cases run with Claude Code's built-in `claude plugin eval`, with its graders (`regex`, `tool_used`, `tool_order`, `file_exists`, `llm`), repeated runs and its with-and-without-plugin mode. There are no custom graders: deterministic properties are graded from the files the skill writes and the commands it runs, and semantic properties (the direction of a comparison, whether a draft communicates a limitation) by `llm` graders with written criteria, never by phrase patterns. Cases that need a reply delivered only when the agent asks (an approval gate) cannot be expressed in the built-in command; they are run by hand from a written script and the run is recorded. Phrase-presence tests of the instruction files are allowed as configuration regressions but are never a skill's only test. The cases include, at least: swapped baseline and treatment, units, labels and locators (the check is the relationship, not that the numbers appear, M43); missing evidence leading to a stop; a source that cannot be fetched; conflicting evidence with no authoritative source; and for Implement, that the executed command, configuration and data match the approved plan. For Review the calibration harness (6.7) is the larger evaluation.
- **Attempts are kept (N48).** Every evaluation invocation appends its per-case scores to a committed attempts log. Two consecutive passing runs of a case is a smoke criterion, not an accuracy estimate. One case per skill is marked as a regression case and never edited after it first passes.
- **End to end:** the real contributions of each stage (section 14), the regression tests at each stage boundary, the with-and-without timing comparison, and one run on material that is not ours.
- **The with-and-without timing comparison (O5, M44) [decided: small, unblinded].** Agent-side behaviour is compared with `claude plugin eval`'s with-and-without mode. Author attention is measured by a small manual protocol, designed as the second review's section 8.2 recommends: the same plugin commit for every with-plugin run; the same model; equivalent, preferably identical source material; the same requirements brief and template for both conditions; fresh sessions; the same publication-ready endpoint (passes the script checks and one review round of the same standard); failed and abandoned tasks recorded with a fixed abandonment rule; active time, elapsed time and setup recorded separately. The first real Note is kept as a usability observation and not mixed into the measurement. No blinding; the write-up says so.
- Existing tests keep passing or are updated in the same change; none are deleted without a replacement.

## 16. Left to the builder

- Exact JSON Schema layout, within the field names and shapes given here.
- The wording of the reviewer prompt and of each skill, within the rules given here.
- The claim marker's rendering on the site, within the rendering policy (section 10).
- The secret patterns for the safety scan, starting from the existing ones; the number-in-prose rule's patterns are as section 5.3 and `numbers.yaml` define them.
- Visual design of the scorecard, leaderboard and leadership view, following the site's existing style and a fixed visual checklist (m10).
- Whether each reused script is adapted in place or re-implemented in Node to match the repository's test runner.
- Internal function decomposition and incidental file names that no contract, data-integrity rule or acceptance test depends on.

## 17. Known risks

- **General launch depends on recruiting a second founding editor, a person.** The pilot runs with one human editor (the owner) and one AI stand-in, labelled as such (owner decision 22); it is not a second human reader.
- **The survey's counts may not reconcile.** The literature review fixed its inclusion criteria and pinned its sources before reading (`research_notes/.../00_protocol.md`) and logged its searches, but its discovery counts do not reconcile today. They must be reconciled from the search logs, or a new documented search run; the survey is not submitted with a failing count check (B13).
- **Reviewer checks are uncalibrated at launch.** The smoke set gives a first measurement; real calibration needs real contributions. The first release is labelled a pilot.
- **The claim-marker discipline adds friction** for authors who do not use Write, and C-S4 will flag some honest numbers. Contribute's pre-flight must explain each failure and how to resolve it.
- **Real reviewer invocation may fail** (registration, model selection, invalid output). The registration check, the invocation evaluation case and the invalid-output rate in calibration watch for it.
- **Numbers taken from papers in the literature review were not checked against the PDFs.** Any that reach the governance document or the survey Paper must be checked first.
- **Skill evaluations need a sandbox.** `claude plugin eval` refuses shell-granting runs on native Windows; the owner runs evaluations under WSL2.
- **Automatic merge in this repository is simple.** It trusts handle-based records only on paths that need no editor, and a pull request can change its own workflow; the deployment hardens both (`docs/internal-integration.md`).
- **Stars may reward activity over substance.** Allocations stay; events are de-duplicated (9.11) and the leadership view shows verification patterns.
