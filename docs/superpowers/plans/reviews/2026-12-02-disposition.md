# Disposition of the independent review of the A4E plan

Review: `2026-12-02-chatgpt-review.md`. Plan: `../2026-12-02-a4e-plugin.md`. Spec: `../../specs/2026-12-02-a4e-plugin-design.md`.

Every finding is listed by its ID with a decision and the resolution to apply. "Accept" means the plan and, where it is a design matter, the spec are changed as described.

## Owner decisions made after the review

| # | Decision |
|---|---|
| O1 | **Build order changes.** Stage 1: a thin slice ending in a real Note from this project, with author time measured against plain Claude Code. Stage 2: Tutorial. Stage 3: Technical report (two reviewers, rulings, calibration). Stage 4: Papers (three reviewers, independent run; the survey, then the platform Paper). Stage 5: site and leaderboard. Each stage builds one type's machinery and proves it on a real contribution about this project. |
| O2 | **This project supplies one real contribution of each type.** Note: one finding from the literature review. Tutorial: "Publish your first Note with the a4e plugin". Technical report: the review gate built from existing tools, with the calibration report and the with-and-without timing. Papers: the systematic survey, then the platform Paper. These replace invented fixtures as each type's acceptance test and as clean calibration cases. One test with material that is not ours is kept (the sample project, or a colleague's own work). |
| O3 | **Every result goes in the repository.** There is no path for externally held evidence. Every claim that reports a number is backed by a file in the contribution. |
| O4 | **Updates.** A new version replaces the old one on the site; git keeps history. An update needs a passing scorecard for the new content (and a new independent run for a Paper). A verification belongs to the version it checked; after an update, status returns to Reviewed. No new author stars for an update. Changing the type or the author list needs an editor's approval. |
| O5 | **No extra success checklist.** The stage 1 test judges the Note with the existing checks and also records author time with and without the plugin. |

Designer's calls on the review's other owner questions: the first release is a pilot with modest calibration evidence, stated as such (the owner described this as a personal project); the hosts a skill may contact for reference checks are a configurable list in `platform.config.json`, which a deploying organisation sets.

## Blockers

| ID | Decision | Resolution |
|---|---|---|
| B01 | Accept | The task that creates the review configuration also creates an initial `reviewer-prompt.md`. The Review skill task replaces it. |
| B02 | Accept | One convention: a check that is only a script or only a reviewer check keeps its bare id (`V3`, `U3`, `T4`). A check with both parts has two entries, `<id>.s` and `<id>.r`. A coverage test asserts that every `script` check in the configuration has exactly one implementation and every implementation is configured. |
| B03 | Accept | A scorecard is immutable. Its `decision` is the original decision, computed from the reviewers' answers alone. CI recomputes that and compares. Separately, CI computes the **effective decision** by applying the rulings that name that scorecard. Only the effective decision gates publication. |
| B04 | Accept | The run record gains `exit_code`. `outputs` may be empty when `exit_code` is not 0. A claim may not point at a run whose `exit_code` is not 0. |
| B05 | Accept | The plugin-rename task creates minimal valid `agents/reviewer.md` and `agents/evaluator.md`, before the review mechanics task. |
| B06 | Accept | `review prepare` writes a session manifest to `~/.a4e/sessions/<session-id>.json` (session id, trusted commit, role, handle, applicable checks, fingerprint, sandbox path, created time) and prints the id. `review finish --session <id>` reads it. A session older than 24 hours, or whose contribution fingerprint or trusted commit has changed, is refused and cleaned up. |
| B07 | Accept | A maintainer-only calibration mode: `a4e review prepare --calibration --config-dir <dir>` reads a candidate configuration from a directory. Its outputs are written under `evals/review/runs/`, carry `"calibration": true`, and fail the scorecard schema's publication form. |
| B08 | Accept | Calibration mode never uses the cache; each run has a unique run id and its own folder. |
| B09 | Accept | Calibration reports script results and reviewer results separately. Reviewer cases must pass every script check. Defects that scripts catch are scored by running the validator, not the reviewers. |
| B10 | Accept | For each role, the round with the highest number is authoritative. Its fingerprint must equal the current content and its effective decision must be pass. |
| B11 | Accept | The cache key is contribution id, role, handle, fingerprint, criteria version, prompt hash and model id. A change in the trusted standard allows a new round on unchanged content. |
| B12 | Accept | Both agent files carry `description`. The Review skill task includes a recorded smoke test of real installation and invocation on the supported Claude Code version. |
| B13 | Accept | The survey's counts must be reconciled from the search logs. If they cannot be, a new documented search is run. The survey is not submitted with a failing count check, and no count is adjusted to fit. |
| B14 | Accept | CI's scope is the ids of changed contributions plus the ids named by changed verification, ruling and discrepancy records. For an id reached only through a record, CI recomputes the effective decision against the versions recorded in its own scorecard and does not apply the current-standard check. |
| B15 | Accept | Editors file entries are `{ handle, name, since, until? }`. A ruling or independent run is valid when its date falls inside the editor's membership. |
| B16 | Accept | Preparation, output validation and sandbox handling are shared functions with a `mode` of `review`, `evaluator` or `calibration`. Evaluator mode returns findings in memory and writes no scorecard. |
| B17 | Accept, simplified by O3 | Every file that backs a claim is in the contribution. The run wrapper copies outputs up to 5 MB each; for a larger output it stops and asks the author for a summary file that holds the reported numbers. |
| B18 | Accept | `submit` has create and update operations. The work folder's manifest (`a4e.yaml`) stores the pull request number, branch and remote. An update fetches the branch first, keeps the editor's commits and files under `reviews/independent/`, and pushes to the same branch. |
| B19 | Accept | The platform Paper reports two experiments run in stage 3: the with-and-without comparison (baseline) and Write with and without its Evaluator loop (ablation). If they are not run, the piece is published as a Technical report instead. |
| B20 | Accept | The skepthical prompts and data are ideas only. Our per-defect prompt structure and injection method are written fresh. |

## Major findings

| ID | Decision | Resolution |
|---|---|---|
| M01 | Accept | The fingerprint normalises only line endings and a leading byte-order mark in text files, and applies that to every text file under the contribution, not only `index.md`. Trailing whitespace and blank lines are kept. Binary files are hashed as they are. The value is prefixed `v1:`. A `.gitattributes` rule fixes line endings for `content/`. |
| M02 | Accept | Each registered value, after rounding, must appear with its unit in the sentence or table that carries its marker. |
| M03 | Accept | The version exemption is narrowed to defined patterns (a `v` prefix, two or more dots, a known tool or model name list in the configuration). Tests cover accuracy, latency, cost, record and sample counts after a noun. |
| M04 | Accept | A marker covers only the values registered under it. A sentence or table with measured numbers not covered by any registered value gets a finding. |
| M05 | Accept | One safe path resolver used by every rule: reject absolute paths, `..`, symlinks, paths outside the contribution, duplicate claim ids, duplicate run ids and duplicate output paths. |
| M06 | Accept | CSV pointers: RFC 4180 parsing, a header row with unique names, data rows counted from 1. |
| M07 | Accept | The resolver fetches metadata where an API exists (Crossref for a DOI, the arXiv API for an arXiv id) and compares title and year; it records method, date and result. Whether a source supports the claim stays a reviewer check. |
| M08 | Accept | Every skill runs the safety scan before sending anything to a model or the network. Evidence is selected explicitly by the author, never swept up automatically. |
| M09 | Accept | The `.synthetic` marker file is replaced by a declaration in the run record (`synthetic: { generator, seed? }`). Declared synthetic data is still scanned. |
| M10 | Accept, limited | An allow-list of file types for contributions; anything else is rejected. The governance document says the scan is limited and is not data-loss prevention. |
| M11 | Accept | Reviewer indices must be exactly 1..n; each reviewer gives exactly one answer per applicable check. |
| M12 | Accept | A ruling names the scorecard file and fingerprint it applies to. One active ruling per contribution, role, round and item; a later one must name the ruling it supersedes. |
| M13 | Accept | Each dimension score carries a short rationale and one suggested improvement. A dimension below its minimum appears in the failed list with what, where and fix. |
| M14 | Accept | Tests try to read outside the sandbox and check that no project instructions are inherited. The limit stays stated plainly. |
| M15 | Accept | The scorecard records the requested model id and says it is requested, not observed. The supported Claude Code version is pinned in the plugin manifest. |
| M16 | Accept | `finish` recomputes the contribution's fingerprint and the trusted commit and refuses to write if either changed since `prepare`. |
| M17 | Accept | Each round saves a manifest of every file path and hash, per contribution and role. A missing earlier manifest gives a diff of "unknown" and the reviewers are told. |
| M18 | Accept | A lock file guards the platform clone. Operations refuse to run on a clone with uncommitted changes and never reset it. |
| M19 | Accept | Scorecards and check output record the trusted commit. A check run on a stale clone is labelled provisional. Contribute requires a fresh fetch before submitting. |
| M20 | Accept | The job that runs the pull request's own tests has read-only permissions and no secrets; actions are pinned by commit. |
| M21 | Accept | One base commit, the pull request's merge base with main, is used for the checker, the configuration and the changed-file list. |
| M22 | Accept | The link check is a named required status; the launch checklist verifies the required checks on a test pull request. |
| M23 | Accept | The porting guide gains a rule: a change that needs both a new checker and changed content lands in two steps, checker first. |
| M24 | Accept | The prompt separates instructions that are part of the content (a tutorial's steps, an example prompt) from text aimed at the reviewer. Paired harmless and hostile fixtures test it. |
| M25 | Accept | Each check answer carries an `interpretation` field written before the verdict. The documentation calls it a prompting technique, not an enforced order. |
| M26 | Accept | A revision is kept when no must-pass check that passed before now fails, and at least one failed item is resolved. Otherwise it is discarded and the author is told why. |
| M27 | Accept | The Evaluator's readiness verdict includes the dimension minimums for Paper and Technical report. |
| M28 | Accept | Resolver results are resolved, not-found, inaccessible or unchecked, with a 10 second timeout and two retries. Only not-found fails the reference check; inaccessible is shown to the reviewers. |
| M29 | Accept | Contribute's order: inventory, safety scan, reference resolution, script checks, review, submit. Nothing is sent to a model or the network after a safety hit. |
| M30 | Accept | A Paper's pull request must be a branch in the platform repository or a fork that allows maintainer edits; Contribute checks this. Otherwise the editor opens a pull request against the author's branch. |
| M31 | Accept | As O4. |
| M32 | Accept | As O4: a verification records the fingerprint it checked. |
| M33 | Keep, clarified | The owner decided that an author's response restores Verified status. The spec says so plainly: a response is not independent confirmation, and the page shows both the verification and the response. |
| M34 | Decided | Only a `not-confirmed` verification needs a response. The spec's wording is corrected to match. |
| M35 | Accept | A discrepancy record type: anyone re-running a published review files `content/records/discrepancies/<id>--<handle>.yaml` with the fingerprint, the check, their reviewer output and evidence. An editor rules on it. |
| M36 | Accept | `reported_by` is in the ruling schema from the start. |
| M37 | Accept | One editing star per case, where a case is a contribution, version and item. |
| M38 | Accept | Frontmatter `lifecycle: published | superseded` is separate from the derived review status (`reviewed`, `verified`). A superseded contribution stays visible, marked, and earns nothing new. |
| M39 | Accept | A small work manifest, `.a4e/work/<id>/a4e.yaml`: contribution id, type, source briefs, run ids, pull request details. Every skill still accepts explicit inputs without it. |
| M40 | Accept | A live run on a repository with uncommitted changes saves the patch (after the safety scan) beside the run record, or records that the code state cannot be rebuilt. |
| M41 | Accept | The run record separates observed fields (command, commit, runtime, hashes, times, exit code) from supplied fields (models, settings, seeds, data), which come from a small input file or the author. |
| M42 | Accept | Explicit watch paths; each run writes to its own folder under `evidence/results/<run-id>/`; unexpected new files are listed for confirmation, not copied. |
| M43 | Accept | Skill evaluation fixtures swap baseline and treatment, units, labels and locators, and check the relationship, not only that the numbers appear. |
| M44 | Accept, scaled down | Two or three equivalent tasks done with and without the plugin; author time, corrections and review outcome recorded. No blinding. |
| M45 | Accept | Rendering policy: no raw HTML from contributions, only http, https and relative links, markers inside code left alone. Tested with hostile input. |
| M46 | Accept | The coverage table becomes a traceability matrix: requirement, check id, script or reviewer, task, test. The gaps in the review's section 3.2 each get a check or an explicit reviewer assignment. |
| M47 | Accept, light | Pull request templates for an appeal, a ruling, a verification and a discrepancy, and a one-page maintainer checklist. |
| M48 | Accept | Every reuse row is resolved to a full commit before anything is adapted. Sources named in the spec but missing from the plan's table are added or marked idea only. |

## Minor findings

| ID | Decision | Resolution |
|---|---|---|
| m01 | Accept | The rule is: no deploying organisation's name. Upstream names, citations and licence notices stay. |
| m02 | Accept | The owner's uncommitted spec edits are committed to a preservation branch before the old spec is deleted. |
| m03 | Accept | One signature: `combine(typeConfig, applicable, reviewers)` for the original decision and `effective(original, rulings)` for the effective one. |
| m04 | Accept | Tests count logical checks and expanded entries separately. |
| m05 | Accept | A ruling's file number is a running sequence per contribution, unrelated to the round. |
| m06 | Accept | One tokeniser and one definition of prose, shared by the style rule and the governance document test. |
| m07 | Accept | Functions that touch the network or git return promises. |
| m08 | Accept | One documented command for each of: unit tests, skill evaluations, calibration. |
| m09 | Accept | The pilot runs with two editors and says so; the full founding group is needed before general launch. |
| m10 | Accept | A fixed visual checklist replaces "fix anything that looks off". |

## Points not taken, or taken in part

- **Blind assessment of the with-and-without comparison.** Not taken; the comparison is small and unblinded, and the write-up says so.
- **A calibration pilot of 20 to 30 contributions before first use.** Taken as a staged plan: a smoke set now, growth as real contributions arrive. The first release is labelled a pilot.
- **Comprehensive data-leak prevention.** Not attempted; see M10.
- **Splitting oversized tasks.** Taken: the eight tasks the review names are split at the boundaries it suggests.
- **The concern about stars rewarding activity over substance.** Noted; the allocations stay, events are de-duplicated (M37), and the leadership view will show verification patterns so reciprocal verifying is visible.
