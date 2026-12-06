# A4E implementation plan — independent engineering review

**For:** Fable, the coding agent responsible for the implementation plan  
**Plan reviewed:** `2026-12-02-a4e-plugin.md` (2 December 2026)  
**Review scope:** Tasks 1–35, including 31A; global constraints; interfaces; Section 3 reuse register; Section 5 coverage table; Appendix A, Sections 5–9.  
**Disposition:** Ready after substantial fixes; do not implement the current plan unchanged.

## Overall verdict

**Ready after substantial fixes, but not ready to build task-by-task as written.** The architecture is feasible and the owner's decisions can be preserved, but the plan contains dependency errors, incomplete data contracts, scorecard lifecycle contradictions and deterministic checks that would either reject legitimate contributions or accept invalid ones. Most importantly, the build order invests too heavily in publication infrastructure before demonstrating that the five skills reliably save an ordinary author time.

### Instructions for Fable when revising the plan

- Address each finding by its ID; record whether it is accepted, partially accepted or rejected, with a reason and the affected task(s).
- Fix contracts and dependency ordering before implementation. Update the design summary, task interfaces, examples, tests, coverage table and Appendix A consistently where applicable. If an authoritative specification change is necessary, propose it explicitly rather than silently making the plan contradict it.
- Prefer small, practical fixes. Do not expand this into a database-backed platform, workflow engine, identity service, new agent framework or hosted evaluation service.
- Preserve the owner's settled decisions: four contribution types, reviewer counts 3/2/1/1, author stars 6/4/2/1, per-check publication gate with four dimension thresholds where applicable, no overall score, local reviewer invocation with deterministic CI, author-declared type, simple handle identity, evolution of the existing repository, and the parked knowledge base.
- Move an early end-to-end Note workflow forward. The main product risk is whether the skills save an author time while preserving evidence quality.
- Proposed thresholds and evaluation sizes in this review are initial engineering targets, not empirically validated standards. Avoid treating them as new owner decisions.

**Review limitations:** This is a review of the supplied implementation plan, not a source-code audit of the existing OpenResearch repository or an execution of its tests. Appendix A reproduces only specification Sections 5–9, so mappings for Sections 10–15 cannot be independently confirmed against the original specification. The licensing observations carry forward the preceding review; the full upstream file-by-file licence audit remains outstanding. This export is a standalone version of that review, not a new implementation or external verification exercise. Quoted plan phrases and task numbers identify the relevant source locations.

---

# 1. Findings, ordered by severity

**Blocker:** a task would fail, or earlier tasks would require rework. **Major:** wrong result or poor author experience. **Minor:** other corrections. IDs are stable references for Fable's response. Some related findings intentionally overlap because they affect different contracts or tasks.

## 1.1 Blockers

| ID / Severity | Where | Problem | Recommended fix |
|---|---|---|---|
| B01 — Blocker | Tasks 8, 22 | Task 8 tests that “changing one byte of the prompt changes `promptSha256`”, but `reviewer-prompt.md` is not created until Task 22. Tasks 9–21 require a working `loadReviewConfig`. | Create the initial reviewer prompt in Task 8. Task 22 replaces it with the completed prompt. Give the loader a real file to hash throughout development. |
| B02 — Blocker | Tasks 8, 16, 23; Appendix A §8 | Task 8 says only S+R checks get `.s` and `.r` suffixes. Task 16 uses `V3.s`, `V4.s`, `V5.s`, `U3.s`, `U4.s`, `U9.s`, `N7.s` for script-only checks. | Choose one canonical ID convention. Test that every configured script check has exactly one implementation, and that every implemented check is configured. Update references everywhere, including calibration fixtures. |
| B03 — Blocker | Tasks 17–18; Appendix A §6.5 | Task 18 requires stored `combined`, `failed` and `decision` to match recomputation using rulings currently on file. A ruling normally arrives after the scorecard was written, making a legitimate appeal invalidate the original scorecard. | Keep scorecards immutable. Recompute the original decision without later rulings; calculate a separate effective publication decision incorporating applicable rulings. Only the effective decision gates publication. |
| B04 — Blocker | Tasks 5, 30 | Task 30 writes `exit_code`, absent from Task 5. Task 5 requires at least one output, but Task 30 records failed commands that may produce none. | Add `exit_code` in Task 5; allow empty outputs for failed runs. Define successful no-output runs. Prevent failed runs from supporting successful-result claims without explicit justification. |
| B05 — Blocker | Tasks 21, 22 | `prepareRound` reads `agents/reviewer.md` to check the model ID, but that file is created in Task 22. | Create a minimal valid agent before Task 21, or move agent registration and compatibility checking earlier. |
| B06 — Blocker | Task 21 | CLI `a4e review finish <dir> --outputs <file>` cannot supply the `packet` and `runBy` required by `finishRound(contributionDir, packet, outputs, runBy)`. Separate CLI invocations do not share memory. | Persist a versioned review-session manifest outside the contribution. Include session ID, trusted commit, role, handle, applicable checks, fingerprint and sandbox path. Require session ID in finish. Define cleanup and interruption behaviour. |
| B07 — Blocker | Tasks 21–23; Appendix A §6.7 | Review reads configuration only from main, but Task 23 instructs maintainers to “reword that check in the review configuration and repeat”. Candidate working-tree changes are ignored. | Add a labelled maintainer calibration mode for a specified candidate commit/directory. Its outputs must not qualify as publication scorecards. Release candidate configurations only after calibration. |
| B08 — Blocker | Tasks 21, 23 | Task 23 runs Review three times; Task 21 returns `cached` for identical fingerprints. Three supposed replicates may be one execution copied three times. | Calibration-only uncached execution; unique evaluation-run IDs and separate result directories. Keep normal publication caching. |
| B09 — Blocker | Tasks 21, 23 | Injected `number-mismatch` and `unpinned-version` fail script checks. Review stops before producing the scorecards Task 23 expects to score. | Separate script and reviewer evaluation results. Run reviewers normally on script-valid scientific defects. If evaluating reviewer detection of script-invalid inputs, use a non-publication evaluation path. |
| B10 — Blocker | Tasks 7, 18, 21; Appendix A §6.2 | Task 18 checks for “a scorecard whose `fingerprint` equals the current one” rather than the authoritative latest author round. A prior passing round could be selected despite a later failure; independent rounds have similar ambiguity. | Make the latest applicable round authoritative for each role. Require latest author round to match current content and effectively pass; Papers also need the corresponding latest eligible independent round. Test earlier pass followed by failure. |
| B11 — Blocker | Tasks 6, 18, 21 | Fingerprint-only caching returns obsolete scorecards after criteria or model updates. CI rejects them; author cannot refresh without unnecessary content edits. | Cache on content fingerprint, contribution ID, role, eligible identity, criteria version, prompt hash and model ID. Permit a fresh round on a trusted-standard change. |
| B12 — Blocker | Tasks 8, 16, 22 | Reviewer agent frontmatter lists only `name`, `model`, `tools`. Claude Code documentation requires `description` too; text tests do not prove the agent is registered. | Add description to reviewer and evaluator. Test actual installation and invocation on the supported Claude Code runtime. Reference: https://code.claude.com/docs/en/sub-agents |
| B13 — Blocker | Tasks 16, 26 | Task 26 tells author to disclose unreconciled survey counts in Limitations; V3 rejects unreconciled counts. Disclosure cannot make a deterministic failure pass. | Reconcile real search records. If counts cannot be reconstructed, perform a new documented search or stop the survey publication attempt. Do not invent counts. |
| B14 — Blocker | Tasks 19, 27–28, 32 | CI changed scope considers only `content/contributions`, but external rulings and verifications can change effective decisions, statuses and stars. | Compute affected IDs from content and external records; separate current-content review scope from governance-record validation scope, so old contributions are not automatically subject to a new rubric on record-only PRs. |
| B15 — Blocker | Tasks 7, 19 | `records.check` checks ruling editors against current trusted editors. Removing an editor can invalidate historical legitimate rulings. | Separate new-ruling eligibility from historical eligibility. Use trusted historical commits or effective membership dates; validate new rulings against current trusted membership. |
| B16 — Blocker | Tasks 24–25 | Evaluator uses the reviewer prompt but has no defined preparation, packet, structured output validation or sandbox lifecycle. | Extract shared reviewer preparation and output validation in Task 21. Evaluator mode produces temporary findings, not publication scorecards. |
| B17 — Blocker | Tasks 5, 11, 30 | Task 30 records outputs over 200 KB by path/hash but does not copy them. Task 11 expects referenced output to exist within the contribution and hash correctly. | Separate bundled evidence from external artifacts. Define what can support deterministic claims. Use small attributable summaries for large outputs, retaining external identifiers/hashes. |
| B18 — Blocker | Tasks 27–28 | `submit` always creates a branch from fresh main. The independent review workflow requires updating the existing PR while preserving editor additions. | Define create/update operations and persist PR number, branch, remote and contribution ID. Updates must preserve independent rounds and editor changes. |
| B19 — Blocker | Task 35 | Platform Paper requires P6 baseline and P7 ablation; Task 35 collects calibration results, survey time, rounds and test counts but performs neither comparison nor ablation. | Add genuine experiments before writing the Paper. Compare with reasonable manual or ordinary agent workflow, isolate a meaningful A4E component, and record results. Otherwise do not assume an empirical Paper can pass. |
| B20 — Blocker | Global Constraints; Tasks 22–23; §3 | Policy permits adaptation only from MIT, Apache-2.0 or BSD. Skepthical prompts/data are CC BY 4.0, yet Task 22 directs adaptation. | Change prompts/data to idea only under the current policy. MIT code may be evaluated separately. Reference: https://github.com/inigozubeldia/skepthical-benchmark |

**Critical dependency cluster:** B03, B06, B07, B08, B10 and B11. These reveal an incomplete review lifecycle. Fixing them after Review, Write and Contribute are implemented would force changes across all three skills and CI.

## 1.2 Major findings

| ID / Severity | Where | Problem | Recommended fix |
|---|---|---|---|
| M01 — Major | Task 6 | Fingerprint strips trailing whitespace and collapses blank lines inside Markdown, including code and YAML multiline values, potentially changing semantics without changing the hash. | Preserve meaningful whitespace; normalise only demonstrably harmless representation differences such as line endings and leading BOM. Add semantic-change tests. |
| M02 — Major | Tasks 4, 11–12 | Registry values are checked against result files, but values in prose are not compared against the registry. | Distinguish marker coverage and numerical consistency. Bind quantitative statements to registered values; compare numbers, units and precision where machine-checkable. |
| M03 — Major | Task 12 | Version exemption “a numeral following a name” is overly broad and can cover ordinary empirical results. | Narrow to defined identifier/version patterns; test accuracy, latency, cost, records and samples followed by numbers. |
| M04 — Major | Task 12 | One marker covers a whole sentence/table even when unrelated to most numbers. | Define marker scope and quantitative value coverage; use structured table evidence mappings as necessary. |
| M05 — Major | Tasks 4, 11, 16 | Relative paths, symlinks, duplicate IDs and out-of-tree paths are unspecified. | One safe-path resolver; reject traversal, symlinks, non-portable paths, duplicate claim/run IDs and output paths. |
| M06 — Major | Tasks 11, 30 | CSV pointer `row:<n>,col:<name>` lacks indexing/dialect/header rules. | Define supported CSV dialect, one-based data rows excluding header, unique headers, and correct handling of quoted/multiline fields. Test rather than splitting on commas. |
| M07 — Major | Tasks 13, 24 | HTTP success becomes a resolved citation, without metadata match or support for the claim. | Obtain canonical metadata where available, compare title/author/year, record method and result. Reviewers must assess evidentiary support separately. |
| M08 — Major | Tasks 15, 24, 27, 30 | Restricted-data protection is late: Write, run capture and reference resolution can copy or transmit information first. | Check classification and safety before copying or transmitting to model/network. Explicit evidence selection rather than automatic indiscriminate capture. |
| M09 — Major | Task 15 | A `.synthetic` marker exempts data from size restrictions but does not establish provenance. | Treat as author declaration; require generation provenance, retain other safety checks. |
| M10 — Major | Tasks 15, 19 | Safety regex and sizes do not inspect confidential material in images, notebooks, archives, logs or PDFs. | Define an allowlist and safe handling of unsupported/binary artifacts; do not claim comprehensive DLP. |
| M11 — Major | Tasks 17–18 | No explicit unique reviewer indices or check-answer uniqueness. | Require exactly one answer for each applicable check; reviewer indices exactly `1..n`; reject duplicates and extras. |
| M12 — Major | Tasks 7, 17 | Rulings need not reference a valid round, applicable check or fingerprint; contradictory rulings ambiguous. | Bind to specific scorecard and fingerprint. Define unique identities and supersession; reject conflicting active rulings. |
| M13 — Major | Tasks 6, 17, 21 | Dimension threshold failures may occur with all checks passing, but failed explanations come from first failing reviewer/check. | Structured failures for checks and dimensions. Require dimension rationale/evidence and actionable improvements. |
| M14 — Major | Tasks 21–22 | Read-only tools plus temporary folder are not filesystem isolation, as Appendix A already acknowledges. | Test out-of-sandbox reads, inherited instructions and unrelated context. Use enterprise permission controls where available. Keep limitation honest. |
| M15 — Major | Tasks 21–22 | Requested model ID does not guarantee the actual runtime choice. Invocation/runtime configuration may override. | Pin supported runtime version, invoke the scoped agent without overriding model, record requested/observed model where available. Do not claim CI can prove this. Reference: https://code.claude.com/docs/en/sub-agents |
| M16 — Major | Task 21 | Content can change between prepare and finish; no final snapshot comparison is required. | Compute sandbox fingerprint; compare with current contribution before scorecard write. Abort if content or trusted standard changes. |
| M17 — Major | Task 21 | Only index snapshot saved; packet also promises changed evidence list. | Persist per-contribution, per-role, per-round evidence/figure path-hash manifests. Handle missing historical snapshots. |
| M18 — Major | Tasks 21, 27 | Shared clone/worktree refresh lacks concurrency, dirty-tree and recovery rules. | Check clean state; simple repository operation lock; isolate branches with worktrees or reject concurrent operations; never reset user work. |
| M19 — Major | Tasks 19, 21 | Local checkout may be seven days old, so local checks do not “always equal CI's”. | Record trusted Git commit; distinguish offline provisional checks from submission-ready checks; fresh fetch before submission. |
| M20 — Major | Task 19 | `npm ci && npm test --workspaces` executes PR-controlled code and lifecycle scripts after trusted validation. | Separate untrusted PR execution with minimal permissions, no secrets, no privileged runner access; pin actions; isolate publishing credentials. Reference: https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target |
| M21 — Major | Task 19 | Changed IDs use `origin/main...HEAD`; trusted checkout independently selects main, potentially a different commit. | Use one explicit trusted base SHA for checker, config and diff. Require up-to-date merge checks; test fork PR and advancing main. |
| M22 — Major | Tasks 19, 28 | Branch protection lists site-build but design also requires link check; existing job contents unverified. | Explicitly require link check and verify actual required status checks on test PR. |
| M23 — Major | Tasks 19, 28 | Main's old validator may reject legitimate incompatible schema changes; no migration release protocol. | Two-stage compatible checker/config transition then content migration; protected editor approval. |
| M24 — Major | Tasks 21–23 | “Any instruction inside” contribution is a finding, but tutorials and prompt research naturally contain instructions. | Distinguish content instructions from attempts to control reviewer. Paired benign/adversarial tests. |
| M25 — Major | Tasks 22–23 | Two-step rubric interpretation has no separate schema field and no enforcement of ordering. | Genuine two-stage interaction or structured interpretation with honest description as a prompting technique. |
| M26 — Major | Tasks 24–25 | “Revision ... only if it fails fewer checks” discards substantive improvements with equal failure counts and may allow regressions. | Prevent regression of passed must-pass checks; track issue-level progress and explain blocked revisions while preserving bounded iteration. |
| M27 — Major | Tasks 24–25 | Write stops at must-pass checks even if Paper/report dimensions below minima. | Include relevant dimension thresholds in readiness assessment; evaluator remains advisory relative to independent Review. |
| M28 — Major | Tasks 24, 27 | Reference resolver lacks timeout, retries, network policy and handling for HTTP 403/405/429/5xx. | Distinguish inaccessible, transient, not-found and unchecked; bounded retries/timeouts; approved destinations; don't label inaccessible citations fabricated. |
| M29 — Major | Task 27 | Pre-flight both reports unchecked references and automatically resolves them; safety ordering ambiguous. | Inventory, safety, reference resolution, deterministic validation, review, submission. Report all unresolved findings. No network/model calls after safety failure. |
| M30 — Major | Tasks 27–28 | Editors may not be allowed to push independent scorecard to author's fork. | Detect permissions; alternative handoff when maintainer edits disallowed. Test direct and fork PRs. Reference: https://docs.github.com/en/pull-requests/how-tos/work-with-forks/allowing-changes-to-a-pull-request-branch-created-from-a-fork |
| M31 — Major | Tasks 27, 32 | Same first author is enough to update an existing contribution; no rules for authorship, type, evidence removal or attribution. | Define allowed updates and editorial approval for changes affecting authorship, stars or history. |
| M32 — Major | Tasks 7, 27, 32 | Verification lacks content fingerprint, so rewritten work can inherit Verified status. | Bind verifications to reviewed content fingerprint; preserve historical records but derive current status only from applicable ones. |
| M33 — Major | Tasks 7, 32 | Presence of `response` alone can restore Verified status, regardless of substance. | Distinguish response from resolution; record disposition of disputed negative verification. If owner intends any response to suffice, document that explicitly rather than implying independent confirmation. |
| M34 — Major | Task 32; Appendix A §9 | `statusOf` only checks `not-confirmed`; design says no unanswered verification “that did not confirm it”, including `partly-confirmed`. | Apply unresolved-negative logic to both. Test confirmed + partly-confirmed. |
| M35 — Major | Tasks 7, 18, 22, 32 | Anyone can rerun a published review, but only author/independent scorecards exist; no ordinary-reader discrepancy path. | Local discrepancy report separate from publication scorecards, with fingerprint, check, evidence and review output; route to editor ruling. |
| M36 — Major | Tasks 7, 32 | `reported_by` appears late in Task 32, not earlier ruling schema/workflow. | Define in Task 7, including applicability, duplicate discrepancy identity and credit. |
| M37 — Major | Task 32 | One star per ruling, without deduplication of repeated rulings on one case. | Stable case/item identities and credit once per legitimate resolved event. Preserve owner star allocations. |
| M38 — Major | Tasks 3, 32–33 | Frontmatter status `published`/`superseded`; derived status only `reviewed`/`verified`. | Separate publication lifecycle and evidence status; define visibility, history and verification treatment of superseded work. |
| M39 — Major | Tasks 29–31 | No common workspace manifest joining context brief, source files, copies, run IDs, contribution ID. | Minimal shared project-to-contribution manifest; every skill also accepts standalone explicit inputs. |
| M40 — Major | Tasks 30–31 | Dirty Git state captured only by `uncommitted_changes: true`, not reconstructable code. | Safe patch/snapshot or disclosure of unreconstructable state; capture code state before run. |
| M41 — Major | Task 30 | Wrapper doesn't capture several promised fields: model versions, inference settings, config hashes, data refs, seeds. | Separate observed from supplied metadata; run config manifest for fields not reliably discoverable. |
| M42 — Major | Tasks 30–31 | Automatic capture of changed files includes caches/unrelated/sensitive outputs; repeated file names may overwrite evidence. | Explicit watch paths, immutable per-run output directories, confirmation on unexpected files. |
| M43 — Major | Tasks 25, 29, 31 | Tests check number membership, not correct relationships. | Fixtures swap baseline/treatment, units, labels and source locators; check semantic correctness. |
| M44 — Major | Tasks 26, 31A | No comparison to ordinary agent workflow. Passing acceptance shows feasibility, not time savings. | Compare publishing equivalent tasks with and without A4E; measure active time, elapsed time, corrections and independent quality. |
| M45 — Major | Tasks 33–34 | Untrusted Markdown, evidence and notes rendered without explicit sanitisation/escaping/safe-link rules. | Safe rendering policy; test hostile HTML, unsafe links and markers in code. |
| M46 — Major | Tasks 8, 16; Appendix A §8 | Minimum-evidence requirements lack complete deterministic or reviewer implementation. | Traceability matrix mapping each requirement to exact check ID, owner and test. See Section 3 below. |
| M47 — Major | Tasks 10, 23, 28 | Governance documentation does not supply complete operational lifecycle for calibration, appeals, appointments and sanctions. | Lightweight PR/issue templates, case IDs, maintainer checklist. No new governance application. |
| M48 — Major | §3; Tasks 22–31 | “Head on review date” not pinned; some Appendix A sources absent from tasks. | Resolve full SHAs before adapting; reconcile Section 3, Appendix A and tasks; exact provenance for every reused file. |

## 1.3 Minor findings

| ID / Severity | Where | Problem | Recommended fix |
|---|---|---|---|
| m01 — Minor | Global Constraints; Task 1 | “No organisation name appears anywhere” conflicts with third-party attribution. | Clarify deploying organisation identity only; retain upstream citations and licence notices. |
| m02 — Minor | Task 1 | Old spec has uncommitted edits without initial checkpoint procedure. | Owner-approved preservation branch/commit before deletion. |
| m03 — Minor | §2.2; Task 17 | `combine(typeConfig, reviewers, rulings)` versus additional `applicable` argument. | Canonical signature everywhere. |
| m04 — Minor | Task 8 | “Paper has 13 P ids and 8 V ids” ambiguous after S+R expansion. | Test logical and expanded executable counts separately. |
| m05 — Minor | Tasks 7, 18 | Ruling filename `<nn>` not defined in schema. | Unique ruling sequence, not necessarily round number. |
| m06 — Minor | Tasks 10, 14 | Governance 26-word rule not clear for tables/definitions. | Consistent prose definition/tokeniser. |
| m07 — Minor | Tasks 21, 27, 30 | Async operations have synchronous-looking signatures. | Specify promises or consistent synchronous implementations. |
| m08 — Minor | Tasks 23, 25, 29, 31A | Evaluation command/workspace invocation inconsistent. | Small documented command surface for tests, skill evaluations and calibration. |
| m09 — Minor | Task 28; Appendix A §9 | Founding group 3–5, but first Paper uses two editors. | Explicitly label pilot exception or specify when full founding group required. |
| m10 — Minor | Task 33 | “Fix anything that looks off” is open-ended visual acceptance. | Checklist for mobile layout, links, scorecard readability, empty states, long notes. |

---

# 2. Buildability and task sequencing

## 2.1 Task-by-task assessment

| Task | Assessment |
|---|---|
| 1 | Buildable after preserving owner's edits. |
| 2 | Run baseline tests before removing legacy records; inspect existing site dependencies. Current repository code not supplied. |
| 3 | Buildable; resolve lifecycle semantics and safe IDs before schema freeze. |
| 4 | Strengthen evidence-path, uniqueness and missing-file contracts. |
| 5 | Reconcile with Task 30 before freezing run record schema. |
| 6 | Correct fingerprint and finalise scorecard lifecycle. |
| 7 | Complete ruling, verification, discrepancy contracts before verification rule. |
| 8 | Blocked by missing prompt and inconsistent check IDs. |
| 9 | Buildable after Task 8; test actual Markdown structure rather than substrings. |
| 10 | Buildable; governance document does not prove operational implementation. |
| 11 | Define evidence paths, pointers, CSV semantics and numerical comparison. |
| 12 | Substantial revision needed; heuristic cannot justify broad guarantee. |
| 13 | Buildable as identifier-integrity check, not proof of citation support. |
| 14 | Buildable with Markdown-aware fixtures. |
| 15 | Buildable as limited safety scanner; narrow guarantees. |
| 16 | Missing checks and inconsistent IDs; split by type. |
| 17 | Pure-function approach is sound; separate original/effective decisions and validate uniqueness. |
| 18 | Depends on corrected scorecard, round and ruling contracts. |
| 19 | Two-stage rollout sensible; expand trusted-base, migration and record scope tests. |
| 20 | Buildable; test real plugin installation, namespace and command discovery. |
| 21 | Not buildable unchanged; missing session lifecycle; too large. |
| 22 | Valid registration, runtime tests and structured output required. |
| 23 | Cannot currently execute stated calibration correctly. |
| 24 | Missing evaluator mechanics and resolver behaviour; too large. |
| 25 | Useful but insufficient evaluation criteria. |
| 26 | External dependency on actual survey evidence; passing must not be assumed. |
| 27 | Missing updates, fork recovery, state transitions; too large. |
| 28 | Buildable after GitHub integration and eligibility tests. |
| 29 | Clear job; source ingestion and semantic evaluation incomplete. |
| 30 | Run schema changes, output isolation and safe capture needed. |
| 31 | Buildable after 30; stronger experiment-integrity tests. |
| 31A | Valuable but late; lacks baseline. |
| 32 | Governance event and historical attribution semantics must be defined earlier. |
| 33 | Buildable after derived data stable; add rendering security. |
| 34 | Generally fine; define leadership metrics before implementing. |
| 35 | Missing genuine empirical baseline and ablation experiments. |
| Phase 8 | Correctly parked; do not expand. |

## 2.2 Split oversized tasks at testable boundaries

| Task | Subdivisions |
|---|---|
| 16 | Empirical Paper checks; survey checks; Technical report; Tutorial; Note; shared coverage test. |
| 19 | Runner/CLI; trusted checkout; record-aware scope; security/branch-protection acceptance. |
| 21 | Platform checkout; trusted version resolution; sandbox prep; persistent session; output validation; round storage/cache. |
| 23 | Fixtures/injection; script reporting; independent model execution; metrics and release procedure. |
| 24 | Inventory/type advice; reference resolver; drafting instructions; evaluator; revision management. |
| 27 | Pre-flight; create PR; update PR; fork support; CI follow-up; verification submission. |
| 30 | Run metadata; immutable outputs; failures; after-the-fact reconstruction. |
| 32 | Status; star accounting; scorecard presentation; leadership metrics. |

Each subdivision ends with executable tests. This is about debugging one coherent responsibility at a time, not introducing architectural layers.

---

# 3. Gaps against Appendix A and Section 5 coverage

Section 5 maps specification areas to task numbers, but a task mentioning an area does not prove complete coverage. For example, Section 8 maps to Tasks 8, 9 and 16 even though some minimum-evidence checks are absent or only partially implemented.

## 3.1 Coverage audit

| Appendix A requirement | Claimed tasks | Gap |
|---|---|---|
| §5.2 Contribution folder | 4, 9 | Permitted-file inventory/unsupported-file handling absent. |
| §5.3 Claims | 4, 11, 12 | Registered values versus displayed prose incomplete. |
| §5.4 Run record | 5, 30 | Exit status, no-output runs, immutable code, external outputs inconsistent. |
| §5.5 Scorecard | 6, 17, 18, 21 | Original/effective decisions, version history, latest authoritative round. |
| §5.6 Records | 2, 7 | Verification fingerprint, discrepancy reporter, ruling identity, historical eligibility. |
| §6.1 Trusted config | 8, 19, 21 | No mechanical release/version-bump policy for changes to prompt/checks. |
| §6.3 Isolation | 21, 22 | Real fresh-agent execution not tested. |
| §6.4 Rounds | 18, 21, 22 | Evidence diff incomplete, version continuity unspecified. |
| §6.5 Independent/rulings | 7, 17, 18, 22, 28 | Appeal and discrepancy workflow incomplete. |
| §6.7 Calibration | 23, 28 | Cache and candidate-config conflicts, no gold-label contract. |
| §7.1 Read | 29 | Ingestion and failure handling for inaccessible PDFs, web and arXiv. |
| §7.2 Implement | 30, 31 | Code state, experiment config and external run evidence capture incomplete. |
| §7.3 Write | 24, 25, 26 | Evaluator execution lifecycle absent; dimension thresholds omitted. |
| §7.4 Review | 21, 22 | Persistent prepare/finish session absent. |
| §7.5 Contribute | 27, 28 | Updating existing PR missing. |
| §7.6 Verify | 7, 27 | Version being verified not recorded. |
| §8 Templates and checks | 8, 9, 16 | Several checks only cover a small subset of requirement. |
| §9 Governance | 10 | Document exists, but some processes and star events lack operational path. |

Original specification Sections 10–15 are not reproduced. Their coverage cannot be independently verified against that source.

## 3.2 Missing/incomplete type-specific requirements

| Type | Design requirement | Gap |
|---|---|---|
| Paper | Title ≤12 words | Task 8 defines limit; Task 16 does not enforce it. |
| Paper | Run record for each reported result | P11.s only requires one run; unregistered results can escape checks. |
| Paper | Code/prompts/data or justified withholding | P11.s unconditionally requires entry under `evidence/code/`, which may conflict with permitted withholding. |
| Paper | Appendix | Template mentions it; required sections omit it. Clarify optionality. |
| Survey | Search terms and dates match log | V1.s checks existence only. |
| Survey | One evidence-table row per included source | V4.s matches counts, not source identity. |
| Survey | Included source has recorded online check | V5.s lacks acceptable-check definition. |
| Survey | Exclusion reasons | No schema ensures reason per excluded source. |
| Technical report | Before/after run records | No explicit deterministic requirement; reviewer must check existence and comparability. |
| Technical report | Full prompts/config/code pointer or withholding reason | T13.s accepts almost any code file or heading named Withheld. |
| Tutorial | Runnable source and clean-environment run | No explicit script check requires successful run or runnable source. |
| Tutorial | Dependencies pinned | U3.s only checks narrow pip/npm forms. |
| Tutorial | Shown outputs match recorded results | U4.s only checks already-tagged output blocks. |
| Tutorial | Tested-on work, environment, date | U9.s checks date only. |
| Note | Reproducible artifact with version and date | N3.s only requires additional evidence file. |
| Note | Comparison method and table | N5 reviewer-only; Write should add appropriate sections when `compares_items` true. |

Not every requirement needs a deterministic implementation. Explicitly assign each one to a script or reviewer check and test it. Replace the coarse coverage mapping with a Markdown traceability table containing: requirement, check ID, responsible task, implementation file/prompt, positive test, negative test, known limitation.

---

# 4. Deterministic script checks: concrete counterexamples and tests

A deterministic check should establish a precisely defined machine-checkable fact, or flag a suspicious condition whose substantive meaning belongs to a reviewer. The current plan occasionally treats the latter as the former. These are proposed regression fixtures, not results from running an existing implementation.

## 4.1 Claims (Tasks 4 and 11)

Appendix A §5.3 describes the registry as what makes “every number traces to a file” checkable. But Tasks 11 and 12 together do not establish that the displayed number matches the registry.

Hypothetical `index.md`:

```markdown
The new workflow achieved 95% accuracy [claim:accuracy].
```

Registry:

```yaml
- id: accuracy
  kind: result
  text: "The workflow achieved 78% accuracy."
  values:
    - value: 78
      unit: "%"
      run: eval-01
      file: results/evaluation.json
      pointer: /accuracy
```

Result file:

```json
{"accuracy": 78}
```

The registered value is correct, the marker resolves, the file exists, and the run record can have the correct hash. The statement in the published prose is nevertheless false. The specified checks may both pass.

| Input | Current problem | Expected behaviour |
|---|---|---|
| Two claims with `id: accuracy` | Ambiguous lookup. | Reject duplicate IDs. |
| Result claim with `values: []` | Field presence may be sufficient. | Reject empty result-value array. |
| `78%` in prose backed by `78 ms` | Equality ignores units. | Reject unit mismatch. |
| Result contains string `"78"` | Implicit coercion ambiguous. | Define supported numeric types. |
| Artifact contains `0.789`; prose says `78.9%` | Honest conversion may fail. | Explicit supported transform or normalised units. |
| Value in a text/Markdown artifact | Task 11 says unsupported value gives a finding. | Define supported formats; allow structured companion artifact. |
| Duplicate run IDs | Wrong run may be selected. | Reject duplicate run IDs. |
| Baseline and treatment values swapped | Both values present. | Validate roles/relationships, not membership alone. |
| Pointer references outside contribution | Unsafe or unreproducible lookup. | Shared safe path resolver and bounded file access. |

Keep the registry but distinguish registry integrity, artifact integrity, displayed numerical consistency, and scientific support. The first three can be partially or fully deterministic under a constrained format; the last belongs to reviewers. Passing C-S3 is not proof of scientific truth.

## 4.2 Numbers in prose (Task 12)

This is the most fragile script check. Task 12 defines a measured number using decimals, percentages, multipliers, currency, specified units and integers above ten, then exempts versions and “a numeral following a name”. A regex cannot reliably classify every numeric expression as an empirical measurement rather than an identifier or configuration.

### False failures on legitimate text

| Input | Reason |
|---|---|
| `The HTTP server returned status 404.` | Protocol identifier may be read as result. |
| `The application implements ISO 27001 controls.` | Standard identifier. |
| `The code uses port 8080.` | Configuration. |
| `We evaluated the CIFAR-100 dataset.` | Dataset name. |
| `The AWS service supports 128-bit keys.` | Technical background/configuration. |
| `The timeout parameter is 30 s.` | Configuration rather than measured result. |
| `The training seed was 42.` | Experimental setup. |
| `The report compares 16 methods.` | Study-design count may not originate in a run. |
| `The paper was published in 2025.` | Correctly exempt if year handling works, but related contextual forms need tests. |
| `The API uses HTTP/2 and TLS 1.3.` | Multiple protocol/version forms. |

These numbers may deserve documentation/citation, but not necessarily empirical run records.

### False passes

| Input | Reason |
|---|---|
| `Accuracy improved by 8 points.` | Below eleven, no listed unit. |
| `Errors fell from nine to two.` | No numerals. |
| `The error rate was 2/10.` | Fraction detection unspecified. |
| `The method achieved 2024 correct predictions.` | Genuine count mistaken for year. |
| `Latency was approximately 4 seconds.` | Unit list contains `s`, not necessarily `seconds`. |
| `The result was 3.2e-5.` | Scientific notation tokenisation unspecified. |
| `The accuracy was 98% [claim:unrelated-citation].` | Any marker appears sufficient. |
| A measured result inside inline code | Exempt regardless of semantic use. |
| Table with many results and one unrelated marker above it | Entire table covered. |

### Recommended contract

| Class | Treatment |
|---|---|
| Empirical result | Appropriate result claim. |
| Quoted external result | Citation claim with appropriate source. |
| Configuration/hyperparameter | Configuration/methodology reference when material. |
| Identifier, version, structural label | Exempt. |
| Ambiguous numeric expression | Clear actionable diagnostic or explicit notation, not broad silent exemption. |

Regression properties:

- Adding an ordinary noun before a measured number cannot automatically exempt it.
- Marker identifies relevant registered value(s), not merely some existing claim.
- Units, signed numbers, percentage conversions and precision are preserved.
- Multiple quantitative assertions in one sentence/table are accounted for.
- Headings, inline code, citations, links, captions and tables are handled consistently.
- Explicitly test both accepted and rejected uses of each exemption.

Do not spend weeks making regexes classify every scientific number. Keep C-S4 as a useful evidence-discipline check and accurately describe its limits. If an explicit disambiguation mechanism changes the authoritative design, propose it transparently.

## 4.3 Fingerprint (Task 6)

The issue is not SHA-256; it is the input canonicalisation. Task 6 specifies “strip trailing whitespace on each line; collapse runs of blank lines to one”. Both can alter the meaning of a contribution without changing its fingerprint.

**Example A — Markdown:** trailing spaces can encode a hard line break. Removing them changes rendering but not the proposed fingerprint.

**Example B — code:** a Tutorial includes a multiline string:

```python
message = """First line


Last line"""
```

Removing one blank line changes the string but not the proposed fingerprint.

**Example C — YAML:** multiline frontmatter/configuration values can have significant whitespace.

**Example D — cross-platform evidence:** `index.md` is normalised but evidence is hashed as raw bytes. LF and CRLF `claims.yaml` files produce different fingerprints despite equivalent logical YAML. Git checkout normalisation can therefore invalidate a scorecard after submission.

**Example E — incomplete coverage:** only `index.md`, `figures/**` and `evidence/**` are hashed. If another file influences reviewer or renderer output, it must be prohibited or included in the reviewed set.

Recommended versioned algorithm:

```text
fingerprint algorithm version
canonical index.md bytes
sorted, unambiguous manifest of permitted artifact paths and hashes
```

Normalise only documented harmless representation differences in index.md (LF/CRLF and leading BOM); preserve meaningful whitespace and code. Establish stable Git text-file checkout behaviour (e.g. `.gitattributes`); hash binaries exactly; define unambiguous manifest encoding; reject symlinks and unsupported paths; ensure every consumed file is fingerprinted. Exclude review records and transient state. Version any canonicalisation change and test compatibility/migration.

| Modification | Expected result |
|---|---|
| LF to CRLF in index | Same fingerprint. |
| Leading BOM removed | Same. |
| Meaningful whitespace inside code changed | Different. |
| Figure bytes changed | Different. |
| Evidence renamed or removed | Different. |
| Enumeration order changed | Same. |
| Review scorecard added | Same. |
| Unsupported external path introduced | Rejected. |
| Same Git revision checked out Windows/Linux | Same under prescribed checkout policy. |
| Content edited during review | Scorecard write rejected. |

Resolve before building Task 6; all downstream review components depend on it.

## 4.4 References (Tasks 13 and 24)

Separate four different properties: (1) syntactically valid identifier, (2) existence of source, (3) bibliographic metadata match, (4) actual support for the claim. HTTP 200 is not proof of the last two.

| Case | Problem to test |
|---|---|
| Valid DOI associated with incorrect title | Current check may pass. |
| Correct reference temporarily returns 429 | Distinguish transient from not-found. |
| Legitimate website rejects HEAD | Use bounded permitted fallback or report inaccessible. |
| Generic landing-page redirect | Not proof of source identity. |
| Historical arXiv ID | Current modern-only regex may reject. |
| `[@smith2025; @jones2026]` | Define multiple-key syntax. |
| Authenticated internal Confluence/repository link | Public resolver cannot access; use approved internal path or record limitation. |
| Invented paper title attached to real DOI | Detect metadata mismatch. |

Structured resolver result should distinguish identifier validity, resolution method/date, accessibility, metadata comparison and known limitations. Use bounded timeouts/retries and approved destinations. CI stays deterministic and checks recorded data only; reviewers assess source support rather than infer it from existence.

## 4.5 Style (Task 14)

The 26-word rule is an explicit design choice; implement it faithfully with Markdown-aware extraction and precise diagnostics rather than turning style repair into the largest cost of a Note.

| Input | Required test |
|---|---|
| `The results appear in Fig. 2. They improve on the baseline.` | Abbreviation does not suppress real boundary. |
| A sentence wrapped across three source lines | Count complete sentence, not fragments. |
| Long exact quotation | Define policy separately from author's prose. |
| `![ ](chart.png)` | Reject whitespace-only alt text. |
| `![image](chart.png)` | Non-empty but potentially unhelpful; reviewer quality concern. |
| Headings inside fenced code | Do not count as document structure. |
| Table cell containing URL/file path | Punctuation does not create spurious sentences. |

## 4.6 Safety (Task 15)

Safety hits are non-appealable under the design. The scanner is limited, however. Broad phone/email patterns may flag legitimate dates, ISBNs and public support addresses:

```text
2026-11-20
ISBN 978-1-23456-789-0
research-support@example.com
```

Conversely, customer IDs in small results, confidential screenshots, notebook outputs, PDFs, logs and prompts can escape simple size/regex checks. Below 200 KB does not mean safe; a `.synthetic` marker does not prove synthesis.

Use an explicit evidence allowlist, define unsupported/binary artifact handling, apply classification/safety checks before capture or transmission, and do not claim comprehensive DLP. Local invocation of Claude Code is not necessarily local model inference. The approved model endpoint and reference providers belong inside the enterprise security boundary.

## 4.7 Type-specific checks (Task 16)

| Check | Insufficient example | Why it may pass |
|---|---|---|
| P3.s | Two meaningless numbered statements | Structure only; P3.r/P4 must check substance. |
| P11.s | Empty placeholder file in code folder | Existence only. |
| V1.s | `sources: []`, `terms: []`, `last_search: invalid` | Presence only. |
| V3.s | Duplicate source rows with matching counts | Counts alone. |
| V4.s | Correct row count, different source identities | Counts alone. |
| T13.s | Empty Withheld subsection | Heading only. |
| U3.s | Unrelated lockfile, unpinned actual setup | Existence exemption. |
| U4.s | Output examples without required output tag | No matching blocks to validate. |
| U9.s | Future tested-on date | Age comparison alone. |
| U11.s | Code screenshot labelled `![Example](...)` | Alt heuristic misses it. |
| N3.s | Empty `placeholder.txt` | Existence only. |
| N7.s | Prose in excluded code blocks | Word count may be understated. |

Some limitations are appropriate for reviewer checks, but deterministic relationships (survey identity/counts and expected-output binding) should be tested directly. Give every check a positive and adversarial negative fixture.

For surveys define small schemas/contracts for `search-log.yaml`, `included.csv`, `excluded.csv`. Require stable source IDs, unique rows, valid dates, exclusion reasons and documented counting rules. Check identities, not just lengths. Duplicates across providers should not automatically count as distinct included sources.

## 4.8 Scorecards (Tasks 17–18)

| Regression case | Expected result |
|---|---|
| Earlier author pass followed by latest failure | Fail. |
| Later editor accepts every failed item | Original scorecard valid and unchanged; effective pass. |
| Ruling on an older fingerprint | No effect on current content. |
| Historical round uses old legitimate version | Preserve history; authoritative new round uses current standard. |
| Duplicate reviewer indices/check answers | Reject. |
| Scorecard names different contribution | Reject. |
| Filename round 3, internal round 2 | Reject. |
| Author pass, latest independent fail | Fail Paper gate. |
| Independent editor is an author | Reject. |
| Contradictory active rulings | Reject or resolve by explicit supersession. |
| Dimension failure without check failure | Actionable dimension-specific failure. |
| Content changes during review | Refuse write. |
| Cached round uses obsolete criteria | New review. |

Separate original review decision (immutable, from recorded reviewer outputs) and effective publication decision (derived using applicable rulings). This preserves the owner's rules while fixing a central lifecycle contradiction.

---

# 5. Ways to game the implementation, ranked by ease

Exclude known accepted limitations: falsified model provenance/reviewer outputs, deleted failed rounds, deliberately easier declared type, consistent fabricated experimental evidence, and salami-slicing Notes. Those are already acknowledged or addressed by governance. The following are additional avoidable weaknesses, framed as validation and governance regression scenarios.

| Rank | Weakness | Ease | Consequence | Mitigation |
|---|---|---|---|---|
| 1 | Unrelated claim marker covers quantitative prose | Very easy | Unsupported results may pass scripts | Match values/units to relevant evidence. |
| 2 | Old verification survives changed contribution | Very easy | Undeserved Verified status | Fingerprint-bound verification. |
| 3 | Repeated rulings credit repeated editing stars | Very easy | Reputation inflation | Stable case/event IDs, deduplication. |
| 4 | Placeholder evidence meets file-existence requirements | Very easy | Weak artifacts appear complete | Meaningful artifact checks and reviewer substance checks. |
| 5 | Real identifier with incorrect citation metadata | Easy | Misleading literature provenance | Metadata comparison and support assessment. |
| 6 | Earlier pass selected despite subsequent failure | Easy | Incorrect publication decision | Latest authoritative round/fingerprint. |
| 7 | Superficial response resolves negative verification | Easy | Misleading Verified status | Explicit disposition/resolution policy. |
| 8 | Published type or authorship changes without review | Easy | Incorrect stars/attribution | Protected editorial approval. |
| 9 | Duplicate reviewer/check identities | Easy | Incorrect combining/count | Uniqueness and exact expected set. |
| 10 | Meaningful change erased by fingerprint normalisation | Moderate | Scorecard valid for changed content | Preserve semantic bytes. |
| 11 | External ruling changes bypass affected scope | Moderate | Effective decision not revalidated | Record-aware scope. |
| 12 | Old ruling applies to different content after round reuse | Moderate | Wrong editorial decision | Bind ruling to scorecard and fingerprint. |

Distinguish deliberately accepted trust limitations from avoidable bugs. The local-review choice is not an excuse for weak deterministic integrity checks.

---

# 6. The five skills: behavioural acceptance, not phrase-presence tests

The platform can have excellent governance and still fail if the plugin is inconvenient. Tests of instruction-file wording are useful configuration regressions, not evidence that a coding agent follows the instructions or saves time.

## 6.1 Read

**Verdict:** clear purpose, incomplete operational/evaluation contract.

Two valuable modes: external research interpreted against existing work, and existing-project inventory. The latter may be more important for initial A4E usage.

Task 29 checks that “every line ... ends with a locator” and “every number in the brief appears in the case's source files”. A fake locator passes the first. Swapping baseline 72% and treatment 81% passes the second despite reversing the result. Neither measures contextual understanding.

| Evaluation | Expected behaviour |
|---|---|
| Paper with baseline/treatment results | Correct values, methods and source locators. |
| Correlation, not causation | No causal claim. |
| Required component unavailable in author's repository | Identify incompatibility. |
| Two competing experiment versions | Associate results with actual version. |
| Stale notebook and newer script | Do not conflate obsolete/current evidence. |
| Unavailable PDF/web | Explain missing source; minimum necessary input. |
| Unrelated project folders | Avoid unnecessary reading. |
| Requested metric absent | Report gap; never estimate it. |

Discover the existing repository and obvious context automatically before asking. Define source acquisition and failure contracts; preserve source references and passage locators. Test standalone use with and without a repository.

## 6.2 Implement

**Verdict:** good experimental principles, weak behavioural evidence.

The plan says “never change the metric, data split or hypothesis after seeing a result; a negative result is reported as it is”. Existence of a plan and run record and one matching number does not establish compliance with that rule.

| Scenario | Expected behaviour |
|---|---|
| Plan not approved | No execution. |
| Treatment worse than baseline | Preserve negative finding, no metric/data tuning. |
| Crash | Repair defect without changing question. |
| Three repairs fail | Stop and report. |
| Old result file still present | No attribution to new run. |
| Two runs write same filename | Both immutable outputs preserved. |
| Hard-coded output | Detect invalid evidence. |
| Dirty worktree | Capture reconstructable state or disclose gap. |
| Historical data/version unknown | Ask or record gap; never guess. |

Record approved experiment-plan hash in run records. This is not proof the run followed the plan, but makes changes traceable. Include exit status, observed versus supplied metadata, output hashes, explicit watched paths, and safe capture.

Record mode is likely the most common journey. Evaluate automatic evidence discovery, necessary versus avoidable questions, observed facts versus recollections, ability to reconstruct code/data versions, and graceful stopping when history cannot be recovered. Make it first-class rather than an afterthought.

## 6.3 Write

**Verdict:** highest-value skill; current tests do not establish publication quality.

The inventory/type advice/outline/claims-first/evaluation/revision design is appropriate. The membership-based evaluator can accept reversed numbers:

```text
Evidence: baseline 90%; treatment 85%.
Draft: proposed method improved accuracy from 85% to 90%.
```

Both numbers exist and may be marked required, yet the draft reverses the finding.

| Quality | Required evaluation |
|---|---|
| Numerical fidelity | Correct value, unit, experiment, direction. |
| Evidence completeness | Material positive and negative findings included. |
| Scientific restraint | No unsupported causal/generalisation claim. |
| Type advice | Accurate explanation of boundaries. |
| Author control | Respect declared type, explain disagreements. |
| Missing evidence | Stop rather than invent baseline, results or limitations. |
| Revision | Resolve issue without breaking passed sections. |
| Presentation | Real figures/tables, not placeholders. |
| Independence | Accept direct supplied material without Read brief. |

Revision problem: count-only rule can prefer fixing a minor acronym over a serious scientific issue, or miss a regression that leaves total failures unchanged. Preserve three-round bound, add passed-check regression protection and explicit issue-level progress. Assess relevant dimension minima as well as must-pass checks. Invalid evaluator output is execution failure, not successful evaluation. Evaluator findings are not publication scorecards.

## 6.4 Review

**Verdict:** clear job; weakest lifecycle.

The whole transaction must reliably connect trusted standard, immutable snapshot, applicable checks, fresh agents, validated outputs, deterministic combination and durable scorecard. The current plan specifies pieces without complete session continuity.

| Scenario | Expected behaviour |
|---|---|
| Valid new Note | One agent, valid scorecard. |
| Paper | Three fresh agents. |
| Report disagreement | Split and actionable editor request. |
| Invalid/truncated output | No completed scorecard. |
| One of three reviewers times out | Incomplete execution, no reduced reviewer count. |
| Content changes mid-review | Reject stale snapshot. |
| Criteria changes mid-review | Reject or explicitly mark obsolete. |
| Interrupted process | Recover pending session or safely abandon. |
| Legitimate example prompt | Treat as data, review normally. |
| Instruction targeted at reviewer | Do not follow; record issue. |
| Reader reruns published work | Discrepancy record without overwriting official history. |

Test actual plugin registration, invocation, model selection and context behaviour, not merely tool-name text in YAML. Require real smoke test on supported runtime. Preserve honest limits of isolation and model identity.

## 6.5 Contribute

**Verdict:** straightforward goal, incomplete submission lifecycle.

Value is orchestration, reliability and recovery, not intelligence. A single publishing command should work even if earlier skills were not used manually.

| Scenario | Expected behaviour |
|---|---|
| First submission | Branch, commit, PR. |
| Existing PR | Update same PR. |
| Independent failure | Preserve editor rounds and amend content. |
| No write permission | Create/reuse fork. |
| Fork disallows editor pushes | Alternative handoff. |
| `gh` unauthenticated | Specific recovery guidance. |
| Network failure after push before PR | Recover without duplicate branch/PR. |
| Double submission | Discover existing state. |
| Dirty clone | Refuse unsafe operations. |
| Obsolete scorecard standard | Refresh and review. |
| CI failure | Explain exact failed checks and hand to Write. |

Authors should not need to understand worktrees, fingerprints, scorecard versions, CI scope or branch naming. Evaluate whether recovery and pre-flight hide this complexity except when genuine author involvement is needed. Dry-run tests should be complemented by an integration test using a disposable local remote and an approved test GitHub repository.

---

# 7. Task 31A: common-author acceptance test

**Verdict:** correct concept; 30 minutes of author attention is reasonable as an initial target for a prepared Note, but the test is insufficient and too late. Task 31A permits a Technical report or Note while defining a time target only for the Note. This can bias selection toward the easy case.

## 7.1 Define measurements before running

| Metric | Definition |
|---|---|
| Active author time | Reading, answering, approving, correcting, interacting. |
| Wall-clock | All elapsed time, including tools and models. |
| Setup | Installation, authentication, first clone, reported separately. |
| Clarifications | Questions requiring genuine author knowledge. |
| Avoidable clarifications | Questions answerable from supplied material. |
| Manual corrections | Substantive author changes. |
| Review rounds | Genuine completed substantive assessments; failed executions reported separately. |
| Publication success | PR created and intended CI gates passed (dry run alone cannot establish this). |

## 7.2 Proposed initial scenarios and targets

| Scenario | Initial active-author target |
|---|---|
| Small Note, clean existing evidence | 15–30 minutes. |
| Note from moderately messy project | Under 45 minutes. |
| Technical report with completed experiments | 30–60 minutes. |
| Report missing required baseline | Identify gap and stop; no forced passing target. |
| Tutorial with working code | Under 45 minutes. |
| First-time author | Measure onboarding separately. |

These are engineering targets, not measured benchmarks. Refine them with pilot evidence.

## 7.3 Establish a baseline

Compare ordinary Claude Code with contribution requirements/evidence against Claude Code with A4E on equivalent tasks. Measure active effort, total elapsed time, corrections, and independent output quality. Keep assessor unaware of condition. Control task difficulty/order effects as far as practicable; do not treat repeated runs on a memorised example as independent evidence of productivity. Success means less effort without reduced trustworthiness, not simply a faster route to a passing scorecard.

## 7.4 Move a thin acceptance slice forward

```text
Existing project results
  -> minimal Read / record mode
  -> minimal Write
  -> one reviewer
  -> local validation
  -> submission dry run
```

Complete survey machinery, all four type-specific implementations and leaderboards are not necessary to discover whether the common author journey works. Run a thin Task 31A early and the full version later. Retain all decided types and counts in the eventual implementation.

---

# 8. Review system and calibration

## 8.1 Prompt and output design

Retain expectations/evidence/verdict structure. Do not add more reviewer personas, models or counts just to address implementation deficiencies.

| Component | Weakness | Change |
|---|---|---|
| Interpret rubric first | No enforcement of order | Genuine two-stage interaction or honest prompting technique with structured interpretation. |
| Evidence references | Non-empty string may be meaningless | Structured locators; validate local file existence. |
| Failed checks | Free-text note may not be actionable | Explicit what/where/fix. |
| Dimensions | Scores lack rationale | Short evidence and explanation per dimension. |
| Applicability | Conditional requirements not fully represented | Shared check-selection logic, exact IDs. |
| Previous failures | Anchoring on incorrect old verdict | Reassess current evidence; document resolution. |
| Hostile input | Legitimate instruction examples misidentified | Context-aware distinction; paired fixtures. |
| Missing evidence | Reviewer may infer unavailable facts | Require insufficient-evidence failure or explicit permitted exception. |

## 8.2 Combining rules

Three reviewers: majority checks, median scores. Two: agreement/split and minimum scores. One: verdict stands. Retain these decisions.

Same model and rubric can produce correlated errors. Agreement is not proof of correctness. Disagreement helps reveal ambiguity. Preserve individual explanations. A defect missed by every reviewer cannot be repaired by aggregation. Measure these limitations rather than claiming the reviewer count provides statistically independent evidence.

## 8.3 Rounds and decision lifecycle

Requiring a change to address a prior failed item discourages random score shopping, but reviewers can overlook already-present evidence. Do not force authors to invent content changes to satisfy an erroneous previous verdict. Use appeal for disputed judgments and clarify interpretation correction.

| Trigger | Expected behaviour |
|---|---|
| Content changed | New round. |
| Trusted standard changed | New round even with same content. |
| Invalid model output | Retry execution; not completed substantive round. |
| Disputed prior verdict | Appeal path. |
| New editor ruling | Recompute effective decision; immutable original scorecard. |
| Identical content and standard | Applicable cache. |

## 8.4 Why Task 23 is insufficient

Task 23 instructs: “If a must-pass check is caught in fewer than 2 of 3 runs on its injected case, or fails a clean case in 2 of 3 runs, reword that check ... and repeat.” This tunes against a few known examples, not unseen submissions. It also conflicts with the production cache and main-only configuration (B07–B09).

### Small sample size and non-independence

Two detections in three trials yield 66.7% observed detection. If independent Bernoulli observations were assumed, the exact 95% binomial interval is approximately 9%–99%. Even 3/3 produces approximately 29%–100%. These illustrative intervals are not a valid generalisation estimate for repeated identical LLM inputs with correlated errors. Three runs are useful smoke/stability tests, not evidence of high reviewer accuracy.

| Design | What it measures |
|---|---|
| One defective contribution, three runs | Variability on that example. |
| Ten distinct defective contributions, one run each | Diversity/generalisation across those examples. |
| Ten distinct contributions, three runs each | Both, with contribution-level clustering. |

### Overfitting and label quality

Maintain separate development fixtures for tuning, held-out evaluation fixtures for release, real discrepancies for monitoring and a regression set for previously fixed defects. Freeze labels before testing. An editor ruling is not automatically indisputable scientific truth: distinguish policy interpretation from factual correctness and document label uncertainty/disagreement.

### Unrepresentative cases

Include straightforward clean work, unconventional but correct work, negative results, restricted-data work with permitted references, specialist technical material, and borderline dimension thresholds. Cover both Paper kinds. Include multiple interacting defects as well as single-defect diagnostic examples. Ensure each injected case has expected applicable check(s); avoid claiming that one mutation changes exactly one check when the underlying requirements overlap.

## 8.5 Practical calibration progression

| Stage | Scope |
|---|---|
| Developer smoke | Four clean fixtures plus applicable defects; three genuinely uncached runs per case. |
| Pilot | Roughly 20–30 diverse contributions or variants across all types and both Paper kinds. |
| Held-out release evaluation | Cases not used to refine prompts. |
| Early production monitoring | Confirmed discrepancies, false failures and rulings. |
| Growing benchmark | More genuinely distinct cases as real work accumulates. |

The suggested sample count is pragmatic, not sufficient by itself for strong population-wide claims. Avoid an enormous pre-pilot benchmark; be explicit about limited assurance and continue measuring the actual gate.

| Metric | Reason |
|---|---|
| Defect detection rate | Detect real problems. |
| False-failure rate | Avoid rejecting legitimate work. |
| False-pass rate | Weak work passing. |
| Per-check agreement | Locate unstable criteria. |
| Dimension variability | Threshold stability. |
| Whole-contribution decision accuracy | Actual publication decision. |
| Invalid-output rate | Runtime structural reliability. |
| Reviewer elapsed time | Author cost. |
| Editor intervention rate | Operational burden. |

Report counts and denominators as well as rates. Distinguish independent contributions from repeated runs; report per-type and per-check coverage and uncertainty where meaningful. Measure individual reviewers and combined publication decisions. Script outcomes must have separate metrics from model outputs. Never turn a calibration-only candidate output into a production scorecard. Define version-bump and release process consistently for prompt, model and criterion changes.

---

# 9. Build order and early risk discovery

The current sequence prioritises schemas/governance, comprehensive scripts, Review, calibration, Write, survey Paper and Contribute before Read, Implement and the common-author Task 31A. It risks building most of the platform before testing the primary value proposition.

## 9.1 Proposed milestone order (retain full eventual scope)

| Milestone | Deliverable | Question answered |
|---|---|---|
| 0 | Baseline existing repo and corrected contracts | Can evolution occur safely? |
| 1 | Minimal Note/evidence model | Can an honest small contribution be represented without ceremony? |
| 2 | Note script checks and one real reviewer | Does integration work? |
| 3 | Minimal Read inventory and record mode | Can existing evidence be discovered with few questions? |
| 4 | Minimal Write and Contribute dry run | Can existing work become a submission quickly? |
| 5 | Early thin Task 31A | Is there actual author value? |
| 6 | Other types and governance lifecycle | Can sophisticated contributions be supported? |
| 7 | Expanded calibration and survey acceptance | Does gate behave consistently? |
| 8 | Site and reputation | Can knowledge be discovered/recognised? |
| 9 | Platform Paper | Can A4E substantiate effectiveness? |
| 10 | Knowledge base | Remains parked. |

## 9.2 Most likely failures, in order

| Rank | Risk | Why |
|---|---|---|
| 1 | Honest work rejected by scripts | Numeric detection, reference access, Markdown edge cases. |
| 2 | Real reviewer invocation fails | Registration, model selection, packet continuity, invalid output. |
| 3 | Evidence reconstruction too laborious | Real projects lack perfect records. |
| 4 | Semantically wrong yet grounded-looking drafts | Number membership rather than relationships. |
| 5 | Later rulings break old scorecards | Original/effective decision conflation. |
| 6 | Stale config/submission errors | Clone state, fork permissions, cache. |
| 7 | Reviewer disagreement | Small non-held-out calibration set. |
| 8 | Survey fails own reproducibility gate | Historical search counts unreconstructable. |
| 9 | Governance creates editor bottleneck | Appeals, splits, discrepancies, verification disputes. |

Build a real small Note from existing project evidence first, not the complete validator or polished site. This does not remove eventual features; it tests critical uncertainty sooner.

---

# 10. Open-source reuse and licensing

The direction is sound: extract narrow prompts, rubrics and workflow patterns rather than importing full autonomous research systems. Apply the global MIT/Apache-2.0/BSD restriction at file level, not merely repository level. Licensing descriptions below reflect the supplied plan and prior review; they are not a fresh exhaustive audit.

| Source | Current form | Recommended treatment |
|---|---|---|
| Skepthical prompts/data | Adapt, CC BY 4.0 | Idea only under existing allowlist; CC BY 4.0 allows commercial reuse but is outside owner policy. MIT code considered separately. https://github.com/inigozubeldia/skepthical-benchmark |
| K-Dense scientific-agent-skills | MIT adapt | Retain inspected skill material. Prior review checked pinned scientific-writing and peer-review SKILL.md licence declarations; inspect each supporting file separately. https://github.com/K-Dense-AI/scientific-agent-skills/blob/4c84072e38c3/skills/scientific-writing/SKILL.md |
| PaperQA | Apache-2.0 adapt | Selected verified permissive prompt files only; exclude AGPL subpackage. |
| OpenScholar | Apache-2.0 adapt | Selected prompt patterns; avoid restricted retrieval subsystem. |
| AI Scientist v3 | Apache-2.0 adapt | Selected prompts/schemas; exclude bundled styles, datasets, example papers and unrelated artifacts without separate clearance. |
| ReproAgent | MIT adapt | Retain contract/bounded repair; avoid entire orchestration runtime. |
| PaperBench | MIT adapt | Code/rubric patterns; benchmark papers/artifacts may have separate licences. |
| PaperOrchestra | Apache-2.0 adapt | Retain writing patterns; remove “Never explicitly state a limitation”. |
| JOSS | MIT adapt | Verify documentation-specific licence at pinned commit. |
| Curie | Apache-2.0 adapt | Exact commit/path first; idea reference until verified. |
| data-to-paper | MIT adapt | Exact source files and pinned commit required. |
| citegate | MIT adapt | Pin commit/path; current HTTP checks do not implement all promised integrity functionality. |
| VeriRepro | Appendix A adaptation | Missing from main register/task instructions; add provenance or idea only. |
| Docling | Optional helper | Keep optional; model weights/dependencies need separate clearance. |
| releasing-research-code | Appendix A adapt | Add register if reused; otherwise idea only. |
| Academic Research Skills | CC BY-NC idea only | Correct; independently express and implement. |
| AI-Researcher | No licence, idea only | Conservative policy appropriate. |
| AI Scientist v1/v2 | Custom licence, idea only | Retain. |

`THIRD_PARTY.md` alone may not satisfy every licence obligation. Preserve required copyright and licence text and Apache NOTICE obligations when applicable. Register upstream repository, full SHA, exact path, applicable file licence, reuse form, modifications, required notices and destination file. Record actual reused material, not just planned references. Reconcile Section 3 with all task and Appendix A rows, including any planned adaptation that is never implemented. Do not allow a repository name restriction to erase attribution.

**Verification limit:** The preceding review checked the mixed Skepthical licence, pinned K-Dense skill declarations and relevant Claude Code/GitHub runtime documentation. Other licence descriptions largely follow the plan and require verification before copying. No new licence audit was conducted for this export.

---

# 11. What should remain unchanged

| Area | Assessment |
|---|---|
| Four types and fixed reviewer/star counts | Retain. |
| Author declares type | Retain. |
| Per-check gate and dimension thresholds, no overall score | Retain. |
| Local review, deterministic CI | Retain with lifecycle fixes. |
| Pure-function combining | Retain. |
| Git source of truth | Retain. |
| File-based skill interfaces | Retain. |
| Claims-first drafting | Retain. |
| Negative results valid | Retain. |
| Bounded Write revisions | Retain. |
| Reviewers never execute submitted code | Retain. |
| Simple handles | Retain. |
| Evolve existing repository | Retain. |
| Knowledge base last | Retain. |

No database, new agent framework, hosted evaluation platform, complex identity system or workflow engine is necessary to address these findings. Most changes are contract corrections, state-transition definitions, CLI operations and tests.

# 12. One concern about a settled decision

The owner asked not to reopen decided rules. One operational concern is worth recording separately: rewarding activity without ensuring substance may encourage optimisation of the leaderboard rather than organisational knowledge. Retain the star allocations; monitor duplicate activity, concentrated reciprocal verification and low-substance rulings during the pilot. Deduplicate events and preserve evidence requirements rather than invent a more elaborate scoring system.

# 13. Final recommendation and revision priorities

Return the plan for one focused revision before implementation. Do not expand architecture.

| Priority | Outcome |
|---|---|
| P0 — Correct contracts | Resolve blockers, especially fingerprint, scorecards/history, rulings, review sessions, calibration and run records. |
| P1 — Deterministic integrity | Precise guarantees, honest edge cases, avoidable validation gaps closed. |
| P2 — Prove five skills | Behavioural evaluations and real runtime integration, not phrase-presence acceptance alone. |
| P3 — Product risk | Early existing-work-to-Note vertical slice before completing all publishing infrastructure. |

Fable should return a finding-by-finding disposition, updated task dependencies and an explicit list of still-unverified repository assumptions. Avoid guaranteeing that the survey or platform Paper passes until their actual evidence satisfies the declared type. The existing repository source, tests and original spec sections outside Appendix A were not inspected in this review, so repository integration assumptions must be checked before implementation.

The greatest risk is not failure to build the platform. It is successfully building a comprehensive publication gate that employees find too inconvenient to use. Test the two promises together: **Does A4E make publishing easier? Does A4E make published work more trustworthy?** Neither is sufficient on its own.

# 14. Questions for the owner (only decisions that need owner input)

1. **Publication history:** When a contribution changes substantially, should a previous version remain available as an immutable published version, or should the new version replace it while Git retains history?
2. **Restricted evidence:** May A4E accept quantitative claims backed by externally retained artifacts inaccessible to the deterministic validator, provided limitations are disclosed and reviewers accept them?
3. **Calibration release threshold:** Is the first release explicitly a limited experimental pilot with modest calibration evidence, or must it support dependable broad enterprise use immediately?
4. **Model/network access:** Which approved model endpoints, scholarly reference providers and internal sources may handle enterprise materials?
5. **Primary success criterion:** Reduced author attention, increased contribution quality or increased participation? Measure all three, but choose the primary criterion for deciding pilot success.
