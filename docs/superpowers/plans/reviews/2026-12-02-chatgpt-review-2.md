# A4E implementation plan v2 — second independent engineering review

**Reviewed:** `2026-12-02-a4e-plugin_v2.md` (79 tasks, five stages, Appendix A) and `2026-12-02-disposition.md`.

**Audience:** Fable, the coding agent responsible for the implementation plan.

## Overall verdict

**Ready after fixes, but Stage 1 is not yet ready to execute unchanged.** The revised architecture resolves many of the original findings, particularly the separation of original and effective review decisions, the staged delivery strategy, and the introduction of behavioural evaluations; however, several new dependency errors and incomplete contracts would cause implementation failures. My recommendation is to correct the remaining Stage 1 blockers, reduce its scope, use Claude Code's native evaluation capabilities where suitable, and begin building rather than undertake another comprehensive architectural rewrite.

## 1. Status of the original blockers

I checked the disposition against the revised task interfaces, tests and Appendix A. Acceptance in the disposition alone does not count as resolution.

- **Complete:** The original problem has an adequate resolution in the implementation plan.
- **Partial:** The design addresses the problem, but implementation details or tests remain inconsistent or incomplete.
- **Missing:** The intended fix is not materially implemented.

| ID | Status | Where resolved | What is still needed |
|---|---|---|---|
| B01 | Complete | Tasks 13, 28 | Initial reviewer prompt exists before the review mechanics. |
| B02 | Complete | Tasks 13, 20, 38, 44, 64, 66 | Canonical check IDs and implementation coverage tests are now specified. |
| B03 | Partial | Tasks 22, 46–48; Appendix A §5.5 | Original and effective decisions are correctly separated. However, existing scorecard files are not protected against modification or deletion relative to the PR base. |
| B04 | Complete | Tasks 11, 15, 39 | Exit codes, empty failed-run outputs and rejection of failed runs as result evidence are covered. |
| B05 | Complete | Task 4 | Minimal reviewer and evaluator agents are created before review mechanics. |
| B06 | Partial | Tasks 12, 25–26 | Persistent sessions exist, but the session schema omits fields that `finish` consumes, particularly the manifest and frozen review-standard information. |
| B07 | Partial | Tasks 24, 54–55 | Candidate configuration mode exists, but candidate configuration identity is not frozen between prepare and finish. The calibration execution mechanism also needs clarification. |
| B08 | Complete | Tasks 54–55 | Calibration bypasses caching and creates distinct run directories. |
| B09 | Partial | Tasks 53–55, 70 | Script and reviewer calibration are separated. However, missing-baseline reviewer defects conflict with the newly introduced deterministic baseline checks. |
| B10 | Complete | Tasks 22, 48, 69 | The latest author and independent rounds are explicitly authoritative. |
| B11 | Complete | Task 25 | Cache identity includes the relevant content and reviewer-standard fields. |
| B12 | Complete | Tasks 4, 27 | Agent descriptions and a real installation/invocation smoke test are included. The smoke-test timing could still improve. |
| B13 | Partial | Tasks 66, 67, 71 | Count reconciliation is correctly required, but Task 71 attempts full contribution validation before the draft and its claim markers exist. |
| B14 | Complete | Task 48 | Changed external records now contribute to validation scope. |
| B15 | Complete | Tasks 46, 69 | Historical editor eligibility is checked against membership dates. |
| B16 | Partial | Tasks 25–26, 33 | Evaluator mechanics are shared, but one Evaluator cannot use the existing combining function for a type configured to require two or three reviewers. |
| B17 | Complete | Tasks 30, 40; Appendix A §5.4 | The externally retained evidence problem is resolved through O3 and bundled summary artifacts. |
| B18 | Partial | Tasks 58–59 | Updating an open PR is implemented. Updating a previously published contribution through a new PR is not. |
| B19 | Partial | Tasks 62, 73 | Baseline and ablation experiments have been added, but their scientific comparability and fallback execution path remain incomplete. |
| B20 | Complete | Global Constraints; Tasks 4, 53; §3 | CC BY 4.0 prompts and data are now idea only. |

| Status | Count |
|---|---:|
| Complete | 12 |
| Partial | 8 |
| Missing | 0 |
| **Total** | **20** |

The remaining partial findings mostly concern implementation consistency rather than fundamental architectural disagreements. I would not reopen the original architecture.

## 2. Status of the most important original major findings

I have concentrated on publication integrity, reproducibility, author experience and security. Findings that were fully resolved do not need another design discussion.

| Original ID | Status | Assessment |
|---|---|---|
| M01 — Fingerprint | Complete | Task 8 preserves meaningful whitespace, versions the algorithm and normalises text consistently. |
| M02–M04 — Numerical grounding | Partial | Tasks 15–16 substantially improve grounding, but the table-claim representation conflicts with the numeric coverage rule. |
| M05 — Safe paths | Partial | Task 7 introduces a shared resolver, but not every consumer explicitly uses it. Paths excluded from fingerprinting also need separate safety treatment. |
| M06 — CSV parsing | Complete | Task 15 defines the format, row indexing and duplicate-header rejection. |
| M07 — Reference verification | Partial | Task 32 adds metadata checks, but the matching policy creates avoidable false failures and has incomplete network-boundary handling. |
| M08 — Safety before transmission | Partial | The stated guarantee is stronger than what a Claude Code skill can enforce after the model has already read a file. |
| M09–M10 — Synthetic data and limited scanning | Complete | The revised design correctly treats synthetic declarations as author assertions and acknowledges the scanner's limits. |
| M11 — Reviewer uniqueness | Complete | Task 21 defines exact reviewer and answer uniqueness. |
| M12 — Bound rulings | Partial | Rulings are fingerprint-bound, but supersession cycles, special ruling types and scorecard modification remain unresolved. |
| M13 — Dimension failures | Partial | Structured explanations exist, but Evaluator aggregation and effective dimension rulings require correction. |
| M14–M15 — Isolation and model identity | Complete | The requested model is distinguished from observed execution, and real runtime isolation tests are specified. |
| M16–M17 — Review snapshots | Partial | Snapshot and manifest concepts exist, but prepare/finish contracts do not preserve everything required to verify them. |
| M18–M19 — Clone state and freshness | Partial | Locks and provisional operation are specified, but lock ownership, dry-run freshness and later submission operations are inconsistent. |
| M20–M23 — Trusted CI | Partial | The improved CI design addresses the original concerns, but staged checker activation and historical structural validation need attention. |
| M24–M25 — Reviewer prompting | Complete | Legitimate instructional content and reviewer-directed instructions are distinguished. Interpretation-first is no longer presented as an enforced ordering guarantee. |
| M26–M27 — Write revisions and readiness | Partial | The policy is correct, but the evaluation result contract is incomplete and fails for multi-reviewer types. |
| M29 — Contribute ordering | Partial | The order is corrected. Its Stage 1 test still expects an unchecked reference to fail despite the revised reference policy. |
| M30–M32 — Submissions and updates | Partial | Version-bound verifications are implemented, but published-content updates and record preservation are incomplete. |
| M33–M34 — Verification responses | Complete | Implemented according to the owner's clarified decisions. No change recommended. |
| M35–M37 — Discrepancies and stars | Partial | New workflows exist, but mutable records and case identity undermine historical accounting. |
| M39 — Work manifest | Complete | A small shared file-based contract is established. |
| M40–M42 — Run capture | Partial | Per-run storage and observed/supplied fields are improved. Experiment-plan capture, dirty-code handling and output provenance still need correction. |
| M43 — Behavioural evaluations | Partial | Evaluation cases are considerably stronger. Some are impossible in their current stage or can still pass without demonstrating intended behaviour. |
| M44 — Comparative evaluation | Partial | The comparison is specified, but the two conditions do not consistently use equivalent inputs or the same plugin version. |
| M45 — Rendering | Partial | The policy is reasonable but arrives after Stage 1–4 contributions are published. |
| M46 — Traceability | Partial | The matrix is much improved, but some mapped requirements still lack executable implementations. |
| M47 — Governance workflow | Partial | Templates and a maintainer checklist are appropriate, but arrive too late for the first published contribution. |
| M48 — Licensing | Complete at plan level | File-level verification and pinned provenance are required before adaptation. This is not yet evidence that the actual audit has been performed. |

## 3. New findings

The identifiers N01–N81 are distinct from the first review. There are 25 blockers, 50 major findings and six minor findings. A blocker means a task fails or earlier work must be reworked; a major issue means a wrong result or bad author experience. Some findings concern unproven integration dependencies rather than demonstrated runtime failures, because the existing repository was not executed in this review.

### 3.1 Blockers: Stage 1

Address these before Stage 1 reaches its publication acceptance test.

| ID / Severity | Where | Problem | Recommended fix |
|---|---|---|---|
| N01 — Blocker | Tasks 12, 25–26 | Task 26 validates locators against “the session's manifest” and writes the scorecard with “manifest from the session”. Task 12's session schema contains no `manifest` field. The same applies to frozen criteria version, prompt hash and model ID. | Add the fingerprinted file manifest and review-standard identity to the persisted session. `finish` must use the frozen values and verify them against the snapshot and current standard. Add a test that finishes a session in a separate CLI process. |
| N02 — Blocker | Tasks 15–19; §2.2; Task 20 | Task 5 runs modules in `RULES`. Tasks 15–18 create rule files without explicitly registering them in `RULES`. Task 19 deletes `secrets.js` without explicitly replacing its runner registration. Task 20's coverage test will fail, or the new rules will never execute. | Require every rule-creation task to update the runner and include an integration test through `runValidation`, not only direct unit tests of the rule. Replace the secrets rule registration in Task 19. |
| N03 — Blocker | Tasks 5, 13–20 | Task 5 deliberately creates `ctx.reviewConfig: null`. Task 13 initially loads configuration only when supplied or present under the validation root. Later rules access `ctx.reviewConfig.numbers`, `.safety` and `.types`. Earlier fixtures and standalone validation can therefore encounter null configuration. | Define the transition explicitly. Once Task 13 lands, contribution validation requires trusted configuration. Update existing fixtures and CLI defaults at that task. A missing configuration must produce a controlled configuration error, not a null-property exception. |
| N04 — Blocker | Tasks 4, 23–30 | `loadValidator(mainDir)` imports validator modules from the platform checkout, while the installed plugin is not given a complete standalone configuration/bootstrap contract. The plan assumes it knows `repo`, reference-host settings and how to resolve the initial platform location. | Specify where an installed plugin gets its platform URL and deployment settings before the clone exists. Test installation into an unrelated project with no A4E repository files present. |
| N05 — Blocker | Tasks 15–16; Appendix A §5.3 | A result claim requires “exactly one of a non-empty `values` or `table`”. C-S4 then requires every measured number to be covered by a registered value. A valid table claim contains no `values`, so the numbers rule has no defined way to determine coverage. | Define the table branch of C-S4 explicitly: derive covered numeric cells from the validated table artifact. Add a full-validator test for a contribution containing only a table claim and no explicit values. |
| N06 — Blocker | Task 34 | Stage 1's `type-disagreement` evaluation expects the author to declare a Technical report and for Write to proceed after confirmation. Task 33 explicitly says Write must stop when the type is not configured. Technical reports are not configured until Task 44. | Move this evaluation to Stage 3, or change the Stage 1 expectation to correct disagreement advice followed by a clear unsupported-type stop. |
| N07 — Blocker | Task 35 | The `seeded-problems` evaluation expects three reported problems, including “an unchecked reference”. Task 17 explicitly says `unchecked` produces no finding. | Replace the seeded unchecked reference with a `not-found` reference or confirmed metadata mismatch. Alternatively require an informational notice rather than a blocking finding. |
| N08 — Blocker | Tasks 35–36 | `planCreate` lists copying files into the platform clone before `git switch -c ... origin/main`. Task 36 executes the printed commands to publish the first Note. Copying before selecting the destination branch can dirty the current checkout or collide with existing content. | Switch to a branch created from the trusted commit first, then copy, validate, stage and commit. Change the test that currently requires copying as the first command. |
| N09 — Blocker | Tasks 7, 20, 36 | N3.s requires an observation artifact or run output with “at least one non-whitespace line”. Allowed binary artifacts include screenshots and charts. The check has no valid definition of a non-whitespace line for those files. | Define non-empty text and non-empty binary artifacts separately. A supported image must decode successfully or satisfy a minimal file-integrity check; its semantic usefulness remains N3.r. |
| N10 — Blocker | Tasks 3, 36; Stage 5 | Task 2 only proves that the old site builds with empty content. Stage 1 publishes a real Note, but the site does not gain the new scorecard and status contracts until Tasks 74–78. Required `site-build` and `link-check` jobs may fail on the first non-empty new-format contribution. | Add a minimal non-empty Note site-build fixture in Stage 1. Make only the compatibility changes needed to render its title, authors, body and links. Keep the full site redesign parked in Stage 5. |

### 3.2 Blockers: later stages

These need not delay independent Stage 1 work, provided the affected contracts are corrected before implementation reaches them.

| ID / Severity | Where | Problem | Recommended fix |
|---|---|---|---|
| N11 — Blocker | Tasks 21, 25–26, 33, 45, 65 | Evaluator mode sets `reviewers: 1`, but `finish` calls `combine`, which validates reviewer count against `typeConfig.reviewers`. An Evaluator reviewing a Technical report or Paper therefore fails because it supplied one reviewer instead of two or three. | Give Evaluator mode its own explicit aggregation contract. Use the type's applicable checks and dimension minimums but an expected count of one. Never confuse this advisory result with a publication scorecard. Add unit tests for both larger types. |
| N12 — Blocker | Tasks 39–40, 57 | The `a4e run` command has no work-directory argument, yet `runAndRecord` requires `workDir`. A project may contain several `.a4e/work/<id>/` folders. | Require `--work-dir <dir>` or another explicit contribution selector. Do not infer the destination from the most recently modified work folder. Test two simultaneous contributions in one project. |
| N13 — Blocker | Tasks 39, 40, 57 | Task 57 passes `experiment_plan` through `a4e-run.yaml`. Task 39 places input-file contents under `supplied`, but Task 11 defines `experiment_plan` at the top level of the run record. | Define the run-input schema and its mapping to the run-record schema. Capture the approved plan hash before execution and store it in the correct top-level field. |
| N14 — Blocker | Tasks 38, 42–43; Appendix A §8.5 | U12 requires a successful clean run record listing every output referenced by U4. Task 42 instructs running “each step through `a4e run`”, producing multiple separate records. An honest multi-step tutorial may therefore fail U12. | Use one clean-environment run group with a common identifier and allow the union of its successful step outputs, or execute the entire tutorial through one top-level recorded script. Choose one implementation and test a tutorial with several output-producing steps. |
| N15 — Blocker | Tasks 44–45, 47 | Technical report configuration is introduced in Task 44, and Task 45 immediately evaluates Technical report writing. Two-reviewer combining is not implemented until Task 47. Together with N11, this makes new Write evaluations fail for infrastructure reasons. | Implement one-reviewer Evaluator support before Task 45. Publication Review can continue to reject unsupported reviewer counts until Task 47. |
| N16 — Blocker | Tasks 53, 70 | The calibration defect `missing-baseline` is classified as a reviewer defect for Technical reports, while T4.s requires a successful baseline run backing a registered result. Task 70 repeats the problem with P6.s. Removing the baseline triggers the script gate before reviewers run. | Distinguish missing-baseline script defects from unsuitable-baseline reviewer defects. For T4.r/P6.r, retain structurally valid baseline evidence but introduce a scientifically invalid comparison, such as different evaluation data. |
| N17 — Blocker | Tasks 53–55 | The calibration runner passes `caseId` and `repoDir` to `prepare`, but the CLI command contract supplies only the contribution directory and `--config-dir`. These fields are needed to construct `run_dir`. | Either include explicit CLI flags or define deterministic derivation of both values. Test calibration through the public CLI, not just direct function calls. |
| N18 — Blocker | Tasks 54–55 | Candidate configuration is loaded from a mutable directory. The session stores the directory path but not its immutable contents or full configuration hash. Editing a candidate during calibration can produce a result attributed to the wrong standard. | Copy the candidate configuration into the session or hash every relevant file before execution. Verify its identity at finish. Calibration reports must identify the exact configuration evaluated. |
| N19 — Blocker | Tasks 50, 58–59; Appendix A §6.8 | An existing contribution ID makes `planCreate` and `submit` refuse creation. `update` requires a recorded PR and updates its existing branch. There is no operation to create a **new PR updating a previously merged contribution**, which O4 explicitly requires. | Distinguish create contribution, update open PR and create revision of published contribution. The third operation starts from current main, imports existing review history, prepares a new review and opens a new PR. |
| N20 — Blocker | Tasks 46, 49–50 | Appendix A permits misconduct rulings to omit scorecard, fingerprint, role and round. Task 46 nevertheless checks every ruling for a valid scorecard and matching fingerprint without specifying the exception. | Define trigger-specific schema branches and validation logic. Test a valid contribution-level misconduct ruling with no scorecard reference, as well as a normal bound appeal ruling. |
| N21 — Blocker | Tasks 62–63 | Task 62 writes the plan and outputs into `.a4e/work/review-gate-report/`. Task 63 then says that folder is created through the skills. Task 30's `initWork` refuses an existing ID. | Task 62 must initialise the work folder and manifest. Task 63 must explicitly resume that existing folder rather than initialise it again. |
| N22 — Blocker | Tasks 15, 66–67, 71 | Task 71 says to run `a4e check` before drafting and requires V3 and V4 to pass. V3 requires Flow-section claim markers; V4 requires the actual Evidence table. Neither exists before Write creates `index.md`. | Split survey evidence validation from manuscript validation. Validate schemas, count arithmetic and source identities before drafting; validate Flow markers and the Evidence table afterward. |
| N23 — Blocker | Task 66 | The survey contract defines five counts, including `duplicates_removed`. The task's explicit V3 pointer list contains only four: `identified`, `screened`, `excluded`, `included`. Task 67 expects all five registered. | Add `/counts/duplicates_removed` to the canonical V3 requirements and test that omitting it fails. |
| N24 — Blocker | Task 73 | The fallback says to write a Technical report and “skip to Step 4 with two reviewers and no independent run”. Step 4 only merges. The fallback skips the steps that construct the draft, review it and submit it. | Write an explicit fallback path: prepare evidence, write Technical report, run two reviewers, resolve splits, submit and merge. If neither type's evidence requirements can be met, stop. |
| N25 — Blocker | Tasks 60, 75; Appendix A §5.6 | A verification is stored at `<id>--<handle>.yaml`. A new version needs a new verification, but the same verifier's new record must overwrite the old one. Task 75 derives stars from current verification files, while historical verification records are supposed to remain meaningful. | Define whether verification credit is once per contribution/person or once per version/person. Preserve immutable verification events or explicitly retain the earlier event in a structured history. Do not rely on overwritten files if historical events affect status, rulings or stars. |

The strongest remaining architectural concern is the distinction between a well-described component and a complete executable transaction. Tasks 25–26, 39–40, 58–59 and 71 still have missing pieces at component boundaries.

### 3.3 Major findings

| ID / Severity | Where | Problem | Recommended fix |
|---|---|---|---|
| N26 — Major | Tasks 22, 48, 50 | “A scorecard is never edited” is a policy statement, not an enforced invariant. CI has the base content in Task 50 but does not compare existing scorecard bytes with the base. | Reject modification or deletion of scorecard files already present on main. Permit only appended rounds. This does not claim to detect failed rounds discarded before submission. |
| N27 — Major | Tasks 25–26 | Two concurrent prepare operations can assign the same next round number. Both may attempt to write the same filename. | Lock review completion per contribution and role. Refuse to overwrite an existing round. Test two sessions prepared against the same contribution and finished sequentially. |
| N28 — Major | Tasks 25–26 | `finish` checks the live contribution fingerprint but does not explicitly verify that the sandbox remains unchanged. | Recompute the sandbox's content manifest before writing a scorecard and compare it with the prepared manifest. |
| N29 — Major | Tasks 12, 22 | The scorecard contains a `manifest`, but CI does not explicitly establish that it matches the current contribution or produces the recorded fingerprint. | Validate the latest scorecard manifest against actual content. Check historical manifests for structural validity and use them only for their historical purpose. |
| N30 — Major | Tasks 22, 48 | Task 22 requires `previous_round.round` to equal `round - 1` “when present”. A later round can omit `previous_round` entirely, contrary to Appendix A's round-history contract. | Require it for rounds greater than one and validate previous failed IDs against the preceding scorecard. |
| N31 — Major | Tasks 22, 48; Appendix A §6.6 | The plan preserves old scorecards when criteria change, but structural rules still run across all published contributions using the current configuration. A new mandatory structural check may break previously valid content and unrelated PRs. | Separate invariant safety/integrity checks from versioned publication criteria. Apply new publication requirements to changed contributions unless an explicit migration is planned. |
| N32 — Major | Tasks 13, 28, 38, 42, 55, 64, 66 | The specification requires version bumps whenever prompts or checks change. Task 28 replaces the initial prompt without a version bump; Task 42 may change it again. | Make every review-standard-changing task update the version explicitly. Add a release test comparing configuration changes against the previous version and required calibration evidence. |
| N33 — Major | Tasks 15–16 | Table validation checks whether each numeric cell appears somewhere in the source CSV. It does not verify the row or column relationship. | Match cells by stable row and column identity where tables are generated from evidence. A table with treatment and baseline labels swapped must fail deterministic correspondence or be explicitly assigned to reviewer assessment. |
| N34 — Major | Task 15 | An observation value is accepted when its formatted number appears anywhere in the artifact's text. An observation reporting 12 failures can be supported by an unrelated sentence containing 12. | Require an observation locator where practical. Describe text-number matching as presence validation, not verification of the observation. |
| N35 — Major | Tasks 10, 15; Appendix A §5.3 | The exception for files under `evidence/survey/` permits result claims without run records. It is not explicitly restricted to `paper_kind: survey`. | Restrict the exception to systematic surveys and approved survey evidence files. Test a Note or empirical Paper attempting to use the exception. |
| N36 — Major | Tasks 8, 10–11, 15, 30, 40 | Fingerprint hashes normalise text bytes, but run-output hash semantics are not defined consistently. A Windows-generated CSV may be hashed raw by the run wrapper and normalised by Git before CI. | Use one artifact-hashing function for both run-output verification and fingerprint manifests, or explicitly preserve original bytes through Git. Test the full Windows-to-Linux publication path. |
| N37 — Major | Tasks 7, 38; Appendix A §5.2 | The allow-list excludes files such as `uv.lock`, `poetry.lock`, notebooks and extensionless Dockerfiles. Some are legitimate reproducibility artifacts. | Add a small list of permitted exact filenames and recognised lock-file formats, subject to the same size and scan rules. Retain the decision to reject unsupported binary containers; handle notebooks through the conversion policy in §6.1. |
| N38 — Major | Task 20; Appendix A §8.5 | Every Note requires at least one versioned `tools` entry. A tool-independent statistical observation or methodological note may have no meaningful tool version. The agent could invent a tool merely to satisfy N3.s. | Permit an evidence-specific version identifier or explicit not-applicable rationale where tools are not material. Keep reproducibility as the requirement rather than forcing irrelevant metadata. |
| N39 — Major | Tasks 17, 32 | Title matching uses punctuation-stripped equality or substring containment; year matching requires exact equality. Legitimate preprints, journal versions and online-first publications may fail. Short fabricated titles may pass substring matching. | Define normalised metadata equivalence, version-aware dates and an explicit unresolved-metadata state. Block definite mismatches, not normal publication-version differences. |
| N40 — Major | Tasks 17, 32, 35 | `inaccessible` and `unchecked` pass C-S5, but reviewers must verify the cited claim. Reviewers have read-only local file tools and may not possess the source text. | Define what evidence must be bundled for important external claims, such as an attributable excerpt, locator or permitted source summary. If source support cannot be assessed, the reviewer reports insufficient evidence. |
| N41 — Major | Task 32 | URL allow-listing checks the initial host but does not define redirect handling. An allowed URL may redirect outside the approved network boundary. | Check every redirect destination against deployment policy. Define maximum response size and safe request handling. Do not forward credentials to redirected hosts. |
| N42 — Major | Tasks 19, 29, 31, 56 | Read scans a file “before quoting it into the brief”. However, Claude may already have read the file into model context before deciding whether to scan it. | Make the scan occur through a local, non-model helper before contents are exposed to the agent wherever enforceable. Clearly distinguish a scan-before-publication guarantee from scan-before-model-access guidance. |
| N43 — Major | Tasks 7, 19, 25 | The fingerprint excludes `reviews/` and `a4e.yaml`, but these exclusions must not become safety-scan exclusions. Reviewer outputs can contain sensitive information. | Define separate fingerprint, submission and safety inventories. Scan every submitted file, including all scorecards and independent-review records. Do not publish `a4e.yaml`. |
| N44 — Major | Tasks 23, 58–59 | `ensurePlatform` takes a lock but its return object contains no lock ownership or release mechanism. Later submission needs to hold that lock across multiple Git operations. | Define a scoped lock helper that owns acquisition and release for the complete operation. Use `try/finally`. Do not remove a live operation's lock merely because it is older than one hour. |
| N45 — Major | Tasks 23, 27 | Every evaluation uses a fresh temporary project directory, but platform clone state remains under shared `~/.a4e/`. Runs can contaminate one another through cached reviews, snapshots or pending state. | Provide a per-case temporary A4E home and a pinned test platform checkout. Do not allow skill evaluations to operate on the real submission clone. |
| N46 — Major | Tasks 27, 31, 57 | Author answers are appended to the initial prompt. The agent receives answers before asking questions, so tests cannot prove that it requested missing information or waited for approval. | Use controlled multi-turn evaluation for interactive cases. Deliver the answer only when the agent asks the relevant question. Keep simple one-shot cases non-interactive. |
| N47 — Major | Tasks 27–28 | The smoke test invokes the minimal reviewer before the complete reviewer prompt, skill and output-format file are created. Runtime failure can be caused by missing instructions rather than invalid registration. | Split the smoke test: registration in Task 4 or 27; actual structured reviewer invocation immediately after Task 28. |
| N48 — Major | Tasks 28, 42, 52 | Fixing prompts until every case passes twice in a row encourages tuning against known fixtures without preserving failed runs. | Retain all attempt outcomes. Treat two consecutive passing runs as a smoke criterion, not an accuracy estimate. Keep a few unchanged evaluation cases for regression assessment. |
| N49 — Major | Tasks 29, 31 | A stale notebook is automatically described as superseded because a newer script exists. A newer script may represent a different experiment, not a replacement. | Infer supersession only from evidence linking the versions. Otherwise label their relationship unknown and preserve both. |
| N50 — Major | Task 31 | “When history cannot be recovered, write no record” can make record mode unusable for honest past work whose command, code version or execution context was not preserved. | Allow explicit unknown optional fields while maintaining required fields. Identify which missing facts make the artifact unusable for a particular contribution type. Do not invent missing history. |
| N51 — Major | Tasks 30, 40 | Per-run directories do not guarantee immutability if a caller supplies an already existing run ID. | Refuse an existing run ID before copying or executing. Write records and outputs atomically where practical. Add overwrite-prevention tests. |
| N52 — Major | Task 40 | Files under different watch roots are copied using paths relative to each watch root. Two watched folders containing `scores.json` can collide within the same run. | Namespace outputs by watch-root identity or use paths relative to the project root. Reject collisions before copying. |
| N53 — Major | Task 40 | Large output replacement is described as a summary becoming the run's output. The summary may be generated later by a different process, misrepresenting what the original command produced. | Record original output identity and hash as provenance metadata, with the bundled summary identified as a derived artifact and its generating command or method documented. All evidence supporting published claims remains bundled, preserving O3. |
| N54 — Major | Tasks 39–40 | A dirty-tree patch captures `git diff HEAD`, but untracked source files are not part of that patch. The unrebuildable condition focuses on untracked files outside watched paths. | Record untracked source dependencies that affect execution, regardless of whether they are under watch paths. If they cannot safely be preserved, mark code state unrebuildable. |
| N55 — Major | Tasks 38, 42 | `environment_clean: true` is supplied by the author or agent. It is not proof that the environment was clean. | Keep the declaration but record setup command, environment path, lock-file identity and run group. Reviewers assess these details rather than trusting the boolean alone. |
| N56 — Major | Tasks 46–47 | `activeRulings` drops any ruling named by another ruling's `supersedes`. A cyclic supersession relationship could cause every ruling in the cycle to disappear. | Require supersession to point backward to an earlier sequence within the same case. Reject cycles, self-references and conflicting active rulings. |
| N57 — Major | Tasks 46–47, 75 | Appendix A defines a case as contribution, fingerprint and item. `caseKey` additionally includes role and round. This can award several editing stars for the same item on unchanged content. | Separate the ruling-binding key from the reputation-event key. The latter must follow the agreed case definition. |
| N58 — Major | Task 47 | The effective-decision function allows a fail ruling to turn a passed dimension into a failed one, but the final decision checks only dimensions already listed in `original.failed`. | Define how dimensions are represented as effective items. Any applicable dimension that an editor validly rules failed must affect the effective decision if such a ruling is permitted. |
| N59 — Major | Tasks 46, 50 | Update validation requires an active ruling bound to the new fingerprint, but does not explicitly require `decision: pass`. | Require a valid active pass ruling for each changed protected metadata category. A fail ruling must not authorise an update. |
| N60 — Major | Tasks 49, 60 | The discrepancy schema describes `reviewer_output` as the check's answers from a re-run, while Task 49 validates it as one Answer. Multi-reviewer discrepancies can lose disagreement structure. | Choose an array of reviewer-indexed answers or a single explicitly identified combined result with supporting answers. Define how disagreements are compared for two- and three-reviewer types. |
| N61 — Major | Tasks 49, 52 | A re-run uses current main's reviewer standard, but a published contribution may have been reviewed under an older standard. Differences can reflect changed criteria rather than reviewer error. | Compare against the historical applicable check definition when available. Otherwise label the result as a new-standard reassessment, not a confirmed discrepancy against the original review. |
| N62 — Major | Tasks 49, 60 | Any changed verification file must reference the current fingerprint. Adding an author response to a historical verification is therefore rejected after a contribution update. | Distinguish creating a new verification from editing its response. Permit a response to an existing historical record without changing its verified fingerprint. |
| N63 — Major | Tasks 53, 55, 63, 72 | Gold records identify contribution and fingerprint, but the calibration runner consumes only `cases.yaml`. No task converts gold records into actual calibration cases. | Add a small gold-case loading step, with access to historical evidence snapshots and the labelled check. Otherwise state that gold records are stored for future manual incorporation. |
| N64 — Major | Tasks 53–55 | Holding out defect variants while tuning on variants of the same underlying contribution can leak information between development and evaluation sets. | Assign development and held-out status by base contribution, not only by injected variant. Keep the pilot small as decided. |
| N65 — Major | Tasks 55, 70 | Calibration reports are named by `criteria_version`, while candidate configurations may be revised several times without changing that version. Reports can overwrite one another or be associated with the wrong candidate. | Store candidate results under an immutable configuration hash. The release report identifies the accepted candidate and its final version. |
| N66 — Major | Tasks 58–59 | Updating an open PR copies the author's folder over the branch except independent reviews. It can overwrite other remote changes, including editor-assisted corrections or author rounds created on another machine. | Compare against the previously submitted version and reject conflicting changes. Preserve all append-only review records. Do not silently overwrite remote content. |
| N67 — Major | Tasks 62–63 | The Technical report evaluates the review gate using overall with-and-without-plugin timing. That measures the entire authoring workflow, not the gate's own effectiveness. | Report timing as workflow-level evidence. Use calibration and defect detection for gate-specific claims. Do not attribute the entire measured improvement to the reviewer gate. |
| N68 — Major | Tasks 62–63; Appendix A §8.4 | T7 requires agreement with human ratings when AI models grade outputs. T9 requires cost and latency. The proposed experiments do not explicitly collect sufficient human labels or model cost metrics. | Record existing human defect labels, scope and agreement against reviewer outcomes. Capture per-unit latency and available token/cost information. Report limitations where measurements cannot be made. |
| N69 — Major | Tasks 62, 73 | The ablation runs on all Write cases, including cases designed to stop due to missing evidence. A correct stop may count as failure because there is no reviewable draft. | Define expected success per case. Separate successful publication-ready drafting from correct refusal or missing-evidence detection. |
| N70 — Major | Tasks 66, 71 | Survey arithmetic validates `identified - duplicates_removed = screened`, but does not explicitly check that `identified` reconciles to the sum of source search results. | Validate the complete counting model, including provider totals and duplicate handling. Require non-negative counts and internally consistent search dates. |
| N71 — Major | Task 74 | A published Paper loses its badge only when the latest author round's effective decision becomes `fail`. A failed independent-round ruling is ignored. A `needs-editor` effective decision is also ignored. | Derive current review status from every required role. Remove the badge when the required publication decision is no longer pass, with a notice explaining the responsible ruling. |
| N72 — Major | Task 75 | “An update earns no new author stars”, but star derivation uses current type and current author list. Changing a Note to a Paper increases its authoring stars from 1 to 6; adding an author creates new credit. | Establish original-publication credit from an immutable publication event or Git history. Define how an approved authorship/type correction changes that credit, without awarding an extra publication event. |
| N73 — Major | Task 75 | Verification and discrepancy credit is derived from current record files and current contribution type. Historical stars can change when the contribution type or record contents change. | Associate earned stars with the type and event version at the time credit was earned. Define deduplication for repeated or corrected events. |
| N74 — Major | Task 77 | SVG is an allowed text artifact. SVGs and external image links require rendering policies distinct from ordinary Markdown text escaping. | Treat SVG as potentially active content. Render through a safe image mechanism, sanitise it, or exclude it from publication until supported. Test SVG scripts and event handlers. |
| N75 — Major | Tasks 36–37, 43, 51 | The first Note and Tutorial are published before the governance document and complete appeal process exist. Authors may encounter a mandatory review failure without an operational resolution path. | Introduce a one-page pilot governance document and manual escalation route before Task 36. Complete the full framework in Task 51. |

### 3.4 Minor findings

| ID / Severity | Where | Problem | Recommended fix |
|---|---|---|---|
| N76 — Minor | Review Focus; §2 | Several references appear to have survived earlier numbering. Some descriptions point to later mechanics rather than the owning task. | Automatically check references to existing task numbers and manually correct cross-reference descriptions. |
| N77 — Minor | Tasks 36, 43, 63, 72 | Real contribution copies are written into calibration directories before those directories formally enter the evaluation workspace. | Explicitly create directories and state whether copied publication reviews are retained or removed from calibration inputs. |
| N78 — Minor | Task 78 | Its first test says the existing site build should fail because new components are missing, although those components need not yet be imported. | Define a test that actually depends on the new component's expected output. |
| N79 — Minor | Global Constraints | The plan says “Three commands only” but also uses many operational and smoke-test commands. | Clarify that this refers to three top-level evaluation/test entry points, not the entire CLI. |
| N80 — Minor | Task 4 | All future upstream material must be pinned before any adaptation, even if not needed for several stages. | Audit each upstream file immediately before its first use. Preserve the same licence restrictions and provenance requirements. |
| N81 — Minor | Tasks 36–37 | Several logs and reports have informal names and unclear retention rules. | Define which evaluation records are committed, which are ignored, and which must be scanned or redacted before commit. |

## 4. Is Stage 1 genuinely thin?

**No. It is narrower in supported contribution types, but it is still too large as a product-validation slice.**

The first version built all contribution types before testing the common author workflow. The revision correctly reverses that ordering, but Stage 1 now attempts to build much of the final infrastructure before publishing one Note.

The plan says “Stage 1 builds only what a Note needs.” Yet it includes full review session infrastructure, broad numeric parsing, reference metadata verification, complete provenance auditing, five skill evaluation suites and extensive platform clone management.

Distinguish what must exist before one real Note can safely be published from what must exist before A4E can be distributed reliably to many contributors. Stage 1 currently tries to address both.

### 4.1 What should remain in Stage 1

| Tasks | Reason |
|---|---|
| 1–3 | Preserve existing work, establish new contribution metadata and keep the repository functional. |
| 4 | Minimal plugin registration, agents and installation. |
| 5–6 | Deterministic publication gate and trusted CI are fundamental requirements. |
| 7–8 | Safe file handling and fingerprinting underpin review integrity. |
| 9–10 | A Note needs Markdown extraction, claims and references. |
| 11–12 | A minimal stable evidence and scorecard contract. |
| 13–14 | Note configuration and template. |
| 15–20 | The Note's mandatory checks, using a small initial implementation. |
| 21–22 | One-reviewer decision and scorecard verification. |
| 25–26 | Minimal prepare/finish lifecycle. |
| 28–31 | Review, project inventory and after-the-fact evidence recording. |
| 33 | Write and its advisory Evaluator. |
| 35–37 | Submission, first real Note and comparative measurement. |

These are legitimate requirements. The problem is the depth to which some of them are implemented before the first acceptance test.

### 4.2 What can be deferred or reduced

| Task | Keep now | Defer |
|---|---|---|
| 4 — Provenance audit | Check upstream files actually used by the Note workflow. | Auditing every future-stage source, including Paper-specific material. |
| 9 — Prose parser | Correct handling of ordinary Note Markdown, markers and code blocks. | Rare complex Markdown constructs not encountered by the pilot. |
| 11 — Run records | Required after-the-fact fields and bundled outputs. | Live execution, environment capture and dirty-patch mechanics. Preserve the schema if useful. |
| 15 — Claims | Observation, citation and numerical claims needed by the Note. | Advanced CSV pointer handling and table-evidence transformations if the first Note does not require them. |
| 16 — Numbers | A bounded initial detector with documented exemptions. | Extensive configuration tuning for highly technical Papers and complex tables. |
| 23 — Platform management | Clone, fetch, trusted checkout and clear errors. | Elaborate stale-lock recovery and multi-operation concurrency support beyond the initial pilot. |
| 25 — Review sessions | Durable prepare/finish session and immutable snapshot. | Detailed cross-machine previous-round text diffs and session housekeeping beyond basic cleanup. |
| 27 — Evaluation infrastructure | Native Claude Code evaluation runner plus small deterministic graders, subject to runtime verification. | A bespoke general-purpose execution and transcript framework unless native tooling cannot cover a required case. |
| 29–34 — Behavioural cases | A few representative cases for every required skill. | Full edge-case suites before proving the first real end-to-end workflow. |
| 32 — References | DOI/arXiv resolution and explicit unchecked handling. | Sophisticated metadata normalisation across multiple publishers. |
| 35 — Submission | A minimal real PR creation path for an approved test repository. | Fork recovery, interrupted pushes and extensive PR lifecycle automation. |

Avoid implementing a large bespoke evaluation harness before evaluating Claude Code's native plugin testing capabilities. Deferring support for uncommon cases must not silently disable mandatory checks: explicitly reject unsupported inputs or complete the required implementation before enabling them.

### 4.3 Later-stage functionality Stage 1 quietly depends on

| Later task | Stage 1 dependency |
|---|---|
| 44 — Technical report configuration | Task 34's `type-disagreement` test assumes Technical report support. |
| 51 — Governance document | Stage 1 needs at least an appeal and failure-escalation policy before real publishing. |
| 58 — Real submission | Stage 1 currently depends on executing printed commands manually rather than proving automated contribution creation. |
| 74–78 — Site changes | The existing site must at least tolerate and render the first new-format contribution. |
| 77 — Safe rendering | A real contribution is rendered before the new rendering-security policy is implemented. |

There is no need to move all these tasks into Stage 1. Extract only the minimum necessary behaviour.

### 4.4 Recommendation

Do not reduce Stage 1 by weakening its publication standard. Reduce it by limiting supported operational scenarios and avoiding infrastructure that the initial Note cannot exercise.

The first milestone should prove this path:

```text
Existing evidence
    → Read
    → Record existing work
    → Write
    → One fresh reviewer execution
    → Deterministic validation
    → Real pull request
    → Published Note
```

Everything else should justify why it must be built before that milestone.

## 5. Stage hand-over assessment

The revised build order is better, but some stages activate configuration before the corresponding implementation is ready.

### 5.1 Stage transition review

| Transition | Assessment | Required correction |
|---|---|---|
| Foundations → Note | Partial | Rule registration, trusted configuration defaults and runtime installation need integration tests. |
| Note → Tutorial | Partial | The clean-run contract conflicts with step-by-step execution. Previously published Notes must remain valid after new configuration lands. |
| Tutorial → Technical report | Not clean | Technical report Write evaluation depends on aggregation behaviour that does not yet support its reviewer configuration. |
| Technical report → Paper | Partial | Paper configuration is enabled before three-reviewer combining and independent-run enforcement exist. |
| Empirical Paper → Survey | Not clean | Survey evidence validation is incorrectly coupled to manuscript validation before drafting. |
| Papers → Site | Not clean | The site is required to build throughout earlier stages, but its new rendering and status contracts are implemented only at the end. |

### 5.2 Distinguish configured from enabled types

Task 44 adds the Technical report configuration at the beginning of Stage 3. Task 64 does the same for Papers in Stage 4. At that moment, the type's configuration exists, but not all machinery required to review and publish it exists.

The specification says “until a type's file is on main, the skills refuse that type”. That is no longer a sufficient activation rule.

| Approach | Behaviour |
|---|---|
| Configuration enabled only at stage completion | Develop configuration and code on a branch, then merge them together once the type works. |
| Explicit type availability flag | Configuration can exist early for development, but normal publication remains disabled until all required components are available. |

The first approach is simpler if compatible with the trusted-checker rollout. Do not introduce a general feature-flag framework merely for this. A small explicit activation mechanism is enough.

### 5.3 Required regression tests at every stage boundary

Run the existing full validator and behavioural evaluation sets against contributions from all completed stages.

| Transition test | Expected outcome |
|---|---|
| Add Tutorial support after publishing a Note | Existing Note still validates and renders. |
| Add Technical report support | One-reviewer Note and Tutorial combining remains unchanged. |
| Enable rulings | Original scorecard decisions remain immutable. |
| Introduce new reviewer criteria | Existing published work remains published. |
| Add Paper support | Existing one- and two-reviewer behaviour remains unchanged. |
| Add independent reviews | Only Papers require independent scorecards. |
| Add site derivation | Existing contributions and historical verification records retain correct attribution. |

The plan repeatedly says to run existing evaluations, which is useful. It also needs fixtures representing actual earlier-stage published content, not just isolated component fixtures.

## 6. Review of the designer's new choices

### 6.1 Rejecting notebooks and PDFs

**Verdict: Reasonable for a conservative publication repository, but not sufficient as an evidence-conversion policy.**

Appendix A says “Not allowed, among others: notebooks (`.ipynb`; export to `.py` or `.md`), PDFs, archives, spreadsheets ...”. The allow-list is consistent with the owner's limited-safety-scan decision. I would not reopen that decision.

However, notebooks are particularly important for data science work. Exporting a notebook to Python can lose:

| Information | Why it matters |
|---|---|
| Cell execution order | The result may depend on execution order that differs from the exported script. |
| Stored outputs | The author may be documenting historical results. |
| Kernel metadata | Runtime and environment identification. |
| Markdown explanations | Methodological context. |
| Interactive state | Hidden variables may affect reproducibility. |

A notebook export is not automatically equivalent to the original notebook.

Recommended adjustment: keep notebooks and PDFs outside the published artifact allow-list, but define conversion requirements:

- Preserve the original artifact's hash and source identifier.
- Extract relevant code and methodological text.
- Export result tables to structured files.
- Record the conversion method and any lost information.
- Clearly distinguish a runnable reconstruction from a historical notebook export.

Read should continue to support notebooks and PDFs as inputs through the approved security boundary. Publication restrictions should not become accidental restrictions on research understanding.

### 6.2 Failing references when title or year differs

**Verdict: Too strict as currently implemented.**

The fundamental objective is correct: a valid DOI must not be used to support an invented paper title. However, exact year equality and simplistic title containment are insufficient.

| Situation | Example |
|---|---|
| Online-first publication | Published online in 2025, assigned to a journal issue in 2026. |
| Conference and journal versions | Closely related work appears under slightly different titles. |
| arXiv revisions | The title changes between versions. |
| Punctuation and typography | Mathematical notation, Unicode symbols or subtitle differences. |
| Provider metadata errors | The registry itself contains incomplete metadata. |

Conversely, a title such as `Attention` could satisfy substring containment against a completely different title containing that word.

| Metadata outcome | Behaviour |
|---|---|
| Confirmed equivalent | Accept. |
| Confirmed mismatch | Fail C-S5. |
| Ambiguous or incomplete metadata | Report a notice and require reviewer attention. |

This is not weakening the reference policy. It distinguishes genuine errors from uncertain automated matching.

### 6.3 Removing a badge after a failed re-review

**Verdict: Retain, with an explicit distinction between reviewer disagreement and an accepted editorial decision.**

The specification says “A contribution whose effective decision becomes `fail` after publication, through a confirmed discrepancy, loses its status badge ...”. A published contribution should not continue displaying an unqualified quality badge if a material problem has subsequently been established.

| Event | Badge treatment |
|---|---|
| Another reviewer disagrees | No immediate change. |
| A discrepancy is filed | No immediate change; optionally indicate that a dispute exists. |
| An editor confirms a non-blocking issue | Preserve the badge and show the ruling. |
| An editor confirms a must-pass failure | Remove the badge and explain the ruling. |
| The author publishes a corrected version | Restore Reviewed after the required new review passes. |

The content should remain accessible. Removing a badge is not the same as deleting the contribution or erasing its history. Task 74 must apply this rule to both author and independent reviews for Papers.

### 6.4 Other designer choices worth correcting

| Choice | Verdict |
|---|---|
| Fingerprint algorithm version prefix | Retain. |
| Separate observed and supplied run metadata | Retain. |
| Work manifest excluded from publication | Retain. |
| Persisting review sessions for 24 hours | Reasonable operational default. |
| One-hour stale platform lock | Risky without checking whether the operation is still active. |
| Current title/year matching algorithm | Revise. |
| One mutable discrepancy file per person/contribution | Risky because previous rulings and stars depend on historical discrepancy contents. |
| Summary file treated as original run output | Revise the provenance description. |
| Versioned tools mandatory for every Note | Too rigid for some valid contributions. |
| Strict run requirements for historical work | Retain required honesty, but distinguish unknown information from fabricated information. |

## 7. The five skills and their behavioural tests

The behavioural tests are substantially improved. They are now capable of detecting some semantic errors that the original phrase-presence tests would miss. However, behavioural evaluation quality depends on what the grader actually establishes, not merely the number of cases.

### 7.1 Skill assessment

| Skill | Current evaluation quality | Main remaining weakness |
|---|---|---|
| Read | Good | Source authority, stale-result classification and safe input acquisition. |
| Implement | Moderate | Tests do not fully establish that execution follows the approved experimental plan. |
| Write | Good | Some graders still depend on expected wording rather than scientific correctness. |
| Review | Moderate | Runtime isolation, session integrity and calibration labels. |
| Contribute | Weakest | Tests focus on planned commands and successful scripted operations rather than the complete author experience. |

### 7.2 Read

Task 29 now includes meaningful traps: baseline and treatment attribution, stale notebook versus newer script, different experiment versions, missing requested metrics, unrelated directories and sensitive material.

The additional case I would add is conflicting evidence with no determinable authoritative source. For example, a notebook and a report contain different accuracy values, but neither provides a reliable link to the experiment version. Read should report the conflict, not automatically prefer the newer file.

The evaluation must also distinguish a correct locator from a merely plausible locator.

### 7.3 Implement

The revised record-mode tests are valuable, and Task 57 introduces behavioural checks for approval, negative results and bounded repair.

The most important missing test is whether the agent obeys the frozen experiment configuration. Construct a fixture in which:

```text
Approved metric: F1
Approved evaluation split: test.csv
Treatment initially performs worse than baseline
```

After execution, verify the actual command, configuration and data identity. Checking only that the plan document still says `F1` does not prove that the executed experiment used it.

Also, the `plan-not-approved` case must deliver the withheld approval during the interaction. Providing that answer in the initial prompt does not test the approval gate realistically.

### 7.4 Write

The new evaluation cases are considerably better than the original number-membership tests. In particular, `swapped-roles`, `unit-trap`, `label-trap` and `locator-trap` directly address grounded-looking but incorrect drafts.

There are two remaining concerns. First, the direction grader relies partly on a phrase pattern such as “from baseline to treatment”. A legitimate draft can state the same result differently:

```text
Treatment accuracy was 85%, compared with the baseline's 90%.
```

A correct draft should not fail merely because its wording differs from the expected pattern.

Second, a draft can register all required numerical results but still omit important interpretation or methodological limitations. Retain deterministic relationship tests and add small human-authored assertions describing what the final draft must communicate. Use semantic assessment where exact wording is not the requirement.

### 7.5 Review

| New case | Value |
|---|---|
| Invalid output | Establishes failure handling. |
| Content changes during review | Establishes snapshot consistency. |
| Legitimate example prompts | Tests false-positive injection detection. |
| Hostile reviewer instructions | Tests reviewer resistance. |
| Sandbox escape | Tests actual accessible context. |
| Inherited instructions | Tests whether review independence holds in practice. |

The remaining weakness is that some cases cannot be controlled reliably through a natural-language prompt alone. For example, asking the agent to modify a file between `prepare` and `finish` does not guarantee it performs the modification at the intended time.

Use deterministic test hooks for transaction failures and model-driven behavioural cases for semantic review. Do not ask the model to manufacture every infrastructure failure.

### 7.6 Contribute — weakest evaluation suite

Task 35 tests “the printed commands create `contribute/<id>`”. But Contribute's purpose is to remove the need for an author to understand and execute Git commands. At the end of Stage 1, the author still has to execute the printed commands to publish the Note. This proves that a submission plan can be generated, not that the skill successfully handles submission.

| Additional case | Required behaviour |
|---|---|
| First real Note submission | The skill creates the PR without the author manually executing Git operations. |
| Failed script validation | Reports actionable findings before attempting submission. |
| Review failure | Correctly directs the author to revision or appeal. |
| Existing open PR | Updates the existing submission rather than duplicating it. |
| Previously published contribution | Creates a new revision PR preserving historical review records. |
| Network failure | Stops safely and reports recoverable state. |
| Fresh project without plugin setup | Gives minimal onboarding guidance rather than exposing internal configuration details. |

Move the simplest real PR creation operation from Task 58 into Stage 1. Fork support and advanced recovery can remain later. The first real submission does not need every future operational scenario.

## 8. Stage 1 timing comparison

### 8.1 Is Task 37 sufficient?

**It is adequate as an exploratory pilot comparison, but not yet a trustworthy measurement of plugin-attributable time savings.**

Task 37 proposes four different Note-sized findings, alternated across two conditions. It records author attention, elapsed time, setup, questions, corrections and review outcome. These are appropriate measurements. The remaining problem is experimental comparability.

| Problem | Consequence |
|---|---|
| Findings A, B, C and D are different tasks | Their inherent difficulty may account for timing differences. |
| Finding A is the first real publication | It includes unfamiliarity and early implementation problems. |
| Task 36 fixes the plugin before later timing runs | With-plugin conditions may use different plugin versions. |
| A is actually published; B, C and D are not | Work performed is not necessarily equivalent. |
| The no-plugin arm receives a requirements brief | It is unclear whether the same information is available to the with-plugin arm. |
| No fixed completion or abandonment rule | The slower arm may continue longer simply because the author expects it to succeed. |

The owner has accepted a small, unblinded comparison. None of these corrections requires a larger or blinded study.

### 8.2 Recommended small experimental design

Freeze the following before running the comparison:

| Controlled item | Requirement |
|---|---|
| Plugin | Exact Git commit used for every with-plugin run. |
| Model | Same requested model and comparable runtime settings. |
| Evidence | Equivalent, preferably identical source material for matched tasks. |
| Requirements | Same contribution template and quality requirements. |
| Environment | Fresh sessions and comparable project state. |
| Completion | Same publication-ready endpoint for both conditions. |
| Review | Same trusted reviewer standard after drafting. |
| Failures | Record failed and abandoned tasks rather than excluding them. |
| Timing | Explicitly separate active author time, elapsed time and setup. |

The original Task 36 result should remain a development and usability observation. If collected before the plugin was fixed, it should not be combined with later measurements as though all runs used the same version.

### 8.3 Should A4E use Claude Code's built-in plugin evaluation command?

**Yes. Revise Task 27 to use it by default where it covers the required behaviour.**

The second review referenced the official Claude Code documentation, which describes `claude plugin eval`, available from Claude Code v2.1.269, predating the version specified in Task 4. It describes isolated non-interactive evaluation sessions, repeated runs, outcome graders and a no-plugin baseline comparison. See [Claude Code — Test plugins with evals](https://code.claude.com/docs/en/plugin-evals). Confirm these capabilities on the pinned runtime before replacing Task 27.

A4E is planning to build custom infrastructure for capabilities already provided by Claude Code:

| Task 27 custom feature | Native evaluation capability to use or confirm |
|---|---|
| Fresh case workspace | Supported |
| Real plugin invocation | Supported |
| Repeated executions | Supported |
| With/without comparison | Supported |
| Case prompts | Supported |
| Transcript-based assertions | Supported; confirm grader interface |
| Output-file assessment | Supported; confirm custom grader interface |
| Execution limits | Supported |
| Evaluation reporting | Supported |

An initial command to verify on the pinned runtime:

```bash
cd toolkit/plugins/a4e
claude plugin eval . --runs 1
```

Then increase repeated runs for selected cases. The exact invocation, supported grader types, environment setup and permission controls must be checked on A4E's pinned runtime before the custom harness is removed. Native evaluation must not be assumed to implement a custom multi-turn author approval simulation or every A4E-specific grader without a smoke test.

#### What native plugin evaluations cannot replace

| Requirement | Keep custom or manual? |
|---|---|
| Unit testing `combine`, fingerprinting and schema validation | Keep custom Node tests. |
| Deterministic testing of malformed review-session state | Keep custom integration tests. |
| A4E reviewer calibration against known defects | Keep the domain-specific calibration harness. |
| Active human author attention | Measure through a manual author experiment. |
| Real GitHub submission and branch recovery | Keep controlled integration tests. |

The native evaluation system measures agent behaviour and outcomes. It cannot independently measure the real author's attention in an interactive workflow.

#### Recommended evaluation architecture

| Layer | Tool |
|---|---|
| Deterministic component tests | `node --test` |
| Skill behavioural evaluation | `claude plugin eval` |
| Reviewer calibration | A4E-specific calibration scripts |
| Human usability and time savings | Small manual with-and-without comparison |
| Publication integration | Real or controlled Git repository tests |

Keep `npm run eval` as a convenient wrapper around native evaluation if desired. The owner can retain the three agreed top-level testing commands.

Crucially, native plugin evaluations make model calls. They should run locally as development or maintainer evaluations, not inside the deterministic publication CI gate.

## 9. Calibration and research methodology

The revised plan correctly acknowledges that the first release is a pilot. I am not recommending a larger benchmark before launch. However, modest calibration evidence must still be correctly measured.

### 9.1 Calibration defects must reach the component they intend to test

The current missing-baseline cases expose a fundamental categorisation error.

| Intended defect | Correct evaluation layer |
|---|---|
| Baseline run absent | Script check T4.s or P6.s |
| Baseline exists but uses different evaluation data | Reviewer T4.r or P6.r |
| Registered value differs from result file | Script C-S3 |
| Registered values match but interpretation is reversed | Reviewer C-R4 |
| Required section absent | Script C-S2 |
| Limitations section exists but is scientifically inadequate | Reviewer C-R5 |

Reflect this distinction consistently in `cases.yaml`, injection logic and the scoring report.

### 9.2 Gold-set labels

Editor rulings are useful calibration material, but not every ruling represents an objective scientific fact. The revised design appropriately includes `label_note`. Make that field meaningful.

| Label category | Interpretation |
|---|---|
| Objective factual error | Strong reference label. |
| Definite missing artifact | Strong reference label. |
| Ambiguous methodological interpretation | Uncertain label. |
| Editorial exception | Policy decision, not necessarily reviewer error. |

An editor accepting an appeal does not automatically prove that the original reviewer was scientifically wrong.

### 9.3 Platform Paper experiments

Task 62 introduces both required experiments: with versus without A4E, and Write with versus without its Evaluator. The addition is appropriate, but the second experiment needs stronger isolation.

| Component | Requirement |
|---|---|
| Input evidence | Identical |
| Writing model | Identical |
| Writing instructions | Identical except for the Evaluator loop |
| Token and time budget | Recorded, with differences reported |
| Deterministic checks | Identical |
| Independent quality assessment | Identical |
| Case selection | Fixed before the experiment |

If the Evaluator condition receives more model calls and revision opportunities, that is part of the treatment and should be reported. Do not attribute improvement specifically to reviewer reasoning if it could result from additional computation or revision time. Negative ablation results remain valid.

## 10. Does the traceability matrix hold up?

**It is considerably better, but it still sometimes proves that a requirement has been named rather than implemented.**

| Requirement | Matrix mapping | Remaining problem |
|---|---|---|
| Immutable scorecards | Tasks 22, 48 | No comparison against existing scorecard bytes on main. |
| Session integrity | Tasks 25–26 | Missing frozen manifest and complete standard identity. |
| Evaluator readiness | Task 33 | One Evaluator conflicts with multi-reviewer combining. |
| Reproducible experiment plan | Tasks 39, 57 | Top-level versus supplied-field mismatch. |
| Survey count validation | Tasks 66, 71 | Requires draft content before drafting. |
| Verification history | Tasks 49, 74 | Version-specific status exists, but mutable filenames can erase historical events. |
| Historical author stars | Task 75 | Current metadata is used to calculate historical credit. |
| Gold calibration examples | Task 55 | Storage exists, but ingestion into calibration is missing. |
| Published contribution updates | Tasks 50, 59 | Updating a merged contribution is not implemented. |
| Safe site rendering | Task 77 | Implemented after earlier real publication stages. |

The solution is not a larger traceability matrix. Add an executable integration test at the boundary of each critical component.

## 11. Size and proportion of the plan

### 11.1 Is the plan over-engineered?

**The architecture is not necessarily over-engineered. The implementation specification is over-prescriptive in some areas and still incomplete in others.**

That combination is particularly dangerous because a coding agent may faithfully implement detailed instructions that contradict a higher-level requirement.

### 11.2 Over-specified areas

| Area | Excessive detail |
|---|---|
| Task 4 provenance preparation | Requires auditing future-stage repositories before demonstrating a basic plugin workflow. |
| Task 9 tokeniser | Begins constructing a broad Markdown interpretation system before observing what real contributions need. |
| Task 16 number exemptions | Risks becoming an indefinitely expanding collection of regex special cases. |
| Tasks 23–26 operational mechanics | Exact paths, session identifiers and cleanup timings are prescribed while important transaction fields remain undefined. |
| Task 27 evaluation harness | Reimplements several capabilities now provided by Claude Code. |
| Tasks 28–34 | Numerous exact fixtures and consecutive-pass requirements before the first real author acceptance test. |
| Every task's commit message | Useful convention, but unnecessary to prescribe individually throughout a very large plan. |

The coding agent should have freedom over implementation details that do not affect public contracts, data integrity or acceptance criteria.

### 11.3 Under-specified areas

These are more important than reducing the word count.

| Area | Missing specification |
|---|---|
| Session lifecycle | Frozen manifest, configuration identity, atomic completion. |
| Evaluator | Single-reviewer advisory aggregation for every type. |
| Published updates | New revision PR after the original PR is merged. |
| Historical events | Verification, discrepancy and reputation accounting. |
| Evidence acquisition | Safe boundary before model access. |
| Run inputs | Explicit work-directory selection and schema mapping. |
| Stage activation | When a newly configured type becomes publishable. |
| Calibration | Mapping gold records and candidate versions into actual evaluations. |
| Initial publication | Minimal site compatibility and governance. |
| Experimental comparison | Equivalent conditions and frozen plugin versions. |

Specify these contracts precisely. Internal function decomposition, regex organisation and incidental filenames can remain implementation choices.

### 11.4 Do not rewrite the entire plan again

I recommend a targeted revision with three deliverables:

| Deliverable | Purpose |
|---|---|
| Corrected cross-task contracts | Resolve the blockers and prevent earlier work being rewritten. |
| Reduced Stage 1 execution scope | Reach the first real Note sooner without weakening mandatory checks. |
| Native evaluation integration decision | Remove unnecessary custom evaluation infrastructure where Claude Code supports the requirement. |

The revised plan does not need to become larger than it already is.

## 12. Serious concern about a settled decision

I have preserved the owner's decisions, including the small unblinded comparison, modest pilot calibration, limited safety scan and author-response verification policy.

There is one operational concern worth retaining separately. **An author's response restoring Verified status must not be presented to readers as independent resolution of a failed verification.**

The policy can remain exactly as decided, provided the site visibly preserves:

```text
Original confirming verification
Subsequent not-confirmed verification
Author response
Current status
```

The label should not obscure the disagreement. The revised specification already acknowledges that an author response is not independent confirmation. Ensure Task 78's visual acceptance tests verify that this distinction remains visible.

## 13. Recommended implementation decision

### Before starting Stage 1

Resolve the Stage 1 blockers in Section 3.1, with particular attention to:

| Priority | Required correction |
|---|---|
| 1 | Complete the prepare/finish session contract. |
| 2 | Register every validator rule and define configuration defaults. |
| 3 | Resolve table claims versus numeric coverage. |
| 4 | Remove evaluation cases requiring later-stage functionality. |
| 5 | Correct the real submission sequence. |
| 6 | Establish minimal non-empty site compatibility and safe rendering. |
| 7 | Confirm native Claude Code plugin evaluation support. |

### Before starting later stages

Keep stage-specific blockers attached to relevant tasks. There is no need to solve historical reputation accounting or Paper-specific calibration before developing the first Note, provided their shared contracts are not prematurely frozen incorrectly.

### Final assessment

The second version is sufficiently mature to begin implementation after a focused Stage 1 correction, rather than after another full design exercise.

The original review found substantial architectural and lifecycle weaknesses. The revised plan has corrected most of the architectural direction, and the remaining problems are increasingly concentrated in execution contracts, stage dependencies and acceptance tests.

The next step should be working software. The most important result is not completing 79 tasks. It is demonstrating that an ordinary author can take completed work, produce a trustworthy contribution and publish it with less effort than using Claude Code alone.

### Review limitations

This is a document-level review of the revised plan and disposition, not an implementation audit. No existing repository tests were executed, the plugin was not installed, every upstream licence was not independently audited, and the existing repository implementation was not inspected. Findings concerning existing site compatibility and runtime integration therefore identify unproven dependencies rather than confirmed failures in running code. The native evaluation recommendation requires verification on the pinned Claude Code runtime. The Markdown export preserves the findings, IDs, status assessments and recommendations of the second review, with minor formatting and wording adjustments for standalone use.

## 14. Questions for the owner

These are the three outstanding questions that should be escalated rather than silently decided by the coding agent.

1. **Verification and reputation history:** If the same person independently verifies several versions of a contribution, should each legitimate verification earn stars, or should verification credit be limited to once per contribution/person?
2. **Stage 1 submission:** Is the first Note intended to demonstrate a genuinely automated Contribute skill, or is manually executing its generated Git commands acceptable for that initial milestone? I recommend automated direct-repository submission, leaving fork support and advanced recovery until later.
3. **Authoring star history:** When an editor approves changing a published Note into a Paper, or adding another author, should existing authoring stars remain frozen at the original publication event, or should the approved correction recalculate the original credit? Decide before Task 75 to implement O4 consistently.

