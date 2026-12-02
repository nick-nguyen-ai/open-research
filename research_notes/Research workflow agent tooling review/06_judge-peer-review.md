# 06 - Judge skill: automated peer review, LLM judging and CI review gates

Researcher notes, review date 2026-12-01. Protocol: 00_protocol.md. Status: COMPLETE 2026-12-02.

## 1. Scope and what was covered

Repositories (read-only through `gh api` at pinned SHAs):

| Repository | Full SHA inspected | Head commit date |
|---|---|---|
| Imbad0202/academic-research-skills | fb8161a413ece8d45a2d9f5026d8a58d72b8908e | 2026-12-01 |
| Ahren09/AgentReview | 9ce5ec762eaba2d1cdff2f965ce11430b5be9361 | 2026-05-10 |
| zhu-minjun/Researcher | 8c1b253092f3f41b3efc414fb189004855bb49f8 | 2026-03-05 |
| promptfoo/promptfoo | 4993336bbd6ebc2c79201e82b92b7fd6645a4984 | 2026-12-01 |
| anthropics/claude-code-action | b316733c35db57a22f891345e735bf74e2ed4ac8 | 2026-11-30 |
| inigozubeldia/skepthical-benchmark | c82f204a4bbe580f80bb8b9f77cbb310385dbde6 | 2026-11-05 |

Plus: official NeurIPS and ICML review standards (fetched from neurips.cc and icml.cc), and
published evidence on LLM reviewer reliability (arXiv). The web parts were gathered by two
helper agents (model: opus) using WebFetch/WebSearch with generic queries only; their
reports were read in full and are recorded in sections 4a and 4b with their own caveats.
Numbers from those reports came through a WebFetch summarisation layer; spot-check against
the PDF before quoting in a final deliverable.

## 2. Search and access log

All GitHub reads used `gh api` at the pinned SHA (tree listing with `?recursive=1`, file reads with `contents/PATH?ref=SHA` and raw accept header), 2026-12-01 to 2026-12-02. Web reads were done by two helper agents (model opus) with WebSearch/WebFetch on 2026-12-01.

| Source | Query or path | Date | Results | What I took |
|---|---|---|---|---|
| GitHub API | `commits/<prefix>` for all 6 repos | 2026-12-01 | 6 full SHAs | Full SHAs and commit dates (section 1) |
| GitHub API | recursive trees of 6 repos | 2026-12-01 | 3,355 / 86 / 59 / 7,139 / 290 / 2,549 paths | Layout, licence files, candidate paths |
| GitHub API | LICENSE files (ARS `LICENSE`, AgentReview `LICENSE`, Researcher `LICENSE.md`, promptfoo `LICENSE`, claude-code-action `LICENSE` + `base-action/LICENSE`, skepthical `LICENSE-CODE` + `LICENSE-DATA`) | 2026-12-01 | 8 files | Licence verdicts |
| GitHub API | ARS: `academic-paper-reviewer/SKILL.md`, `references/{sprint_contract_protocol,calibration_mode_protocol,editorial_decision_standards}.md`, `shared/contracts/reviewer/full.json`, `academic-pipeline/references/{pipeline_state_machine,integrity_review_protocol,claim_verification_protocol,ai_research_failure_modes}.md`, README.md, GOVERNANCE.md | 2026-12-01 | 11 files (partly, via grep/sed) | Panel, contract, aggregation, gates, calibration framing |
| GitHub API | promptfoo: `src/assertions/llmRubric.ts`, `src/matchers/{llmGrading,rubric}.ts`, `src/prompts/grading.ts`, `src/assertions/ragDefaults.ts`, `src/providers/defaults.ts`, `src/telemetry.ts`, `src/remoteGrading.ts`, docs `model-graded/{llm-rubric,index}.md`, `telemetry.md`, `integrations/ci-cd.md`, `usage/command-line.md`, `providers/aws-bedrock.md`, `examples/amazon-bedrock/models/*.yaml` | 2026-12-01 | 14 files | Rubric config, threshold logic, telemetry, Bedrock grader, CI exit codes |
| GitHub API | claude-code-action: `action.yml`, `base-action/action.yml`, `base-action/README.md`, `docs/{usage,security,cloud-providers,capabilities-and-limitations}.md`, `examples/test-failure-analysis.yml`, `agent-approval-check/README.md` | 2026-12-01 | 9 files | Structured output, Bedrock OIDC, untrusted-PR controls |
| GitHub API | AgentReview: README.md, `agentreview/role_descriptions.py`, `agentreview/arguments.py` | 2026-12-01 | 3 files | Roles, phases, review form and scale, findings |
| GitHub API | Researcher: readme.md, LICENSE.md, `ai_researcher/{deep_reviewer,cycle_reviewer}.py`, `evaluate/DeepReview/{evalate,win_rate_evaluate}.py` | 2026-12-01 | 6 files | Model vs prompt split, output format, metrics, licence |
| GitHub API | skepthical: README.md, `data/2604.20080/{manifest.json,v1/injections.json}`, `evaluation_pipeline/pipeline/verifier.py`, `prompts/*.txt`, `analysis/output/{table2_detection,section3_numbers,appD_panel_agreement,appL_inter_reviewer}.txt` | 2026-12-02 | 10 files | Injection design, adjudication, results |
| GitHub API | repo metadata `open_issues_count` (AgentReview, Researcher) | 2026-12-02 | 2 | Maintenance signal |
| Local | `seeds/chatgpt-report.md`, `seeds/perplexity-report.md` grep for my repos | 2026-12-01 | about 20 hits | Seed claims to check |
| Web (helper) | neurips.cc 2026 ReviewerGuidelines, 2026 MainTrackHandbook, 2025 ReviewerGuidelines, 2024 ReviewerGuidelines, PaperChecklist, 2025 LLM policy, 2026 ai-reviewing-experiment; icml.cc 2026 ReviewerInstructions, 2026 LLM-Policy; ICML blog post on LLM-policy violations | 2026-12-01 | 10 pages fetched, none failed | Section 4a |
| Web (helper) | Generic searches such as "LLM peer review agreement human reviewers", "LLM judge score variance", "checklist evaluation LLM judge"; arXiv pages 2310.01783, 2408.06292, 2510.08867, 2503.08569, 2510.27106, 2403.18771, 2410.03608, 2303.16634, 2306.05685 | 2026-12-01 | 9 papers verified from arXiv pages | Section 4b |

## 3. Extraction forms

## Imbad0202/academic-research-skills

- Full SHA inspected: fb8161a413ece8d45a2d9f5026d8a58d72b8908e (commit date 2026-12-01)
- Licence (from LICENSE file, with path): `LICENSE` - Creative Commons Attribution-NonCommercial 4.0 International (full CC BY-NC 4.0 text, copyright 2026, individual author). | other licence notices found: README.md line 5 badge and "## License" section (lines 347-357) restate CC BY-NC 4.0 and spell out the NonCommercial term. `academic-paper-reviewer/SKILL.md` frontmatter has no licence field. No per-directory LICENSE files in the 3,355-path tree. **RESTRICTED SOURCE: design described in my own words; no prompt, rubric or contract text copied.**
- Owner credibility: individual maintainer; 59,220 stars per protocol table. README cites external literature as motivation (an arXiv survey, a Nature paper on an autonomous research system) but there is no paper by the project itself.
- Maintenance: very active. Head commit 2026-12-01; README changelog shows v3.24.5 dated 2026-11-26; 14 GitHub workflow files (pytest, eval-harness, spec-consistency, test-count-monotonic, release-cooldown and others). Large eval assets (`evals/heldout` about 1,160 paths, `evals/gold`, `evals/calibration`) and about 500 test fixtures. Commit count not fetched.
- What it is: a suite of Claude Code skills (deep-research, academic-paper, academic-paper-reviewer, academic-pipeline orchestrator, sr-screener) that runs a human-in-the-loop research-to-paper pipeline. The reviewer skill simulates a journal review panel; the pipeline wraps writing and review in mandatory integrity gates and a bounded revision loop. It is unusually explicit about what its review outputs do NOT establish (calibration, independence).
- Architecture:
  - **Pipeline state machine** (`academic-pipeline/references/pipeline_state_machine.md`, 415 lines): INIT -> Stage 1 research -> Stage 2 write -> Stage 2.5 integrity gate -> Stage 3 review -> Stage 4 revise -> Stage 3' re-review -> Stage 4' re-revise (only on Major) -> Stage 4.5 final integrity gate -> Stage 5 finalize -> Stage 6 process summary. Every stage ends at a user checkpoint; review-decision checkpoints are mandatory. Mid-entry is allowed (for example INIT -> Stage 3 with a verified paper).
  - **Bounded loop**: the prohibited-transitions table (same file, about lines 197-206) forbids skipping 2.5 before review, skipping re-review after revision, skipping 4.5 before finalize, returning from 4' to re-review (stated as max 1 round of re-revise), and any review after finalize. So the loop is: review -> revise -> re-review -> at most one more revise -> final integrity. Integrity gates retry at most 3 rounds, then escalate to a recorded user decision on the listed unresolved items. A Reject at Stage 3 offers restart at Stage 2 or abort.
  - **Reviewer panel** (`academic-paper-reviewer/SKILL.md`, 564 lines, v1.11.1): 7 agents in 3 phases. Phase 0 `field_analyst_agent` analyses the field and writes configuration "cards" for 4 dynamic seats; the user must confirm the cards before any seat runs. Phase 1 runs 5 seats: Journal-Fit Reviewer (`eic_agent`), methodology, domain, perspective (cross-disciplinary), and a fixed Devil's Advocate. Phase 2 `editorial_synthesizer_agent` combines. Phase 2.5 optional Socratic revision coaching when the decision is not Accept. Modes: full, re-review, quick, methodology-focus (2 seats), guided, calibration.
  - **Independence handling**: seats commit without seeing peer outputs, each in a fresh invocation context. What was actually achieved (context freshness, peer visibility, model family, provider, accountable human) is recorded in a typed artifact `review-panel-provenance/1.0` (`shared/contracts/reviewer/review_panel_provenance.schema.json`, built and replay-validated by `scripts/review_panel_provenance.py`). The project explicitly refuses to call persona separation "independence"; same-family panels get a correlated-error disclosure. An optional cross-model track moves Reviewer 2 onto a second model family, gated on env config plus explicit user consent because the manuscript leaves for another provider. GOVERNANCE.md (lines 30-48) adds that a second model is not a second person and is not organisational independence.
  - **Sprint contract** (`academic-paper-reviewer/references/sprint_contract_protocol.md`, 300 lines): each seat is two physically separate calls. Phase 1 is paper-content-blind: the seat sees only the contract JSON and title/field/word count, restates the contract and commits a per-dimension scoring plan (what would trigger block, warn, fatal). Phase 2 sees the paper inside a data delimiter and outputs per-dimension scores and a review body. Stated purpose: stop the reviewer reading the paper first and then rationalising the standard. Lint scripts (`check_sprint_contract.py`, `check_phase_conformance.py`) gate each seat; a dropped seat aborts the round (`[PANEL-SHRUNK]`) instead of re-thresholding on a smaller panel.
  - **Verdict combination** (sprint_contract_protocol.md section 8 and `shared/contracts/reviewer/full.json`): contract `reviewer/reviewer_full/v2`, panel_size 5, six acceptance dimensions D1-D6 (methodology rigour, domain accuracy, argumentative coherence, cross-disciplinary relevance, writing and structure, venue fit and contribution). Each has a priority (mandatory, high, ...) and `eligible_roles` (only the owning seats' scores count). Scores are ordinal labels block / warn / pass / not_assessed, not numbers. Six failure conditions F0-F5 have numeric severity (95, 90, 70, 60, 40, 10), a cross-reviewer quantifier (any / majority / all) and an action that sets the decision (reject, major, minor, accept). The synthesizer is mechanical: build a role-scoped matrix, evaluate each condition, highest-severity fired condition wins. Averaging within a dimension is forbidden unless the quantifier is majority. Each Devil's Advocate CRITICAL finding must be adjudicated visibly and blocks a silent Accept.
  - Older narrative path: `academic-paper-reviewer/references/editorial_decision_standards.md` (236 lines) has a decision matrix over 4 recommendations and a revision-round policy (beyond 2 Major rounds, force Accept or Reject). README says no numerical total is mapped to a decision.
  - **Integrity gates** (`academic-pipeline/references/integrity_review_protocol.md`, 110 lines): Stage 2.5 runs phase A (100% of references for existence and bibliographic accuracy), B (at least 30% citation-context spot check), C (100% of statistical/data surfaces), D (at least 30% originality), E (risk-stratified claim verification). Stage 4.5 raises B to 100%, D to at least 50% (100% for changed paragraphs), E to 100% of registered claims, and needs zero issues. Both state PASS is not a certificate of correctness. A 7-mode failure checklist (`academic-pipeline/references/ai_research_failure_modes.md`: implementation bug passing self-review, hallucinated citation, hallucinated result, shortcut reliance, bug reframed as insight, methodology fabrication, frame-lock) runs at both gates.
  - **Claim-to-evidence** (`academic-pipeline/references/claim_verification_protocol.md`, 290 lines): claims extracted into a Claim Registry with tier labels (high-impact, random sentinel, top-up, not selected); high-impact (headline, numerical, causal, methods-critical, disputed) checked 100%, plus a 10% random sentinel of the rest (min 3, max 10). Source tracing and cross-referencing with persisted evidence rows; advisory-only checks for scope conformance, novelty claims and claim-strength drift across revisions. Five-level verdict: verified, minor distortion, major distortion, unverifiable, unverifiable-access (a note, never blocks). FAIL on any major distortion or unverifiable.
  - **Provenance**: JSON schemas for citation and experiment provenance (`shared/contracts/passport/citation_provenance.schema.json`, `shared/contracts/passport/experiment_provenance_entry.schema.json`) travel in a "passport" artifact between stages; the user declares at intake whether the paper reports experiments they ran themselves.
- Runtime dependencies: Claude Code (skills, optional PreToolUse write-scope hook in plugin install); Python helper scripts (linters, checkers, provenance builder); optional second model family via `ARS_CROSS_MODEL`; bibliographic index lookups for the citation gate (network). No GPU.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| academic-paper-reviewer/references/sprint_contract_protocol.md | 300 | Blind-commit-then-review two-call protocol, lint gates, mechanical synthesizer | Judge, Write | idea only (NC) |
| shared/contracts/reviewer/full.json | 3.9 KB JSON | 6 dimensions with priority and owning roles; 6 severity-ranked failure conditions mapped to decisions | Judge | idea only |
| shared/sprint_contract.schema.json | opened, line count not taken | JSON Schema for the contract format | Judge | idea only |
| academic-paper-reviewer/SKILL.md | 564 | 5-seat panel + synthesizer, checkpoint and iron rules, 6 modes | Judge | idea only |
| academic-paper-reviewer/references/calibration_mode_protocol.md | 256 | Calibration on gold papers: 3-paper directional tier, 5-20 papers x 5 runs full tier; FNR/FPR/balanced accuracy; epistemic-status labels | Judge | idea only |
| shared/contracts/reviewer/review_panel_provenance.schema.json, scripts/review_panel_provenance.py | 263, 744 | Typed record of the independence actually achieved per seat; deliberately has no binary "independent" field, keeps six separate axes, unknown stays unknown | Judge | idea only |
| academic-pipeline/references/pipeline_state_machine.md | 415 | Stage graph, legal and prohibited transitions, bounded revise loop | Write, Judge, Contribute | idea only |
| academic-pipeline/references/integrity_review_protocol.md | 110 | Pre-review and final integrity gates with coverage percentages | Write, Contribute | idea only |
| academic-pipeline/references/claim_verification_protocol.md | 290 | Claim registry, risk-stratified sampling, verdict taxonomy, pass/fail rule | Write, Judge | idea only |
| academic-pipeline/references/ai_research_failure_modes.md | 186 | 7 AI-research failure modes checked at gates | Judge, Write | idea only |
| academic-paper-reviewer/references/editorial_decision_standards.md | 236 | Decision matrix; revision-round policy | Judge | idea only |

Most valuable components (own words, nothing copied):
1. **Blind pre-commitment, then review** (sprint_contract_protocol.md sections 1-2). The seat first sees only the rubric contract and paper metadata and must restate the rubric and write, per dimension, what evidence would trigger each severity. Only then, in a new call, does it see the paper (as untrusted data) and score. For our Judge this is a cheap guard against post-hoc rubric drift and fits "configurable metrics": the metric file is the contract.
2. **Mechanical, severity-ranked aggregation** (full.json plus section 8). Each dimension is owned by specific roles; scores are ordinal labels; failure conditions are declarative predicates with any / majority / all quantifiers; the highest-severity fired condition decides; no averaging. Maps onto per-contribution-type thresholds (swap the contract per type) and onto CI pass/fail (a fired blocking condition = failing check).
3. **Honest calibration framing** (calibration_mode_protocol.md "Epistemic status" and "Ensembling and interpretation notes"). Live reviews are labelled not calibrated. Calibration needs a gold set (5-20 papers x 5 runs, majority vote for the categorical verdict) and reports decision-level FNR / FPR / balanced accuracy; the profile holds only for that domain, venue, rubric and model topology; same-family evaluation can understate error; external studies' numbers must not be imported as correction factors.
4. **Provenance of independence** (review_panel_provenance schema). Instead of asserting independence, record per seat: context freshness, peer-output visibility, model family, provider. Our Judge can emit such a block to show it never saw the writer's context.
5. **Claim-verification gate** (claim_verification_protocol.md). Risk-stratified sampling and a verdict scale with a "could not access" level that never blocks. A good model for the Write skill's embedded evaluator and a Judge "evidence support" metric.

### Fit to the five skills
Read: weak - deep-research skill exists but was outside my scope; not inspected.
Implement: weak - a companion experiment agent is mentioned in the README; not inspected.
Write: strong - integrity gates, claim verification and the bounded revise / re-review loop are the "revise until minimum quality" pattern.
Judge: strong - the most complete reviewer-panel design found (blind pre-commitment, role-scoped dimensions, declarative failure conditions, provenance, calibration protocol).
Contribute: weak - the final integrity gate is a natural pre-submit check, but nothing about PR submission.

### What must change to use it in a coding-agent skill
- Licence forbids commercial use: re-implement from the design in our own words and schema.
- Collapse the 7-agent, multi-checkpoint flow into a non-interactive Judge: CI has no user to confirm reviewer cards, so cards and contracts must be committed config per contribution type.
- Replace journal decisions (accept / minor / major / reject) with our scorecard and per-type thresholds; keep ordinal labels and quantifier logic.
- The machinery is very heavy (dozens of lint scripts and schemas, issue-number-driven exceptions); take the core ideas, not the implementation.

### Risks and unknowns
- NC licence: no copying of prompts, rubrics or contract JSON.
- Complexity: SKILL.md and protocols are dense with versioned exceptions; hard to audit; token cost likely high (sprint protocol section 10 covers cost; not read).
- The project says its own live reviews are NOT_CALIBRATED and that applying a calibration profile to live reviews is not wired. No measured agreement-with-human figure was found in the files read.
- Panels share one model family by default; the project flags this as correlated error.

### Seed claims checked
- Licence CC BY-NC 4.0 (both seeds): confirmed from `LICENSE`.
- ChatGPT seed: pipeline has bounded revision loops and mandatory integrity checkpoints - confirmed (`pipeline_state_machine.md`). Paths `academic-pipeline/SKILL.md`, `academic-paper-reviewer/SKILL.md`, `deep-research/SKILL.md`, `academic-pipeline/references/pipeline_state_machine.md` - all exist at the pinned SHA. Verdict "reference only" - agreed.
- Perplexity seed: "seven-agent panel: journal-fit reviewer, three dynamic reviewers, devil's advocate" - confirmed, with precision: 7 agents = field analyst + 5 review seats + synthesizer. "Criterion-bound, evidence-anchored narrative judgements" - confirmed wording appears in README. "941 commits" - could not check (commit count not fetched). Perplexity verdict "Adapt with legal review" - contradicted by the protocol rule: NC licence means reference only.

### Verdict: reference only - the strongest Judge design in this set (blind pre-commit, mechanical severity-ranked aggregation, honest calibration labels), but CC BY-NC 4.0 means re-implementing ideas only.

## promptfoo/promptfoo

- Full SHA inspected: 4993336bbd6ebc2c79201e82b92b7fd6645a4984 (commit date 2026-12-01)
- Licence (from LICENSE file, with path): `LICENSE` - MIT (copyright line names the project, 2025). | other licence notices found: none looked for beyond the root LICENSE in the parts read (scope limited to model-graded rubric and CI).
- Owner credibility: company-backed open source project (organisation account); 27,890 stars per protocol table. No linked paper.
- Maintenance: very active; head commit 2026-12-01; 7,139 paths in the tree. Commit count not fetched.
- What it is: a CLI and library for evaluating LLM outputs from a YAML config of prompts, providers and test cases with assertions. Assertions range from deterministic (contains, is-json) to model-graded (`llm-rubric`, `g-eval`, `factuality`, `agent-rubric`, `select-best` and others). It also does red teaming, which is out of scope here.
- Architecture (rubric parts only): `src/assertions/llmRubric.ts` (42 lines) is a thin handler that calls `matchesLlmRubric` in `src/matchers/llmGrading.ts` (612 lines). That calls `runJsonGradingPrompt` in `src/matchers/rubric.ts`, which loads the rubric prompt (custom `rubricPrompt` or the default in `src/prompts/grading.ts`), renders it with template variables (`output`, `rubric`, plus test vars; rubric.ts imports a Nunjucks engine), picks the grader provider, calls it, parses the JSON reply and derives a verdict with `deriveVerdictFromGrader` (rubric.ts lines about 836-875). `finalizeGradedAssertion` (`src/assertions/ragDefaults.ts` lines 23-48) applies `not-` inversion but keeps grader failures as failures.
- Runtime dependencies: Node.js; any configured provider (OpenAI, Anthropic, Bedrock, Azure, Vertex, local vLLM and many more). Default grader is chosen from whatever credentials are present (docs list `gpt-5` for an OpenAI key, `claude-sonnet-5` for an Anthropic key, and so on); Bedrock is not auto-selected and must be configured explicitly. Bedrock needs `@aws-sdk/client-bedrock-runtime`.

### How a rubric assertion is configured, thresholded and returned
- Config (`site/docs/configuration/expected-outputs/model-graded/llm-rubric.md` lines 12-23, 316-334): `assert: - type: llm-rubric, value: <rubric text>` with optional `threshold`, `provider` and test- or suite-level `options.rubricPrompt` / `options.provider`. `not-llm-rubric` inverts. Provider precedence: assertion > test.options > defaultTest.options (lines 164-166). A trap: `defaultTest.provider` without `defaultTest.options.provider` makes the target model also the judge (index.md lines 263-290).
- Grader prompt (`src/prompts/grading.ts` lines 11-30, MIT, short excerpt allowed): a system message saying the grader grades output against a user rubric and must answer with JSON `{reason: string, pass: boolean, score: number}`, with two few-shot examples, and a user message wrapping `<Output>` and `<Rubric>`. There is also an agentic variant (`DEFAULT_AGENT_GRADING_PROMPT`, lines 32+) that explicitly treats evaluated output and repo files as untrusted evidence.
- Threshold logic (`src/matchers/rubric.ts` about lines 836-875, verbatim behaviour): if the grader gives no `pass`, a finite score decides (`score >= threshold`, or `score > 0` if no threshold); if it gives `pass`, then with a threshold both `pass` and `score >= threshold` must hold; without a threshold the score is ignored for pass/fail. A reply with neither a pass nor a finite score is a grader failure, and inversion never turns a grader failure into a pass. Docs (lines 335-366) warn that without a threshold `{pass: true, score: 0}` passes.
- Excerpt, `src/matchers/rubric.ts` (verdict when the grader supplied `pass`):
  ```ts
  let pass =
    typeof parsed.pass === 'boolean'
      ? parsed.pass
      : /^(true|yes|pass|y)$/i.test(String(parsed.pass));
  ...
  if (hasThreshold) {
    pass = pass && score >= threshold;
  }
  ```
- G-Eval variant (`llmGrading.ts` about lines 500-608): model first proposes evaluation steps as JSON, then scores 0..maxScore; pass is `rawScore / maxScore >= threshold`.

### CI usage
- `site/docs/integrations/ci-cd.md` (582 lines): `promptfoo eval` with `-o results.json` (also HTML, JUnit XML); quality gates via `--fail-on-error` or a jq check on `results.stats.failures` / pass rate followed by `exit 1` (lines 109-126, 170-176). `--tag git.sha=...` attaches CI context. Cache via `PROMPTFOO_CACHE_PATH`.
- `site/docs/usage/command-line.md` line 172: `eval` exits with code 100 when at least one test fails or the pass rate is below `PROMPTFOO_PASS_RATE_THRESHOLD`; `PROMPTFOO_FAILED_TEST_EXIT_CODE` overrides it (line 1108). `--repeat <n>` runs each test n times (line 138) - a built-in way to measure judge variance. `--no-cache` stops reusing cached grader replies (relevant: a cached judge reply hides run-to-run variance).
- GitHub Action docs exist at `site/docs/integrations/github-action.md` and an example at `examples/integration-github-action/standalone-action.yaml` (not read in detail).

### Does it phone home?
- Yes by default. `site/docs/configuration/telemetry.md`: usage telemetry is on by default; an event is recorded per command run and per assertion type used (e.g. `llm-rubric`), with package version and whether it runs in CI; when a promptfoo account is logged in locally it also includes user ID and email. It states prompts, outputs, test cases, API keys and full configs are not sent. Disable with `PROMPTFOO_DISABLE_TELEMETRY=1`. Source `src/telemetry.ts` (lines 3-45) uses a PostHog client sending to an `EVENTS_ENDPOINT`, skipped when that variable is set.
- Update check: CLI checks the npm registry; disable with `PROMPTFOO_DISABLE_UPDATE=1`.
- `--share` uploads results to promptfoo cloud and creates a URL; command-line.md line 456 says it auto-shares when cloud is configured (use `--no-share`). The CI doc's GitHub Actions sample uses `--share` (line 166) - must be removed for internal content.
- Remote grading: `matchesLlmRubric` (llmGrading.ts lines 200-233) sends rubric and output to promptfoo's remote generation service only when no grader provider and no custom `rubricPrompt` is set AND the config is a red-team config; `src/redteam/remoteGeneration.ts` honours `PROMPTFOO_DISABLE_REMOTE_GENERATION` (imported by `src/remoteGrading.ts`). For plain evals with an explicit grader provider this path is not taken.

### Can the grader be pointed at AWS Bedrock?
- Yes. `site/docs/providers/aws-bedrock.md` lines 1702-1765 ("Model-graded tests"): set `defaultTest.options.provider.id: bedrock:<model-id>` with `config.region`, or an application inference profile ARN with `inferenceModelType`; or per assertion / per test. Grader models must accept chat-formatted prompts. Auth uses the standard AWS SDK credential chain (IAM role, `~/.aws/credentials`, env keys) or explicit config keys (lines 62-98).

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| src/prompts/grading.ts | 11-30 (default), 32+ (agent) | Default JSON grader prompt and agentic grader prompt with untrusted-evidence rule | Judge, Write | adapt |
| src/matchers/rubric.ts | about 836-960 | Verdict derivation (pass, score, threshold), grader-failure handling | Judge | adapt (logic) |
| src/assertions/llmRubric.ts | 42 | Assertion handler | Judge | idea only |
| src/assertions/ragDefaults.ts | 23-48 | Negation that never flips grader errors | Judge | idea only |
| site/docs/configuration/expected-outputs/model-graded/llm-rubric.md | 386 | Config, threshold semantics, misconfiguration traps | Judge | idea only |
| site/docs/configuration/expected-outputs/model-graded/index.md | 800 | Grader override precedence, judge-equals-target trap | Judge | idea only |
| site/docs/integrations/ci-cd.md | 582 | Quality gates, output formats, exit codes | Judge (CI) | adapt |
| site/docs/providers/aws-bedrock.md | 1702-1765 | Bedrock as grader | Judge | adapt |
| site/docs/configuration/telemetry.md | short | Telemetry scope and opt-out | Judge (CI ops) | reference |
| .claude/skills/promptfoo-evals/SKILL.md | 235 | Agent skill for writing promptfoo evals: find suite, prompts, providers, tests, assertions, validate; common mistakes (e.g. rubric must inline source the grader cannot see) | Judge (calibration harness) | adapt (MIT) |

### Fit to the five skills
Read: none.
Implement: none.
Write: moderate - a promptfoo suite could regression-test the Write skill's embedded evaluator.
Judge: strong as a calibration and regression harness for the Judge (golden set, `--repeat`, exit codes); moderate as the runtime judge itself, since its rubric grading is a single pass/score per assertion with no panel or evidence handling.
Contribute: none.

### What must change to use it in a coding-agent skill
- Use it to test the Judge, not to be the Judge: put a labelled calibration set of good and flawed write-ups in a promptfoo config, one `llm-rubric` (or better, several binary rubrics) per metric, run with `--repeat 3 --no-cache`, and track pass rates over versions.
- Always set an explicit grader provider (Bedrock) and an explicit threshold; set `PROMPTFOO_DISABLE_TELEMETRY=1`, `PROMPTFOO_DISABLE_UPDATE=1`, `PROMPTFOO_DISABLE_REMOTE_GENERATION=1`, and never pass `--share`.

### Risks and unknowns
- Telemetry on by default; email included if a promptfoo account is logged in.
- Without a threshold, a positive or pass-true verdict passes regardless of score - easy to misconfigure.
- Default grader depends on which API keys happen to be in the environment - non-deterministic across machines unless pinned.
- Rapid release cadence; pin the npm version.

### Seed claims checked
- ChatGPT seed: MIT - confirmed. Paths `src/assertions/llmRubric.ts`, `site/docs/configuration/expected-outputs/model-graded/index.md`, `.claude/skills/promptfoo-evals/SKILL.md` exist - confirmed. "Configurable model-graded rubrics, grader selection, CI integration" - confirmed. Risk note on telemetry and provider defaults - confirmed (telemetry default-on; default grader chosen from available keys).

### Verdict: adapt - use promptfoo (MIT) as the offline calibration and regression harness for the Judge, with Bedrock grader, explicit thresholds and telemetry and sharing turned off; borrow its verdict-derivation rules; do not make it the runtime Judge.

## anthropics/claude-code-action

- Full SHA inspected: b316733c35db57a22f891345e735bf74e2ed4ac8 (commit date 2026-11-30)
- Licence (from LICENSE file, with path): `LICENSE` - MIT (copyright 2025, the vendor). | other licence notices found: `base-action/LICENSE` - MIT, same holder. `base-action/MIRROR_DISCLAIMER.md` exists (not read).
- Owner credibility: official GitHub Action from the model vendor; 10,149 stars per protocol table.
- Maintenance: active; head commit 2026-11-30; 290 paths. Commit count not fetched.
- What it is: a composite GitHub Action that runs Claude Code inside a workflow, either in "tag mode" (respond to @claude mentions on issues and PRs) or in automation mode with a fixed `prompt`. `base-action/` is a thin lower-level wrapper that only installs and runs Claude Code. The full action adds actor permission checks, fork refusal, command restrictions for untrusted authors, and restoration of Claude config files from the base branch.
- Architecture: `action.yml` (464 lines) declares inputs (trigger settings, `prompt`, `settings`, `claude_args`, auth inputs, `use_bedrock`, `use_vertex`, `use_foundry`, `allow_fork_prs`, `restrict_untrusted_prs`, `allowed_bots`, `allowed_non_write_users`, comment-actor filters) and outputs (`conclusion`, `execution_file`, `branch_name`, `github_token`, `structured_output`, `session_id`), then runs TypeScript steps under Bun. `base-action/action.yml` (252 lines) has a subset of inputs (`prompt`, `prompt_file`, `settings`, `claude_args`, auth, provider switches) and the same `structured_output` output.
- Runtime dependencies: GitHub Actions runner; Bun; Claude Code CLI; one of the Anthropic API, Bedrock, Vertex or Foundry; GitHub App or workflow token.

### Schema-validated structured JSON output
- `docs/usage.md` lines 239-305: pass `--json-schema '<JSON Schema>'` in `claude_args`; the result is validated against the schema and all fields come back in one `structured_output` output string (composite actions cannot expose dynamic outputs). Read it with `fromJSON(steps.<id>.outputs.structured_output || '{}').field` in `if:` expressions, or pass it via `env:` to a shell step and parse with `jq`. Docs warn: the output is empty when the action skipped the run (hence the `'{}'` fallback); test fields against `true` because a missing field also equals false; always pass values through `env:` because `${{ }}` interpolation into a script lets a quote in Claude's answer break or inject shell.
- `action.yml` lines 190-192 and `base-action/action.yml` lines 102-104 document the same output.
- Worked example `examples/test-failure-analysis.yml` (line 50 schema with `required` fields and number bounds 0-1; lines 54-79 branch on confidence >= 0.7).

### AWS Bedrock authentication
- Yes. `action.yml` line 99 input `use_bedrock` ("Use Amazon Bedrock with OIDC authentication instead of direct Anthropic API"); line 361 sets `CLAUDE_CODE_USE_BEDROCK=1`; line 371 derives `ANTHROPIC_BEDROCK_BASE_URL` from `AWS_REGION`. `docs/cloud-providers.md` (141 lines): Bedrock, Vertex and Foundry use OIDC exclusively; example uses an AWS credentials step with `role-to-assume`, job permission `id-token: write`, `use_bedrock: "true"` and `--model <bedrock model id>` in `claude_args`; cross-region inference profiles need model access in every region of the profile.
- `docs/usage.md` lines 146-150: in the default auto permission mode, on Bedrock the account may need access to the safety-classifier model, otherwise actions needing review are blocked.

### Documented security practices for untrusted PRs (`docs/security.md`, 303 lines)
- Access control (lines 3-25): only users with write access trigger it; `allowed_bots` entries are not permission-checked (risky with `*` on public repos); `allowed_non_write_users` bypasses the write check and is labelled a significant risk; use the job-scoped `GITHUB_TOKEN`, never a personal access token.
- `pull_request_target` / `workflow_run` (lines 27-56): these run with the base repo's secrets; do not check out an untrusted ref into the workspace root before the action. Preferred: check out the base ref; if PR files are needed, check out the head into a subdirectory and pass it via `--add-dir`.
- Base-branch config restore (lines 58-72): on PRs the action restores `.claude/`, `.mcp.json`, `.claude.json`, `.gitmodules`, `.ripgreprc`, `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `.husky/` from the base branch (PR versions kept under `.claude-pr/` for reference). For authors without write access it also takes `.npmrc`, `bunfig.toml`, tracked `node_modules/`, and files named by `settings`, `plugin_marketplaces` and parts of `claude_args` from the base branch. Directly relevant: a PR cannot rewrite the Judge's skill or rubric if they live under `.claude/` or are named by inputs.
- Forks (lines 76-100): `allow_fork_prs` now defaults to false; fork PRs are skipped before any checkout; earlier default was true, so floating `@v1` users got the change silently. Other workflow steps that check out a fork run before the action can refuse.
- Running PR code (lines 102-133): `restrict_untrusted_prs` (default true) denies package managers, test runners, interpreters and shells for authors without write access. Recommended pattern for tests on fork PRs: run them in a separate no-secret `pull_request` workflow with `contents: read`, and let Claude read results with `actions: read`.
- Prompt injection (lines 168-176): content is sanitized (HTML comments, invisible characters, image alt text, hidden attributes, HTML entities stripped) but "new bypass techniques may emerge"; review raw external content; use `include_comments_by_actor` to allowlist. Auto mode is described as a review, not a boundary; for a strict tool list use `--permission-mode acceptEdits` or `default`.
- Logs (lines 277-303): `show_full_output` off by default because logs are public on public repos.
- `base-action/README.md` "Trust model" (lines 7-13): base-action enforces no trust boundary; caller must ensure the directory and prompt are trusted.
- `docs/capabilities-and-limitations.md` lines 16-21: Claude cannot submit formal PR reviews or approve PRs. So the merge block must be a status check, not a review.

### How a later step fails the check
- Not provided directly. The `conclusion` output reports execution success or failure of Claude Code, not the review verdict. The pattern (from usage.md) is a following step that reads `structured_output` via `env:` and exits non-zero. Sketch (my own, not from the repo):
  ```yaml
  - name: Enforce judge threshold
    env:
      SCORECARD: ${{ steps.judge.outputs.structured_output }}
    run: |
      test -n "$SCORECARD" || { echo "judge produced no output"; exit 1; }
      echo "$SCORECARD" | jq -e '.verdict == "pass"' > /dev/null
  ```
  Mark that job as a required status check in branch protection. Fail closed when the output is empty (skip, crash, schema failure).
- `agent-approval-check/README.md` (lines 1-30): a separate bundled action posts a commit status requiring N human approvals on PRs containing agent-authored commits; shows the vendor's own use of a required status check as the gate.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| action.yml | 464 | Inputs incl. fork and untrusted-PR controls, Bedrock switch, `structured_output` | Judge (CI), Contribute | copy (use as dependency, pinned by SHA) |
| base-action/action.yml | 252 | Minimal runner, same structured output, no trust checks | Judge (trusted contexts only) | copy |
| docs/usage.md | 355 | Structured outputs (239-305), permission modes (117-150) | Judge | adapt |
| docs/security.md | 303 | Fork, `pull_request_target`, config restore, injection, logs | Judge, Contribute | adapt |
| docs/cloud-providers.md | 141 | Bedrock via OIDC | Judge | adapt |
| examples/test-failure-analysis.yml | opened, line count not taken | Schema-validated JSON plus downstream conditional steps | Judge | adapt |
| agent-approval-check/README.md | opened, line count not taken | Required-status-check gate pattern | Contribute | idea only |
| .claude/agents/security-code-reviewer.md (and 4 sibling reviewer agents), .claude/commands/review-pr.md | 59, 20 | Repo's own code-review subagents (read-only tool lists) and a command that fans a PR review out to them | Judge | idea only (code review, not research write-ups) |

### Fit to the five skills
Read: none.
Implement: none.
Write: none.
Judge: strong - it is the CI runner for the same Claude Code skill used locally, with schema-validated JSON output, Bedrock OIDC, and documented controls for untrusted PRs.
Contribute: moderate - the action can open branches and PRs, and the security model covers bot-created PRs; but Contribute itself runs locally.

### What must change to use it in a coding-agent skill
- Run the Judge on `pull_request` (not `pull_request_target`) for same-repo PRs, or on a trusted base checkout with PR content passed read-only via `--add-dir`; keep the Judge skill and rubric under `.claude/` so they are restored from the base branch.
- Give the Judge a fixed `prompt` (automation mode), `--json-schema` for the scorecard, `--permission-mode default` with a read-only `--allowedTools` list, and `use_bedrock` with OIDC.
- Add a separate deterministic step that validates and thresholds the JSON and exits non-zero; mark it required.
- For local parity, run `claude -p` with the same skill, schema and model id.

### Risks and unknowns
- Defaults changed recently (fork PRs off; auto permission mode on); pin to a full commit SHA, not `@v1`.
- Sanitisation is best effort; PR content is the thing being judged, so injection risk cannot be removed, only contained by read-only tools and a deterministic gate.
- The `--json-schema` validation happens in Claude Code / Agent SDK; behaviour on repeated schema failure was not verified (not read).
- Auto mode on Bedrock may need extra model access for the classifier.

### Seed claims checked
- ChatGPT seed: MIT - confirmed. "Supports structured JSON output when a JSON schema is provided" - confirmed (`docs/usage.md` 239-305). Paths `action.yml`, `base-action/action.yml`, `docs/usage.md` exist - confirmed. Risk "a successfully executed action is not a successful review" - confirmed: `conclusion` reports execution status only.

### Verdict: adopt - use it (pinned by SHA, Bedrock via OIDC, fixed prompt, read-only tools, `--json-schema`) as the CI runner for the Judge, with our own deterministic threshold step as the required check.


## Ahren09/AgentReview

- Full SHA inspected: 9ce5ec762eaba2d1cdff2f965ce11430b5be9361 (commit date 2026-05-10)
- Licence (from LICENSE file, with path): `LICENSE` - Apache License 2.0; the file's first line is a copyright notice for "ChatArena" 2023 (the framework it forks). | other licence notices found: README.md lines 14 and 251-253 restate Apache 2.0. The paper data and the LLM review dataset are downloaded from external file-sharing links (README lines 176-177); no separate data licence was found in the repo (not verified for the data).
- Owner credibility: academic; paper "AgentReview" at EMNLP 2024 (main, oral per README badge), arXiv 2406.12708 - https://aclanthology.org/2024.emnlp-main.70/ and https://arxiv.org/abs/2406.12708 (links from README lines 6-8; I did not open the paper itself).
- Maintenance: last commit 2026-05-10; 86 paths; 1 open issue (GitHub API `open_issues_count`). Research artifact, not an evolving product.
- What it is: a multi-agent simulation of conference peer review built on the ChatArena framework, used to study how reviewer traits, author identity and area-chair style change outcomes. Its purpose is analysing review dynamics, not producing a reliable reviewer.
- Architecture (README lines 108-132; `agentreview/role_descriptions.py`, 519 lines; `agentreview/arguments.py`):
  - Roles: Reviewer (traits: commitment responsible/irresponsible, intention benign/malicious, knowledgeability knowledgeable/unknowledgeable), Author (identity anonymous/known), Area Chair (style authoritarian/conformist/inclusive). Traits are set only by prompt text.
  - Five phases: I reviewer assessment (3 reviewers per paper by default, `--num_reviewers_per_paper 3`, independent); II author rebuttal; III reviewer-AC discussion where reviewers update ratings; IV AC meta-review; V AC decision with a fixed 32% acceptance rate (ICLR 2020-2023 average), using `--ac_scoring_method` ranking (default) or recommendation, 10 papers per AC by default.
  - Default model `gpt-4o` (choices gpt-4, gpt-4o, gpt-35-turbo) via OpenAI or Azure OpenAI.
- Review form and scale (`role_descriptions.py` lines 17-66, 113-160): ICLR-style sections Summary, Strengths, Weaknesses (with questions), and "Overall rating" 1-10, with anchors at 10 strong accept, 8 accept, 6 borderline accept, 5 borderline reject, 3 reject, 1 strong reject, intermediate integers allowed. The code keeps an archived rubric with a comment that it made scores too high, and a second one with a comment that it was too harsh; an extra "score control" sentence tells reviewers most papers score 5 or below before rebuttal. This is direct evidence that raw LLM rating scales needed hand tuning of anchors to land in a realistic range. In the update phase reviewers are told to lower scores if concerns are unaddressed.
- Runtime dependencies: Python 3.10+, OpenAI or Azure OpenAI API, ICLR paper PDFs and reviews from an external download; no GPU needed for API models (HF transformers backend also present).

### What the project reports about bias and variance (README lines 44-56, 94-106; numbers as stated there)
- Dataset: 53,800+ generated documents; 10,460 reviews and rebuttals; 23,535 reviewer-AC discussions; 9,414 meta-reviews and decisions; 523 ICLR 2020-2023 submissions (19 oral, 29 spotlight, 125 poster, 350 reject).
- 37.1% of decision variation attributed to reviewer bias.
- Social influence: 27.2% lower standard deviation of ratings after rebuttals (conformity).
- Free-rider effect: one under-committed reviewer lowers commitment of all reviewers by 18.7%.
- Groupthink: -0.17 rating among biased reviewers and -0.25 spillover onto unbiased ones.
- Authority bias: revealing a famous-author identity on 10% of papers shifts 27.7% of decisions.
- Anchoring: rebuttal had minimal effect on final outcomes.
- Caveat: these are simulated LLM-agent effects, not measurements of human reviewers or of agreement with human scores; I did not verify them against the paper text.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| agentreview/role_descriptions.py | 519 | Reviewer/AC/author prompt builders, ICLR-style review format, 1-10 anchors and score-control text | Judge | adapt (Apache-2.0) |
| agentreview/paper_review_settings.py, agentreview/experiment_config.py | 110, 265 | Reviewer/AC trait settings and the baseline vs varied experiment grid | Judge (calibration experiments) | idea only |
| review_content_analysis/classification_prompt.txt, review_content_analysis/reason_library.txt | 57, 50 | Prompt and taxonomy for classifying accept/reject reasons in a review (novelty, significance, ...) | Judge | adapt (Apache-2.0) |
| README.md | 253 | Findings table, phase design | Judge | reference |

Most valuable: the bias findings themselves, as design constraints. For our Judge: (a) reviewers must not see each other's outputs or any author rebuttal before scoring (conformity and anchoring effects), (b) author identity must be stripped (authority bias), (c) score anchors need calibration because LLM ratings drift high.

### Fit to the five skills
Read: none. Implement: none. Write: none.
Judge: moderate - a review form and documented biases that inform a Judge design; not itself a reliable reviewer.
Contribute: none.

### What must change to use it in a coding-agent skill
- Nothing to adopt directly. Use the findings to justify isolation rules (no discussion phase, no rebuttal, anonymised input) and anchor calibration in our Judge spec.

### Risks and unknowns
- Results are from a simulation with one model family; their transfer to a single clean-context judge is an inference.
- Data hosted externally with no stated licence (not verified).

### Seed claims checked
- Not covered by either seed report (no claim to check). Protocol table lists Apache-2.0 - confirmed from LICENSE.

### Verdict: reference only - Apache-2.0 and well documented, but it is a bias-simulation testbed; its value for us is the evidence that discussion, rebuttals, author identity and uncalibrated anchors distort LLM reviews.

## zhu-minjun/Researcher (CycleResearcher / CycleReviewer / DeepReviewer)

- Full SHA inspected: 8c1b253092f3f41b3efc414fb189004855bb49f8 (commit date 2026-03-05)
- Licence (from LICENSE file, with path): `LICENSE.md` - "CycleResearcher License", a custom licence stated to be based on a model-vendor research licence. It covers models, code, algorithms, documentation and data (section 1.1); requires user registration with name, affiliation and institutional email before use (section 2); permits non-commercial academic use only (section 3.1); section 4.1 prohibits commercial use without written permission, including incorporation into commercial products; section 4.2 forbids redistributing the code separately from the models; section 5 requires disclosure statements in derived work. | other licence notices found: readme.md lines 362-364 say code and weights are under this licence. **RESTRICTED SOURCE (custom, non-commercial): described in my own words; nothing copied beyond short phrases.** Seed/protocol "licence unclear" resolved: it is restrictive.
- Owner credibility: academic group; papers CycleResearcher (ICLR 2025, arXiv 2411.00816, https://arxiv.org/abs/2411.00816, OpenReview https://openreview.net/forum?id=bjcsVLoHYs) and DeepReview (ACL 2025 per readme title line 1; arXiv 2503.08569). Readme says DeepReviewer-v2 moved to another repository and a hosted platform (line 20).
- Maintenance: last commit 2026-03-05; 59 paths; 12 open issues. Development has moved elsewhere (readme line 20).
- What it is: a Python package wrapping fine-tuned open-weight models: CycleResearcher (paper generation), CycleReviewer (review generation, models 8B/70B/123B on Llama 3.1 and Mistral bases) and DeepReviewer (multi-reviewer simulation with self-verification, 7B/14B), plus an AI-text detector and an OpenScholar retrieval add-on.
- Architecture:
  - Model versus prompt: the reviewing ability lives in the fine-tuned weights (`ai_researcher/cycle_reviewer.py` lines 27-30 and `ai_researcher/deep_reviewer.py` lines 129-133 map sizes to hosted model IDs, loaded with vLLM, `max_model_len` 90,000). The prompt part is small: a system prompt listing review sections and a 1-10 rating (cycle_reviewer.py lines 70-81), and for DeepReviewer a mode-specific system prompt (Fast, Standard, Best; deep_reviewer.py lines 160-182) plus a simulated reviewer count (default 4). Best Mode adds a two-step flow: the model writes questions, a retrieval service (OpenScholar, `OpenScholar/`) answers them, and the answers are fed back (deep_reviewer.py lines 12-100, 225-275).
  - Output format (deep_reviewer.py line 171 and parser lines 281-370): per simulated reviewer, sections Summary, Soundness, Presentation, Contribution, Strengths, Weaknesses, Suggestions, Questions, Rating, Confidence; then a meta decision. Parsed with regex on markdown headings into a dict (rating, soundness, presentation, contribution, decision).
  - Evaluation (`evaluate/DeepReview/evalate.py`, 343 lines): MSE and MAE against a "proxy" human score for rating, soundness, presentation, contribution; Spearman correlation; decision accuracy and F1; pairwise ranking accuracy. `evaluate/DeepReview/win_rate_evaluate.py` uses an external LLM judge for win-rates against other reviewers.
- Runtime dependencies: GPU with vLLM, Hugging Face model downloads (registration-gated per licence), optional OpenScholar retrieval services (`OpenScholar/start_models.sh`).

### Reported agreement with human scores
- Readme lines 186-189 (CycleReviewer): 48.77% lower proxy MSE and 26.89% lower proxy MAE than human reviewers, and 74.24% decision accuracy. In `evaluate/DeepReview/evalate.py` (about lines 120-130) the "true" score is a proxy computed as the mean of human reviewers' ratings; whether the scored human reviewer is left out of that mean was not verified. The "outperforms human experts" claim rests on this proxy comparison.
- DeepReview paper (arXiv 2503.08569, Table 2, via helper agent, see 4b): on ICLR 2024 / 2025 test sets, DeepReviewer-14B rating MAE 0.91 / 0.92, decision accuracy 0.64 / 0.69, rating Spearman 0.36 / 0.40; CycleReviewer-70B MAE 1.25 / 1.21, accuracy 0.63 / 0.68, Spearman 0.34 / 0.27. So even the trained reviewers rank papers only weakly like humans do. The helper noted the paper's text and table disagree on the size of the MSE improvement (44.80% vs about 47.2%).

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| ai_researcher/deep_reviewer.py | 372 | Mode prompts, multi-reviewer simulation, retrieval loop, markdown parser | Judge | idea only (restricted) |
| ai_researcher/cycle_reviewer.py | 131 | Single-model review with section list and 1-10 rating | Judge | idea only |
| evaluate/DeepReview/evalate.py | 343 | Metric suite: MAE/MSE per dimension, Spearman, decision accuracy, pairwise accuracy | Judge (calibration) | idea only |
| evaluate/DeepReview/win_rate_evaluate.py | opened, line count not taken | LLM-judge win-rate comparison | Judge | idea only |

### Fit to the five skills
Read: none. Implement: none. Write: weak (CycleResearcher writes papers; out of scope, restricted).
Judge: weak for reuse - the value is in fine-tuned weights we cannot use commercially and do not want to host; the metric suite is a useful idea for our calibration report.
Contribute: none.

### What must change to use it in a coding-agent skill
- Not usable: weights and code under a non-commercial, registration-gated licence; GPU hosting required. Take only the idea of reporting per-dimension MAE, Spearman and decision accuracy against held-out human reviews.

### Risks and unknowns
- Licence is restrictive and also demands disclosure statements in derived work.
- "Outperforms humans" claim is proxy-based; independent benchmark (DeepReview Table 2) shows Spearman about 0.27-0.40.
- DeepReviewer-v2 is elsewhere; not in scope.

### Seed claims checked
- Not in either seed report. Protocol "licence unclear" - resolved as restrictive custom non-commercial licence.

### Verdict: reject for reuse (reference only for metrics) - the reviewer quality is in non-commercial, GPU-hosted fine-tuned weights; the prompt layer is thin.

## inigozubeldia/skepthical-benchmark

- Full SHA inspected: c82f204a4bbe580f80bb8b9f77cbb310385dbde6 (commit date 2026-11-05)
- Licence (from LICENSE file, with path): `LICENSE-CODE` - MIT (2026, the five paper authors). `LICENSE-DATA` - CC BY 4.0 for `corpus/`, `data/`, `prompts/`, `analysis/derived/` (README "Licence" section); third-party note: the arXiv papers are not redistributed and stay under their authors' licences; injection records quote short passages. | Protocol "licence unclear" resolved: permissive (MIT code, CC BY 4.0 data and prompts, attribution required).
- Owner credibility: academic authors; paper "Auditing AI peer reviewers: a benchmark on real scientific papers", NeurIPS 2026 per README line 3 and BibTeX (not independently verified on the venue site).
- Maintenance: last commit 2026-11-05; 2,549 paths (mostly data); 4 stars. A paper artifact.
- What it is: a benchmark that measures how many deliberately injected errors an AI reviewer finds in real preprints, and how many false alarms it raises on the clean copy. It ships the injected-error records, every reviewer's adjudication log, cost ledgers, the reviewer prompts, the adjudication pipeline and analysis scripts.
- How errors are injected (README; `data/<id>/manifest.json`; `data/<id>/v{1,2,3}/injections.json`): two corpora of 15 arXiv papers each (astro-ph 2026-04-22, cs.LG 2026-07-15; `corpus/*.csv`), 357 injected errors in total. Each paper gets three corrupted copies v1-v3 plus the clean v0. A per-paper `rotation_seed` schedules 12 injections: each copy gets one error from each of four modules (citations, numerics, mathematics, general), with severity S1-S3 and a type number rotated across copies. Each injection record holds the file, original text, injected text, a rationale, a ground-truth description, a typed `truth` block (for citations: cite key, verbatim claim sentence, section, mutation kind such as swapping the cited work's method category, and the verdict a detector should reach) and the proposing agent id (for example an LLM "injector" agent per module and severity). Example (data, CC BY 4.0): one injection changes "as observed in" to "as predicted by hydrodynamic simulations of" before an observational citation.
- How detection is scored (`evaluation_pipeline/pipeline/verifier.py` lines 1-45, 176-245): each review is matched to each injection by a three-judge cross-family panel (defaults: a Claude Sonnet, a GPT and a Gemini model), majority vote; low-confidence or ambiguous verdicts are re-judged with the PDF attached. Judges return per-injection detected true/false with verbatim matching evidence from the review. False positives are adjudicated on v0 by module-specific checkers (`pipeline/fp_*.py`).
- Systems compared (README "Reviewer codes"): single LLMs (Claude Opus 4.7, GPT-5.5, Gemini 3.1 Pro) with free-form, structured and concise structured prompts; Claude Code with those prompts; the authors' agentic "Skepthical" reviewer; external baselines (Stanford Agentic Reviewer, OpenReviewer-8B, PaperAudit-Bench).
- Runtime dependencies (for scoring a new reviewer): Python, OpenAI + Anthropic + Gemini API keys (three-family panel); papers fetched from arXiv. Analysis reproduction needs no LLM calls.

### Key results (from `analysis/output/*.txt` at the pinned SHA)
- `analysis/output/table2_detection.txt`: total detection rate %, columns per error type and total (column order citations, numerics, mathematics, general, total, inferred from the script order and section3 output). Astrophysics totals: Skepthical 70.6 +/- 6.5; GPT-5.5 structured 61.3; Claude Code structured 61.0; Claude Opus 4.7 structured 53.3, free-form 36.7; Gemini 3.1 Pro free-form 11.9; OpenReviewer-8B 1.1. ML corpus totals: GPT-5.5 structured 81.1; Skepthical 76.7; Claude Code structured 73.3; Claude Opus 4.7 structured 72.2, free-form 43.9; Claude Code free-form 34.4. Citation errors are hardest (Opus 4.7 free-form 9.3% astro).
- `analysis/output/section3_numbers.txt` block (5): structured vs free-form prompt, total detection, astrophysics / ML corpus: Claude Opus 4.7 +16.6 / +28.3 points; GPT-5.5 +0.8 (p=0.388, not significant) / +17.2; Gemini 3.1 Pro +25.4 / +40.0; Claude Code +32.2 / +38.9 (paired paper bootstrap; all others p<=0.000). So the structured prompt helped every system in at least one corpus and 7 of 8 comparisons significantly. Clean-copy false-positive rate per flag mostly 1-9% for frontier systems; mathematics FP rates can reach 50% on small counts; OpenReviewer-8B 40.6%.
- `analysis/output/appD_panel_agreement.txt`: the three adjudicating judges agree strongly on the narrow binary task "does this review mention this specific injected error" (pairwise kappa 0.90-0.93, n about 2,000 per corpus), but weakly on the open-ended task "is this flagged general issue a real problem" (kappa 0.30-0.56, n about 650-716).
- `analysis/output/appL_inter_reviewer.txt`: different reviewer systems catch different errors (pairwise kappa on per-injection detection about 0.15-0.49 overall in astrophysics), so ensembles of diverse reviewers should add recall.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| prompts/concise_structured.txt | 64 | Referee prompt with a deliberate pass per error type (citations, numerics, mathematics, general) | Judge, Write (evaluator) | adapt (CC BY 4.0, attribute) |
| prompts/claude_code_scaffolding.txt | 53 | Claude Code reviewer scaffold: sandbox tools, compute checks with python, symbolic maths, arXiv-only citation fetch | Judge | adapt (CC BY 4.0) |
| prompts/free_form.txt | 2 | Baseline free-form referee prompt | Judge (baseline) | copy |
| data/<id>/manifest.json, v{1,2,3}/injections.json | per paper | Injection schedule and typed ground-truth records | Judge (calibration set design) | adapt (schema), copy data with attribution |
| evaluation_pipeline/pipeline/verifier.py | read lines 1-45, 176-245 | Three-judge cross-family majority matching, re-judge on low confidence | Judge (calibration harness) | adapt (MIT) |
| evaluation_pipeline/pipeline/fp_orchestrator.py + fp_{citations,numerics,maths,general,extractor,aggregate,schema}.py | 318 (orchestrator), 189-452 each | Extract flags from clean-copy review, route per module to an adjudicator, write fp JSON | Judge | adapt |
| analysis/output/*.txt | small | Reproducible numbers | Evidence | reference |

Short excerpt (CC BY 4.0, `prompts/concise_structured.txt` lines 5-7):
```
As well as your usual referee judgement, check the paper explicitly for
each of these four kinds of error. Give each one a deliberate pass,
rather than noting it only if it happens to catch your eye.
```

### Fit to the five skills
Read: none. Implement: none.
Write: moderate - the four-error-type deliberate-pass prompt is a good embedded self-check before submission.
Judge: strong - the best available design for building our Judge's calibration set (inject typed errors into known-good write-ups, measure recall per error type and false-positive rate on the clean copy), with evidence that structured per-error-type passes beat free-form review.
Contribute: none.

### What must change to use it in a coding-agent skill
- Build our own calibration set the same way from our own merged contributions (clean v0 plus injected v1-v3 copies with typed truth records), with error types matched to our metrics (claims vs evidence, numbers vs result files, citations, broken reproduction steps).
- Replace the three-provider adjudication panel with what we can run (for example two Bedrock model families, or deterministic matching where the injection is a literal string).

### Risks and unknowns
- Small corpora (30 papers), two fields; results are model-version specific.
- Adjudication itself is LLM-based; reliable for narrow matching (kappa about 0.9) but not for open-ended false-positive judgement.
- Venue (NeurIPS 2026) taken from the README; not verified on the conference site.

### Seed claims checked
- ChatGPT seed: "research on detecting deliberately introduced errors; useful design reference for controlled flaw injection" - confirmed. "Exact licensing ... require further verification" - now verified: MIT code, CC BY 4.0 data and prompts. Seed said venue unverified; README claims NeurIPS 2026 (not independently verified).

### Verdict: adapt - permissively licensed; reuse its error-injection calibration design, the per-error-type structured review prompt (with attribution) and its finding that narrow binary matching is reliable while open-ended judgement is not.

## 4. Cross-cutting observations

### 4a. Official conference review standards (fetched by helper agent from the conference sites, 2026-12-01)

Caveat from the helper: pages were read through WebFetch, which summarises with a small model; text quoted below was returned as verbatim but some items are marked paraphrased or not verified.

**NeurIPS 2026** - https://neurips.cc/Conferences/2026/ReviewerGuidelines and https://neurips.cc/Conferences/2026/MainTrackHandbook
- One review form for all papers, but authors pick a Contribution Type (General, Theory, Use-Inspired, Concept & Feasibility, Negative Results) and reviewers read Quality, Clarity, Significance and Originality relative to that type (for example theory papers are not penalised for lacking experiments). This is the closest official analogue to our per-contribution-type thresholds.
- Form fields in order: Summary; Contribution Type (new in 2026); Strengths and Weaknesses; Quality, Clarity, Significance, Originality each 4 excellent / 3 good / 2 fair / 1 poor; Questions; Limitations; Overall 1-6; Confidence 1-5; Ethical concerns; Paper Formatting Concerns (new); code-of-conduct and responsible-reviewing acknowledgements.
- Overall labels: 6 Strong Accept, 5 Accept, 4 Borderline accept (use sparingly), 3 Borderline reject (use sparingly), 2 Reject, 1 Strong Reject. Confidence labels 5 to 1 from "absolutely certain" to "educated guess". Full 2026 anchor sentences not verified (labels match 2025).
- Formatting violations should not lower scores; authors should be rewarded, not penalised, for stating limitations (paraphrased).

**NeurIPS 2025 anchors** (fullest text) - https://neurips.cc/Conferences/2025/ReviewerGuidelines
- Quality: "Is the submission technically sound?"; Clarity: "Is the submission clearly written?"; Significance: "Are the results impactful for the community?"; Originality: "Does the work provide new insights, deepen understanding, or highlight important properties of existing methods?" Each on 4-1 excellent/good/fair/poor.
- Overall: 6 "Technically flawless paper with groundbreaking impact on one or more areas of AI, with exceptionally strong evaluation, reproducibility, and resources, and no unaddressed ethical considerations." 5 "Technically solid paper, with high impact on at least one sub-area of AI or moderate-to-high impact on more than one area of AI, with good-to-excellent evaluation, resources, reproducibility, and no unaddressed ethical considerations." 4 "Technically solid paper where reasons to accept outweigh reasons to reject, e.g., limited evaluation. Please use sparingly." 3 "Technically solid paper where reasons to reject, e.g., limited evaluation, outweigh reasons to accept, e.g., good evaluation. Please use sparingly." 2 "For instance, a paper with technical flaws, weak evaluation, inadequate reproducibility and incompletely addressed ethical considerations." 1 "For instance, a paper with well-known results or unaddressed ethical considerations."
- Confidence: 5 absolutely certain; 4 confident but not absolutely certain; 3 fairly confident; 2 "willing to defend your assessment, but it is quite likely that you did not understand the central parts of the submission or that you are unfamiliar with some pieces of related work. Math/other details were not carefully checked."; 1 "educated guess. The submission is not in your area or the submission was difficult to understand. Math/other details were not carefully checked." (Remainders of anchors 3-5 not verified for 2025; ICML 2026 wording below is complete.)
- Questions field asks for about 3-5 actionable points; Limitations field: "yes" if adequate, else constructive suggestions.
- Change history (helper's comparison with https://neurips.cc/Conferences/2024/ReviewerGuidelines): 2024 used Soundness, Presentation, Contribution (1-4) and Overall 1-10; 2025 moved to Quality/Clarity/Significance/Originality and Overall 1-6; 2026 added Contribution Type and Formatting Concerns.

**NeurIPS paper checklist** - https://neurips.cc/public/guides/PaperChecklist
- 16 items: Claims; Limitations; Theory, Assumptions and Proofs; Experimental Result Reproducibility; Open Access to Data and Code; Experimental Setting/Details; Experiment Statistical Significance; Experiments Compute Resource; Code of Ethics; Broader Impacts; Safeguards; Licenses; Assets; Crowdsourcing and Research with Human Subjects; IRB Approvals; Declaration of LLM usage.
- Answers [Yes] / [No] / [NA] with a 1-2 sentence justification (Yes should point to the section). "In general, answering "no" or "n/a" is not grounds for rejection." Papers without the checklist are desk rejected. Reviewer guidelines invite reviewers to use it as a tool. (Whether justifications are optional or required for No answers: summarised, not verified.)
- Inference: this is a ready-made per-criterion binary checklist; it maps directly onto deterministic or binary LLM checks in our Judge and Write evaluator.

**ICML 2026** - https://icml.cc/Conferences/2026/ReviewerInstructions
- Main track: Summary; Strengths and Weaknesses; Soundness, Presentation, Significance, Originality each 4 excellent / 3 good / 2 fair / 1 poor, with a justification required for fair or poor; Key Questions for Authors (3-5, each saying how the answer would change the evaluation); Limitations; Overall Recommendation 1-6; Confidence 1-5; Ethical concerns (flag, seven expertise checkboxes, explanation); LLM-policy compliance; code of conduct; Final Justification after rebuttal.
- Overall anchors: 6 "Strong Accept: Technically flawless paper with exceptional impact on one or more areas of AI, with strong evaluation, reproducibility, and resources, and no unaddressed ethical considerations." 5 "Accept: Technically solid paper, with high impact on at least one sub-area of AI or moderate-to-high impact on more than one area of AI, with good-to-excellent evaluation, resources, reproducibility, and no unaddressed ethical considerations." 4 "Weak accept: Technically solid paper that advances at least one sub-area of AI, with a contribution that others are likely to build on, but with some weaknesses that limit its impact (e.g., limited evaluation). Please use sparingly." 3 "Weak reject: A paper with clear merits, but also some weaknesses, which overall outweigh the merits. Papers in this category require revisions before they can be meaningfully built upon by others. Please use sparingly." 2 "Reject: For instance, a paper with technical flaws, weak evaluation, inadequate reproducibility, incompletely addressed ethical considerations, or writing so poor that it is not possible to understand its key claims." 1 "Strong Reject: For instance, a paper with well-known results, unaddressed ethical considerations, or a poorly written paper where it is impossible to tell what the nature of its contribution is."
- Confidence anchors: 5 "You are absolutely certain about your assessment. You are very familiar with the related work and checked the math/other details carefully." 4 "You are confident in your assessment, but not absolutely certain. It is unlikely, but not impossible, that you did not understand some parts of the submission or that you are unfamiliar with some pieces of related work." 3 "You are fairly confident in your assessment. It is possible that you did not understand some parts of the submission or that you are unfamiliar with some pieces of related work. Math/other details were not carefully checked." 2 and 1 as NeurIPS 2025 above.
- Position-paper track: yes/no gates (states a position; position in title; mandatory Alternative Views section), then Support, Significance, Discussion Potential, Argument Clarity, Related Work on 4-1, Rating 1-6 (Borderline labels), Confidence 1-5.
- Inference: the position track shows the official pattern "hard binary gates first, then graded dimensions", which is what a merge-blocking judge should do.

**Policies on reviewers using LLMs**
- NeurIPS 2025 (https://neurips.cc/Conferences/2025/LLM): LLMs allowed for understanding concepts and polishing review wording; submissions and code must not be given to any LLM; reviewer remains responsible.
- NeurIPS 2026 (https://neurips.cc/Conferences/2026/ai-reviewing-experiment): no LLM use except a randomised opt-in experiment (no LLM / open-ended assistant / structured paper-specific assistant) run through a zero-retention tool inside the review platform.
- ICML 2026 (https://icml.cc/Conferences/2026/LLM-Policy): Policy A bans LLMs; Policy B allows privacy-compliant LLMs to understand papers and polish reviews but forbids delegating judgement (assessing quality, writing the review, suggesting questions). Enforcement (https://blog.icml.cc/2026/03/18/on-violations-of-llm-review-policies/): hidden instructions in PDFs caught 795 reviews (about 1%) by 506 Policy A reviewers; 497 papers (about 2%) desk-rejected via reciprocal-reviewer rules; 51 reviewers removed.
- Inference: top venues do not let an LLM make the accept/reject judgement on a paper; this supports using our Judge as a gate on narrow, checkable criteria plus advisory narrative, not as a sole quality verdict. The ICML enforcement also shows hidden-instruction injection in submitted documents works in practice, so our Judge must treat the submission as untrusted.

### 4b. Published evidence on LLM reviewer reliability (helper agent read the arXiv pages; spot-check numbers against PDFs before quoting)

| Study | Setup | Key numbers |
|---|---|---|
| Can LLMs provide useful feedback on research papers? arXiv 2310.01783 (2023) https://arxiv.org/abs/2310.01783 | GPT-4 comments on 3,096 Nature-family and 1,709 ICLR papers; 308-researcher user study | Overlap of points raised GPT-4 vs human 30.85% (Nature) and 39.23% (ICLR), against human vs human 28.58% and 35.25%; 57.4% of users found feedback helpful |
| The AI Scientist, reviewer section, arXiv 2408.06292 (2024) https://arxiv.org/html/2408.06292 | 500 ICLR 2022 papers, accept/reject vs actual decisions | Best GPT-4o setup (1-shot, 5 reflections, 5-review ensemble, calibrated threshold) balanced accuracy 0.65 vs human baseline 0.66; F1 0.57 vs 0.49; FPR 0.31 vs 0.17. Score correlation: two humans 0.14, LLM vs mean human 0.18. Ensembling "did not substantially improve performance, but reduced variance"; reflection and one example each about +2% accuracy |
| ReviewerToo, arXiv 2510.08867 (2025) https://arxiv.org/html/2510.08867v1 | 1,963 ICLR 2025 papers, persona reviewers and a metareviewer | Single personas about 70% binary accuracy; metareviewer over all personas about 82% vs 83.9% average human (metric label not verified); human-LLM kappa about 0.1-0.2; extreme personas biased; rebuttals raised false positives (sycophancy hypothesis) |
| DeepReview, arXiv 2503.08569 (2025) https://arxiv.org/html/2503.08569v1 | ICLR 2024/2025 test sets (652/634 papers) | Rating Spearman with humans: DeepReviewer-14B 0.36/0.40, CycleReviewer-70B 0.34/0.27, AI-Scientist-style prompts on frontier reasoning models 0.26-0.33; decision accuracy 0.42-0.69 |
| Rating Roulette, arXiv 2510.27106 (2025) https://arxiv.org/html/2510.27106 | 3 open judges, 3 runs at temperature 0.6, Krippendorff alpha across runs | Self-consistency alpha 0.27-0.79; one judge gave the same pairwise verdict in all 3 runs only 61.3% of the time; majority vote of 3 runs beat single-run accuracy for all judges; greedy decoding lowered accuracy; more than 3 runs gave no significant gain; few-shot and chain of thought did not improve self-consistency |
| CheckEval, arXiv 2403.18771 (EMNLP 2025 per arXiv comments) https://arxiv.org/html/2403.18771v3 | Yes/no checklist vs Likert (G-Eval), 12 evaluator models | Agreement between evaluator models alpha 0.09 -> 0.48 (SummEval), 0.06 -> 0.45 (Topical-Chat); Spearman with humans rose for most models (GPT-4o 0.32 -> 0.50) |
| TICK, arXiv 2410.03608 (2024) https://arxiv.org/abs/2410.03608 | LLM-generated yes/no checklists per instruction | Exact agreement with human preferences 46.4% -> 52.2% |
| G-Eval, arXiv 2303.16634 (2023) https://arxiv.org/html/2303.16634 | 20 samples, probability-weighted scores | Small gains (SummEval Spearman 0.514 full vs 0.500-0.502 ablations); judge preferred LLM-written summaries over human ones |
| MT-Bench / Chatbot Arena, arXiv 2306.05685 (2023) https://arxiv.org/html/2306.05685 | Pairwise LLM-as-judge vs human votes | GPT-4 vs human 85% on non-ties (human-human 81-82%); position consistency only 65% for GPT-4, 23.8% for another model; few-shot raised consistency to 77.5%; self-preference about +10% win rate; reference answers cut math grading failures from 70% to 15% |
| Skepthical benchmark (this review, section 3) | Injected errors in 30 real preprints | Narrow binary "is error X mentioned" judging: cross-family judge kappa 0.90-0.93; open-ended "is this a real issue": kappa 0.30-0.56. Structured per-error-type prompt raised total recall by +16.6 to +40.0 points in 7 of 8 model x corpus comparisons (GPT-5.5 astrophysics +0.8, not significant) |

Not verified: exact metric label for ReviewerToo's 82%; CheckEval variance figures; MT-Bench venue; three further variance papers seen only in search snippets (arXiv 2603.04417, 2609.33044, 2412.12509).

### 4c. What the evidence says a merge-blocking LLM judge needs

1. **Gate on narrow, binary, evidence-checkable criteria; keep holistic scores advisory.** Holistic quality scores track humans only weakly (Spearman 0.26-0.40 in DeepReview; correlation 0.18 in AI Scientist, where two humans correlate at only 0.14; kappa 0.1-0.2 in ReviewerToo). Binary decomposed checks raise inter-judge agreement sharply (CheckEval alpha about 0.06-0.09 -> 0.45-0.48) and judges agree at kappa about 0.9 on narrow matching but 0.3-0.56 on open-ended judgement (Skepthical appD). Official forms already separate binary gates from graded scores (NeurIPS checklist Yes/No/NA; ICML position-track yes/no gates). ARS's design (ordinal block/warn/pass per dimension, declarative failure conditions, no averaging) is the same idea.
2. **Run several times and aggregate; never trust one sample or temperature 0.** Same-judge runs disagree (alpha 0.27-0.79); majority of 3 beat single runs and gains flatten after 3; greedy decoding was not better (differences within about one SD), so temperature 0 does not replace aggregation (Rating Roulette). Ensembling reduced variance (AI Scientist). ARS calibration uses 5 runs per paper with majority vote. promptfoo's `--repeat` with `--no-cache` can measure this.
3. **Structure the review by error type.** A per-type deliberate pass raised recall by +16.6 to +40.0 points in 7 of 8 model x corpus comparisons, including Claude Code +32 to +39 (Skepthical section3 block 5); the one exception (GPT-5.5 on astrophysics, +0.8) was already strong free-form. Still measure per model.
4. **Calibrate against a labelled set with known flaws and clean controls.** Report recall per error type and false-positive rate on clean copies (Skepthical), decision-level FNR/FPR/balanced accuracy (ARS calibration mode), and chance-corrected agreement (alpha or kappa) rather than raw accuracy (Rating Roulette). Re-calibrate per model version and per contribution type; do not import other studies' numbers as correction factors (ARS). Anchors need tuning: AgentReview had to rewrite its 1-10 anchors because LLM scores came out too high.
5. **Isolate the judge.** No access to the author's conversation, rebuttals or other reviewers' outputs before committing (AgentReview conformity -27.2% rating spread and anchoring; ReviewerToo rebuttal-induced false positives). Commit the rubric interpretation before seeing the paper (ARS sprint contract). Record what isolation was achieved (ARS provenance artifact).
6. **Control biases.** Use a different model family than the author model where possible (self-preference in MT-Bench and G-Eval); strip author identity (AgentReview authority bias 27.7% of decisions); avoid extreme critical or permissive personas (ReviewerToo).
7. **Treat the submission as hostile input and make the gate deterministic.** Hidden-instruction attacks work (ICML 2026 enforcement); sanitisation is best effort (claude-code-action security.md). The LLM returns schema-validated JSON; a separate deterministic step applies thresholds and fails closed on missing output (claude-code-action usage.md; promptfoo's rule that a grader error is never a pass).
8. **Route borderline cases to humans.** Judges are least consistent on close calls (MT-Bench position consistency 67.5% on close pairs) and venues do not let LLMs make accept decisions (ICML Policy B, NeurIPS 2026). A three-way outcome (pass / fail / needs human) fits.

### 4d. Patterns, best single component per skill, gaps

- Shared pattern: every serious system separates (a) generation of a narrative review from (b) a constrained, parseable verdict, and wraps (b) in deterministic logic (ARS synthesizer, promptfoo verdict derivation, claude-code-action structured_output plus a following step).
- Best component per skill (within my six repos):
  - Read: none.
  - Implement: none.
  - Write (embedded evaluator): skepthical `prompts/concise_structured.txt` (CC BY 4.0) for the per-error-type self-check; ARS claim-verification gate as a design idea only.
  - Judge: design - ARS sprint contract plus `full.json` aggregation (idea only, NC); runtime - `anthropics/claude-code-action` with `--json-schema` and `use_bedrock` (MIT); calibration - skepthical injection design and verifier (MIT / CC BY 4.0) run through promptfoo with a Bedrock grader (MIT).
  - Contribute: claude-code-action security model and `agent-approval-check` required-status pattern (idea).
- Gaps: no permissively licensed, ready-made rubric for non-paper contribution types (tutorials, notes, technical reports); no published calibration of any LLM judge on such content; no ready CI workflow that runs a multi-sample judge and aggregates; no study found on run-to-run variance of full paper reviews specifically (the variance evidence is from short-text NLG tasks).

## 5. Excluded or dead-end items

- zhu-minjun/Researcher: excluded from reuse - custom non-commercial, registration-gated licence covering code, weights and data; useful part is the fine-tuned weights (GPU).
- Imbad0202/academic-research-skills: excluded from copying (CC BY-NC 4.0); kept as design reference.
- promptfoo red-team features and remote grading: out of scope; remote grading sends data to the vendor and is only used in red-team configs.
- AgentReview external datasets (file-sharing links): not fetched; licence not stated.
- Not read in full: claude-code-action's other four `.claude/agents/*.md` reviewer subagents (headers only), ARS `deep-research` and `academic-paper` skills (outside my scope), AgentReview paper PDF, DeepReviewer-v2 repository (not in pinned scope).
- Seeds: no seed path for my repositories was found missing; all seed-named paths exist at the pinned SHAs.
