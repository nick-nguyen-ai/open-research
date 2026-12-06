# 04 - Paper-to-code and paper-reproduction projects

Status: complete (2026-12-01). Gaps are listed in section 4 and section 5.

## 1. Scope and what was covered

Researcher scope: kernel-14/ReproAgent, going-doer/Paper2Code, openai/frontier-evals (`project/paperbench` subtree only). Focus on the Implement skill (apply a paper idea to an existing codebase and get a real result) and the Judge skill (PaperBench rubric and judge design). All reads via `gh api` at the pinned SHAs. Nothing cloned or executed.

Full SHAs resolved (2026-12-01):
- kernel-14/ReproAgent: b898ba21897b08f4c97fd95320c5cbd30b0b3372 (commit date 2026-08-28T09:47:36Z)
- going-doer/Paper2Code: ba9169978043d5799c8d4f4a0963e6b66a24c2e1 (2026-03-25T00:59:51Z)
- openai/frontier-evals: b78dab1da774a6456b1ed9c48c9ff194ee3ff36d (2026-10-12T17:47:26Z)

## 2. Search and access log

| Source | Query or path | Date | Results | What I took |
|---|---|---|---|---|
| GitHub API | commits/PREFIX for 3 repos | 2026-12-01 | 3 SHAs | full SHAs above |
| GitHub API | ReproAgent tree recursive | 2026-12-01 | 93 entries | file list, sizes; seed paths exist |
| GitHub API | Paper2Code tree recursive | 2026-12-01 | 37 entries | file list; data/prompts/ref_based.txt, ref_free.txt found |
| GitHub API | ReproAgent README.md, LICENSE, run_paperbench.py, requirements.txt, .env.example | 2026-12-01 | 5 files | overview, MIT licence, arXiv 2608.24291 citation, results tables |
| local | seeds/chatgpt-report.md and seeds/perplexity-report.md grep | 2026-12-01 | chatgpt: claims on all 3 repos; perplexity: no mentions | seed claims to check |
| GitHub API | ReproAgent: paperbench_cli.py, schemas.py, prompts.py, nodes/repair.py, workflow.py (repair loop), utils/quality_status.py, utils/evidence_contracts.py, utils/validation_helpers.py, utils/intent_contract.py, paperbench_loader.py, sandbox.py, config.py, ablation READMEs | 2026-12-01 | 23 files fetched to scratch; read by targeted grep/sed. Fetched but only skimmed: nodes/plan.py, nodes/prepare.py, nodes/generate.py, utils/plan_builder.py, utils/repair_helpers.py, utils/evidence_grounding.py, utils/handoff_contract.py, utils/contract_sanitizer.py. Later also fetched utils/prompt_context_builder.py and read lines 1213-1428 | contract schema, prompts, validation, repair bounds |
| GitHub API | repos/OWNER/REPO metadata + commit counts for 3 repos | 2026-12-01 | 3 | stars, issues, commit counts |
| WebFetch | https://arxiv.org/abs/2608.24291 | 2026-12-01 | 1 page | title, date 25 Aug 2026, comments "Accepted to Findings of EMNLP 2026" |
| WebSearch | "ReproAgent contract-guided paper-to-code reproduction EMNLP" | 2026-12-01 | 10 | ACL Anthology author page lists it under Findings of EMNLP 2026 |
| GitHub API | Paper2Code: README.md, LICENSE, codes/1_planning.py, 1.1_extract_config.py, 2_analyzing.py, 3_coding.py, 3.1_coding_sh.py, 4_debugging.py, eval.py, utils.py, data/prompts/ref_based.txt, ref_free.txt, data/paper2code/README.md, scripts/run.sh, requirements.txt; later codes/1.2_rag_config.py (lines 50-135) | 2026-12-01 | 16 files (utils.py fetched, not read) | stage prompts, judge prompts, dataset copyright note |
| WebFetch | https://arxiv.org/abs/2504.17192 | 2026-12-01 | 1 page | v5 27 Feb 2026, comments "ICLR 2026"; abstract has no numbers |
| WebFetch | https://arxiv.org/html/2504.17192v5 (first 100k chars) | 2026-12-01 | 1 page | Tables 1, 3, 5; human eval 22/25; executability 0.81% |
| GitHub API | frontier-evals tree recursive (3966 entries, not truncated), filtered to project/paperbench | 2026-12-01 | 770 entries | file list; LFS pointers identified |
| GitHub API | frontier-evals: LICENSE.md, root README.md, .lfsconfig, project/paperbench README.md, pyproject.toml, judge/{simple,constants,base,graded_task_node,utils}.py, judge/judge_eval/{README.md,evaluate.py}, rubric/tasks.py, instructions/{instructions,code_only_instructions}.txt, reproduce.py, grade.py, monitor/monitor.py, experiments/splits/{human,dev}.txt, data/papers/semantic-self-consistency/{rubric.json,addendum.md,judge.addendum.md} | 2026-12-01 | ~22 files (judge/utils.py, code_only_instructions.txt, addendum.md and judge.addendum.md fetched; the last two are LFS pointers; judge/utils.py not read) | judge design, rubric schema, reproduce.sh convention |
| GitHub API | data/judge_eval/{5 papers}/0/grading/expected_result.json (pinn via git blob API, 3 MB) | 2026-12-01 | 5 files | leaf label counts (2,693 total) |
| WebFetch | https://arxiv.org/abs/2504.01848 | 2026-12-01 | 1 page | v3 7 Apr 2025; 20 papers; 8,316 tasks; abstract best 21.0% (README leaderboard top is 26.0%) |
| WebFetch | https://arxiv.org/html/2504.01848 (first 100k chars) | 2026-12-01 | 1 page | JudgeEval Table 3; rubric creation; human baseline Table 9 |

## 3. Extraction forms

## kernel-14/ReproAgent

- Full SHA inspected: b898ba21897b08f4c97fd95320c5cbd30b0b3372 (head of `main`, committed 2026-08-28)
- Licence (from LICENSE file, with path): MIT, `LICENSE` ("Copyright (c) 2026 The ReproAgent Authors") | other licence notices found: none in the files read; README section 7 restates MIT. No separate data licence on `main`. Experiment data lives on a separate `experiment` branch, not inspected.
- Owner credibility: individual GitHub account (owner type User); six-author academic team per the README citation block. Paper: "ReproAgent: Contract-Guided Paper-to-Code Reproduction", arXiv 2608.24291, v1 submitted 25 Aug 2026; the arXiv comments field reads "Accepted to Findings of EMNLP 2026" (https://arxiv.org/abs/2608.24291). A web-search result snippet (not opened) reported that the ACL Anthology lists it under Findings of EMNLP 2026; the arXiv comments field is the primary evidence. The README itself cites only the arXiv preprint. The local sandbox temp-dir prefix in `reproagent/sandbox.py` line 15 is `emnlp_repro_sandbox_`, consistent with the venue.
- Maintenance: 7 commits on `main` up to the pinned SHA; repo created 2026-05-24; last push 2026-11-30 (probably to the `experiment` branch, since `main` head is 2026-08-28); 5 stars; 3 open issues. A research-code drop, not a maintained tool.
- What it is: a LangGraph Python pipeline (`workflow.py` imports `StateGraph` at line 15 and builds the graph at line 3754) that turns a PaperBench case (paper.md, addendum.md, assets, blacklist.txt) into a new standalone code repository. Its central idea is a persistent "implementation contract" with two channels, paper-derived implementation requirements and evidence from related reference repositories, carried through Prepare, Plan, Generate and Repair. Reported on PaperBench Code-Dev (20 ICML 2024 papers): 73.7 mean with Claude-Sonnet-4.5; 39.7 vs 19.3-30.5 for other scaffolds on the same Gemini-3-Flash backbone; ablations drop to 21.6 (no reference evidence) and 25.6 (no implementation requirements) (README.md section 4).
- Architecture: `reproagent/pipeline/workflow.py` orchestrates `prepare_node`, `plan_node`, `normalization_gate_node`, `generate_node`, `repair_node`; stage bodies in `reproagent/pipeline/nodes/{prepare,plan,generate,repair}.py`. The CLI `reproagent/pipeline/paperbench_cli.py` exposes `--stage start|prepare|plan|codegen-only|generate|repair`, resume/fork by run id, and stops the pipeline when status is `failed`, `completed_unverified`, `completed_with_degraded_contract` or `completed_with_runtime_risk`. Every stage prompt is a short system prompt (stage identity, boundary, "return strict JSON") plus a user prompt of instruction + JSON schema example + rules list + serialized context (`prompts.py` lines 6-33). Plan sub-stages (from `_PLAN_RESUME_STAGES` in paperbench_cli.py): topic_profile_synthesis, work_package_planning, package_evidence_grounding, reference_selection, pipeline_plan, global_contract_synthesis, architecture_planning, package_file_planning, canonical_ir_synthesis. Generate writes files in dependency order from per-file "generation bundles". Repair is a bounded loop: repair plan, plan review, regenerate, validate, with a round budget and stagnation detection.
- Runtime dependencies: `requirements.txt` = langchain, langchain-core, langchain-openai, langgraph, openai, pydantic>=2, requests. Any OpenAI-compatible endpoint via env vars (`.env.example` defaults to `gemini-3-flash-preview`). Optional code-generation modes shell out to Claude Code CLI or Codex CLI (`config.py` lines 192-200: `llm_agent | claude_only | collaborative | codex_cli_collaborative`). Optional GitHub token to search and clone reference repos. Validation runs generated code on the host with `subprocess.run(shell=True)`; the function named `run_in_docker` explicitly does not use Docker (`utils/validation_helpers.py` lines 41-80). No GPU needed by the pipeline itself.

### Seed path check
- `reproagent/pipeline/paperbench_cli.py`: exists (246 lines). Seed says it holds "stage orchestration, resume logic, validation and bounded repair". Partly contradicted: it is a thin CLI that sequences stages and handles resume; validation and the bounded repair loop are in `workflow.py` (~lines 3540-3680), `nodes/repair.py` and `utils/validation_helpers.py`.
- `run_paperbench.py`: exists, a 7-line wrapper calling `paperbench_cli.main`.
- `reproagent/pipeline/nodes/`: exists: `prepare.py` (3111 lines), `plan.py` (9697 lines, 416 KB), `generate.py` (1289 lines), `repair.py` (101 lines).
- `reproagent/pipeline/utils/`: exists, 44 Python modules including `evidence_contracts.py`, `intent_contract.py`, `handoff_contract.py`, `contract_sanitizer.py`, `validation_helpers.py` (4943 lines), `repair_helpers.py`, `canonical_ir.py`, `quality_status.py`.

### The contract: schema, derivation, use
The "contract" is not one file. It is a stack of Pydantic models in `reproagent/pipeline/schemas.py`, built stage by stage:
1. `UpstreamIntentContract` (lines 49-67): required_datasets, required_metrics, required_baselines, required_ablations, expected_artifacts, explicit_constraints, forbidden_shortcuts, allowed_approximations. Built by `utils/intent_contract.py`, which removes PaperBench rubric, judge-addendum and blacklist keys from anything sent to prompts (lines 10-45), a deliberate anti-leakage guard.
2. A regex and lexicon "paper evidence contract" (`utils/evidence_contracts.py`, `infer_evidence_contract` lines 1647-1704): strips reference and background sections, then extracts named experiments, environments, datasets, methods, metrics, result artifacts (tables, figures), parameter sweeps with values, trend obligations (e.g. endpoint lowest, insensitive, baseline outperformance), protocol obligations, fixed hyperparameters and implementation obligations. The lexicons are hard-coded and visibly tuned to PaperBench papers (environment terms include "selfish mining", "network defense", "cage" and MuJoCo task names; lines 54-90).
   How it reaches the prompts: `utils/prompt_context_builder.py` `_paper_evidence_contract_payload` (lines 1368-1428) takes the evidence contract cached by the prepare quality gate or, failing that, runs `infer_evidence_contract` on the paper source text; turns its eleven categories into `required_claim_inventory` (category -> list of names); flattens that into `closure_items` (category, name), capped at 240; adds a `formula_algorithm_contract` built from paper chunks and the addendum (equations, symbols, numeric defaults, algorithm verbs; `_paper_formula_algorithm_contract`, lines 1213 onward, whose docstring says it must not depend on rubric content); and attaches four `closure_rules`, e.g. every inventory item must stay visible by exact name or alias from unit through work package, plan node, global contract and file plan to an active code route. This payload is the `paper_evidence_contract` that the unit-extraction and global-contract prompts are told to preserve. `infer_evidence_contract` is also called in `nodes/prepare.py` (lines 993, 1643, 1840, 2122), `utils/plan_builder.py` (1743-1745) and `utils/validation_helpers.py` (3135).
3. `ExtractedUnit` (lines 103-121), from the unit-extraction prompt: unit_id, type (task/method/protocol/claim/artifact), statement, hypothesis, decision_value, paper_evidence (excerpts), source_paragraph_ids, verification_targets, implementation_surfaces, code_obligations, runtime_interfaces, expected_artifacts.
4. `BoundaryRequirement` (lines 131-139): requirement_id, title, category, scope, description, source_unit_ids, acceptance_criteria.
5. `GlobalContractOutput` (lines 319-329), described in its prompt as "the single contract snapshot used by architecture, generation, and validation" (prompts.py line 473): canonical_stage_sequence; work_package_contracts (goal, depends_on, requirement_ids, reference_ids, interface_contract, method_obligations, produces, inventories, scope_boundary, grounding_status, evidence_summary); inventories plus inventory_owners (every inventory item needs an owner work package); result_targets (kind, name, owner, required_inputs, artifact_paths); validation_gates (e.g. static_contract_gate, smoke_gate, coverage_gate).
6. File-level contracts, `RepoFilePlan` (lines 599-628): target_file, owned_units, reference_ids, depends_on, interface_contract, method_obligations, defines_symbols, calls_symbols, writes_artifacts, reads_artifacts, allowed_scope, scope_boundary, validation_hooks, review_points. Plus `FileProvenanceRecord` (lines 70-83) linking each generated file back to requirement, claim and reference ids.
7. A "shadow" canonical IR (`CanonicalIROutput`, line 888 onward): requirements, work packages, file and surface nodes, edges, `SemanticAssertion` (status passed/failed/unknown/not_checkable), `EvidenceContract` (where a validator should look for evidence of an assertion, lines 866-873), `ValidatorExpectation` (pass_condition).
8. `RequirementAnchor` (lines 1020-1029), "Frozen implementation requirement reused across repair rounds": summary, goal, semantic_invariants, runtime_invariants, required_artifacts, forbidden_shortcuts, acceptance_signals. Built in `workflow.py` `_build_requirement_anchor` (line 1564) from boundary requirements, acceptance criteria, semantic assertions, unit obligations, entrypoints and validation gates.

Reference-evidence channel (the larger ablation effect, -18.1 points): prepare clones non-blacklisted GitHub repositories found in the paper or addendum (paperbench_loader.py lines 920-981; the PaperBench `blacklist.txt` is respected); `PreparedReferenceRepositorySurvey` and `ReferenceSymbolEvidence` (schemas.py lines 203-243) record files, symbols, line ranges and snippets matched to unit and requirement ids with a score and relevance reason; `EvidenceBundleOutput` (lines 376-383) groups evidence links per work package with a `grounding_status`; `RepoFilePlan.reference_ids` and `FileProvenanceRecord.source_reference_ids` carry the links into generation. The file-generation prompt tells the model to adapt at least one relevant `snippet_candidates` pattern or leave a `reference_grounding: <ref_id> <source_path>` note in the file (prompts.py ~line 1054), and a post-generate check looks for those markers (`_post_generate_reference_grounding_checks`, validation_helpers.py line 1849; body not read). For our Implement skill the analogue is the user's own codebase, which is a stronger evidence source than third-party repositories.

Validation (`utils/validation_helpers.py`; `ValidationReport` schema lines 772-791) keeps separate static_status, static_contract_status, smoke_status, dynamic_status and quality_level (default "scaffold_only"), plus check lists (artifact, implementation, semantic, trace, integration). Checks include: lexical gap checks of contract terms against generated source (`evidence_contract_gaps`, `implementation_obligation_gaps`, evidence_contracts.py lines 1747-1775; simple alias presence, and all sweep values must appear); route-closure and active-route wiring checks (is a paper registry reachable from the entrypoint); formula anchor checks; reference-grounding marker checks; and a smoke run whose outputs are inspected (`_validate_repo_smoke_payload`, lines 1004-1090). The smoke check requires readiness.json and evaluation_result.json to exist, contain no None metric, contain at least one real numeric metric, and carry no "validation-only" marker such as placeholder, dummy, mock, schema_only or dry_run_contract (lines 117-129). A 1x1 transparent PNG is treated as a fake figure (lines 112-116). How it works in practice: `run_repo_execution_validation` (line 3489, called from `workflow.py` line 2338) copies the repo to a working directory, runs the entry command, then `materialize_declared_artifact_contract` (lines 657 onward) writes `readiness.json` and `evaluation_result.json` placeholders stamped `dry_run_contract` / `reproagent_validation_materializer` only if the run did not create them (payload builder lines 624-655; its docstring says this happens only in the copied workspace, never in the submitted source). `_validate_repo_smoke_payload` then fails any such placeholder. So the gate passes only if the generated code itself writes those two files with real numeric values. The `benchmark_summaries` / `loaded_query_count` fields it inspects look inherited from another pipeline; when they are absent the check falls back to requiring any meaningful numeric metric. `evaluate_validation_bundle` (line 4547) assembles the artifact, implementation, semantic (semantic assertions, surface, unit-symbol, formula-anchor, route-closure, active-route wiring, declared-experiment route, reference grounding), trace and integration checks and fails on any blocking failure; I confirmed this wiring but did not read the bodies of the individual route, formula and grounding checks, so their exact logic is inferred from names and not verified. Handoff in the repair loop also requires a passing repo-level review (`_repair_ready_for_handoff`, workflow.py lines 3480-3484, via `_build_repair_review_payload`, not read).

Bounded repair (`workflow.py` ~3567-3626; prompts.py 1112-1180): while not handoff-ready, keep the RequirementAnchor, draft a repair plan (problem_list, semantic_guardrails, runtime_guardrails, recommended_surfaces, forbidden_shortcuts, acceptance_criteria, round_budget), have a second prompt review and tighten it (approved, semantic_risks, runtime_risks, minimal accepted_surfaces), regenerate touched files, re-validate, and write per-round artifacts (validation_before, repair_plan, repair_attempt, validation_after, execution_after). Budget = min(plan round_budget, `PAPERBENCH_REPRO_REPAIR_ROUND_BUDGET_MAX`, default 5) (config.py line 134; workflow.py 2949-2953). The loop stops early when the failure signature is unchanged across consecutive rounds (logged as "ineffective-iteration-escalation"). Startup blockers (SyntaxError, ImportError) are fixed before semantic work. `RepairTicket` (lines 717-726) carries allowed_changes, required_fix_targets, forbidden_changes.

Terminal status taxonomy (`utils/quality_status.py`): validated, repaired, runtime_risk, degraded_contract, unverified, failed_with_evidence. Handoff-ready only if validation passed, quality level is not scaffold_only/unverified, and the latest smoke and latest validation are both "passed" with no failures. Each status maps to a next recommended action. This is the clearest "code written vs result produced" separation in my three repos, but "passed" means the generated repo ran a bounded smoke route and wrote non-placeholder numeric metrics, not that the paper's numbers were matched.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| reproagent/pipeline/schemas.py | 49-67, 103-139, 319-329, 599-628, 717-791, 857-901, 942-960, 1020-1029 | Pydantic schemas: intent contract, units, requirements, global contract, file plans, provenance, validation report, repair ticket and plan, requirement anchor | Implement, Judge | adapt (port to a JSON Schema contract file) |
| reproagent/pipeline/prompts.py | 6-70, 103-205, 448-489, 1028-1080, 1112-1180 | Stage prompt builder; unit extraction, boundary requirements, global contract, file generation, repair plan and repair-plan review prompts | Implement | adapt (strip PaperBench-specific rules) |
| reproagent/pipeline/utils/quality_status.py | 1-114 | Run status vs quality status, handoff readiness, next action | Implement, Judge, Contribute | copy or adapt |
| reproagent/pipeline/utils/validation_helpers.py | 112-129, 942-1090 | Detects placeholder/dry-run artifacts and empty metrics in result files | Implement, Judge | adapt |
| reproagent/pipeline/workflow.py | 1564-1610, 2949-2953, 3567-3680 | Requirement anchor; bounded repair loop with stagnation stop and per-round artifacts | Implement | idea or adapt |
| reproagent/pipeline/utils/evidence_contracts.py | 1647-1800 | Regex inventory extraction and lexical gap check | Implement | idea only (benchmark-tuned lexicons) |
| reproagent/pipeline/utils/intent_contract.py | 10-45, 95-113 | Removes rubric and judge-only keys before prompting | Judge (keeps judge material away from the implementer) | idea |
| reproagent/pipeline/paperbench_cli.py | 1-246 | CLI, stage selection, resume | Implement | idea only |

Excerpt (MIT), `reproagent/pipeline/prompts.py` lines 1134-1136, repair-plan rules:
```
"Use the frozen implementation-requirement contract as the stable task baseline for repair.",
"If `runtime_first_blockers` is non-empty, prioritize the exact SyntaxError/ImportError/ModuleNotFoundError/entrypoint traceback first; semantic and artifact expansion waits until the repo starts.",
"When there is no startup blocker, prioritize repo-level semantic alignment first, runnable closure second, and optional cleanup last.",
```
Excerpt (MIT), `reproagent/pipeline/prompts.py` line 1053, file-generation rule: "A detached registry that is never called is not a reproduction."

### Fit to the five skills
Read: weak - paper chunking and unit extraction exist but are tied to the PaperBench input format.
Implement: strong as a design - the best schema I found for carrying paper obligations, evidence quotes, acceptance criteria and provenance through plan, code and repair, plus a sound bounded-repair loop; but it builds a new repo rather than changing an existing one.
Write: weak - only a short `build_result_report_prompt` (prompts.py 993-1026) with "say so plainly instead of inventing" rules.
Judge: moderate - not a judge, but its quality-status taxonomy and placeholder-artifact detection are good pre-judge gates.
Contribute: none.

### What must change to use it in a coding-agent skill
Replace the LangGraph runtime (hundreds of KB of Python) with a short skill: one JSON contract file (units with quoted paper evidence and acceptance criteria; a local mapping to existing files and functions instead of new file plans; result targets; forbidden shortcuts; allowed approximations) plus prompts for extract, plan, repair-plan and repair-plan-review. Drop reference-repo cloning or restrict it to user-approved sources. Replace regex lexicons with LLM extraction checked against quoted paper text. Add sandboxed execution (current code runs generated code on the host with `shell=True`). Remove PaperBench-specific prompt rules (prompts.py line 144 names specific methods from benchmark papers, e.g. Azure-SFT, DDPM-PA, TGAN, EWC).

### Risks and unknowns
- Benchmark tuning: lexicons and prompt rules name entities from PaperBench papers, so part of the reported gain may come from fitting the 20 Code-Dev papers. Not verified either way.
- Evaluated only on PaperBench Code-Dev, which grades code, not execution or matching results (see PaperBench form). 73.7 is not evidence of numerical reproduction.
- Lexical coverage checks can be satisfied by mentioning names in comments.
- Runs generated code on the host without isolation.
- Very large single files (plan.py 9697 lines); I read targeted regions only. `nodes/plan.py` and `nodes/prepare.py` were listed but not read in full.
- `experiment` branch (per-paper scores, generated repos) not inspected.

### Seed claims checked
- MIT licence: confirmed from LICENSE.
- EMNLP 2026 attribution: confirmed, more precisely Findings of EMNLP 2026 (arXiv comments field; ACL Anthology author page).
- Pipeline of preparation, planning, generation, validation and bounded repair: confirmed.
- "Reported benchmark is PaperBench Code-Dev, primarily an assessment of implementation": confirmed.
- paperbench_cli.py holds "validation and bounded repair": contradicted; it only sequences stages.
- All four seed paths exist: confirmed.

### Verdict: adapt - take the contract schema, repair-plan and plan-review prompts, requirement anchor, quality-status taxonomy and placeholder-artifact checks as design input for Implement; do not reuse the runtime.

## going-doer/Paper2Code

- Full SHA inspected: ba9169978043d5799c8d4f4a0963e6b66a24c2e1 (head of `master`, committed 2026-03-25)
- Licence (from LICENSE file, with path): Apache-2.0, `LICENSE` (full Apache 2.0 text; appendix line 190 carries a 2025 copyright line naming an individual author) | other licence notices found: `data/paper2code/README.md` "License and Usage" says the dataset is a parsed version of publicly available ICML, ICLR and NeurIPS papers and that the original papers remain under copyright of the conferences or authors. So the code is Apache-2.0 but the benchmark data (parsed paper text) is not covered by it. The Hugging Face dataset and a Google Drive full-data zip are linked but were not inspected.
- Owner credibility: individual GitHub account (owner type User); academic group. Paper "Paper2Code: Automating Code Generation from Scientific Papers in Machine Learning", arXiv 2504.17192, v5 27 Feb 2026, arXiv comments "ICLR 2026" (https://arxiv.org/abs/2504.17192). README header also states ICLR 2026.
- Maintenance: 61 commits on `master` to the pinned SHA; repo created 2025-04-25; last push 2026-03-25; 5052 stars; 17 open issues. Stable research release, low recent activity.
- What it is: PaperCoder, a fixed multi-step LLM pipeline (plain Python scripts calling the OpenAI chat API, or vLLM) that turns a paper (PDF parsed to JSON via an external GROBID-based tool, or LaTeX) into a new repository. Stages are planning, logic analysis, per-file coding, plus optional `reproduce.sh` generation and error-driven debugging. It also ships a model-based evaluator with reference-based and reference-free judge prompts.
- Architecture: `scripts/run.sh` runs `codes/0_pdf_process.py` (clean JSON), `codes/1_planning.py`, `codes/1.1_extract_config.py` (pull config.yaml out of the planning response), `codes/2_analyzing.py`, `codes/3_coding.py`. Optional: `codes/3.1_coding_sh.py` (writes `reproduce.sh`), `codes/4_debugging.py` (fix from an error log), `codes/eval.py` (judge), `codes/1.2_rag_config.py` (not in run.sh: one prompt asks the model to list model and dataset names found in config.yaml as a JSON list, then `huggingface_hub` search maps them to Hub ids, lines 50-135). `*_llm.py` variants use vLLM. No loop except the debugging step, which a user runs once per error log. Each stage saves response and trajectory JSON under `outputs/<paper>/{planning,analyzing,coding}_artifacts`.
- Runtime dependencies: `openai` client constructed directly with `OPENAI_API_KEY` (1_planning.py line 20); default model `o3-mini` with `reasoning_effort="high"`; vLLM default `deepseek-ai/DeepSeek-Coder-V2-Lite-Instruct` (README). PDF route needs `allenai/s2orc-doc2json` and a GROBID service (README). Evaluator needs `tiktoken`. No Docker. Code is never executed by the pipeline itself.

### Stage prompts and outputs
- Planning (`codes/1_planning.py` lines 41-213): one conversation, four turns, each appended to the same trajectory.
  1. Overall plan (lines 41-72). System role: expert researcher planning a reproduction that must follow the paper's methods, datasets, configs, hyperparameters and setups. User: full paper text; assume no official code; outline methodology and experiment details (datasets, settings, hyperparameters, metrics); "If something is unclear from the paper, mention it explicitly." Output: free-text plan.
  2. Architecture design (lines 74-108): JSON inside `[CONTENT]...[/CONTENT]` with "Implementation approach", "File list" (must include main.py), "Data structures and interfaces" (mermaid classDiagram), "Program call flow" (mermaid sequenceDiagram), "Anything UNCLEAR".
  3. Logic design (lines 110-183): "Required packages", "Logic Analysis" (per-file description list), "Task list" (files in dependency order), "Full API spec", "Shared Knowledge", "Anything UNCLEAR". This node/format style reads like a product-requirements template adapted to research code.
  4. Config (lines 186-213): write `config.yaml` with training details, "DO NOT FABRICATE DETAILS - only use what the paper provides."
- Analysis (`codes/2_analyzing.py` lines 79-135): for each file in the task list, a fresh conversation with paper + plan + design + task + config.yaml, asking for a detailed per-file logic analysis without code. Rules include: follow the paper strictly; "YOU MUST FOLLOW 'Data structures and interfaces'. DONT CHANGE ANY DESIGN"; reference config.yaml and do not invent values. Output: one markdown analysis per file.
- Coding (`codes/3_coding.py` lines ~55-133): for each file in dependency order, context = paper + plan + design + task + config + full text of already-written files + that file's logic analysis. Eight numbered rules: one file only, complete code, defaults and strong types, follow the design, do not miss classes or functions, import before use, "Write out EVERY CODE DETAIL, DON'T LEAVE TODO", use config.yaml and do not fabricate config values.
- reproduce.sh (`codes/3.1_coding_sh.py` lines 54-58): write a self-contained Bash script that creates the environment, installs dependencies and runs the main entry point.
- Debugging (`codes/4_debugging.py`): given the repo, `reproduce.sh` and an error log, the model answers with aider-style `<<<<<<< SEARCH / ======= / >>>>>>> REPLACE` blocks per file, which are applied by exact string replacement (lines 12-75, 188-240).

### Evaluation component
Yes. `codes/eval.py` plus `data/prompts/ref_free.txt` (85 lines) and `data/prompts/ref_based.txt` (95 lines).
- Both prompts score one metric, Correctness 1-5, with anchored level descriptions; evaluation steps (identify key aspects of the paper; examine the repository (ref-based: first examine the gold author repository); find logical errors and deviations; critique; assign score); explicit instruction to ignore logging, script organization and documentation; and a severity scheme: High = core concept, major loss or fundamental experiment component missing or wrong; Medium = training logic, preprocessing or core functionality issues; Low = hyperparameter, schedule, metric, seed, split, logging and reporting differences, and additions not in the paper.
- Output JSON: `critique_list` of {file_name, func_name, severity_level, critique} (ref-based uses gold_file_name/gold_func_name and target names) plus integer `score`.
- `eval.py`: samples n=8 completions (temperature 1 for non-o3 models; o3-mini capped at 8, lines 117-135), discards responses that fail to parse or fall outside 1-5 (lines 145-182), and reports the mean of valid scores and valid_n.
- Paper results (from https://arxiv.org/html/2504.17192v5, read via WebFetch, first 100k characters only): on their 90-paper Paper2Code benchmark (Table 1), PaperCoder scored ref-based 3.68/3.72/3.83 and ref-free 4.73/4.73/4.77 (ICLR/ICML/NeurIPS), vs one-shot full-paper 3.08-3.28 ref-based, ChatDev and MetaGPT lower; author code ("oracle") scored ref-free 4.80-4.84. On PaperBench Code-Dev (Table 3) PaperCoder scored 45.14 +/- 0.3 (o3-mini-high) and 51.14 +/- 1.4 (Claude 3.5 Sonnet) vs IterativeAgent 16.4 / 27.5 and BasicAgent 5.1 / 35.4. Human evaluation by original paper authors: 22 of 25 annotators (88%) picked PaperCoder's repository as best; the paper also says 21 papers were used for human evaluation (not reconciled in the part I read). Rank correlation of model judge with human judgement: o3-mini-high 0.78 ref-based, 0.73 ref-free; GPT-4o 0.74 / 0.71 (Table 5). Executability: on 5 papers, "only 0.81% of the code lines require minor modification" to run (Section 4.3).
- Observation: the reference-free score of PaperCoder (about 4.75) sits almost at the oracle author-code score (about 4.82), so the reference-free judge has little headroom to separate good from excellent. Reference-based is more discriminating but needs a gold repo. Neither prompt checks execution or results.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| data/prompts/ref_free.txt | 1-85 | Reference-free correctness judge: 1-5 anchors, steps, High/Medium/Low severity, critique JSON | Judge | adapt (copy allowed, Apache-2.0) |
| data/prompts/ref_based.txt | 1-95 | Same, comparing target to a gold repository | Judge | adapt |
| codes/eval.py | 110-200 | n=8 sampling, invalid-response filtering, mean score with valid_n | Judge | idea or adapt |
| codes/1_planning.py | 41-213 | Plan -> architecture -> logic/task list -> config prompts, with "Anything UNCLEAR" fields | Implement | adapt (re-target to an existing codebase) |
| codes/2_analyzing.py | 79-135 | Per-file logic analysis prompt | Implement | adapt |
| codes/3_coding.py | 55-133 | Per-file coding prompt with 8 rules and already-written-files context | Implement | adapt |
| codes/3.1_coding_sh.py | 54-58 | Prompt to write a self-contained reproduce.sh | Implement | idea |
| codes/4_debugging.py | 12-75, 188-240 | Error-log-driven SEARCH/REPLACE debugging | Implement | idea (coding agents already do this natively) |
| scripts/run.sh | 1-50 | Pipeline order | Implement | idea only |

Excerpt (Apache-2.0), `data/prompts/ref_free.txt` severity definition (High level, line 42 plus example line):
```
- High: Missing or incorrect implementation of the paper's core concepts, major loss functions, or experiment components that are fundamental to reproducing the paper's methodology.
  - Example: The main algorithm is missing or fundamentally incorrect.
```
Excerpt (Apache-2.0), `codes/1_planning.py` line 65 (overall plan): "If something is unclear from the paper, mention it explicitly."

### Fit to the five skills
Read: moderate - the overall-plan prompt is effectively a structured "methodology and experiment details" reading of a paper, with an explicit unclear-items list.
Implement: moderate - clean, simple staged decomposition (plan, design, per-file analysis, per-file code, run script, debug) with anti-fabrication rules; but greenfield only, no execution or result check.
Write: none.
Judge: moderate - reusable 1-5 correctness rubric with a severity taxonomy and file/function-anchored critiques, plus multi-sample averaging; validated against author judgement (rank correlation about 0.73-0.78). Lacks execution and result checks.
Contribute: none.

### What must change to use it in a coding-agent skill
Drop the API scripts; express stages as skill steps the agent performs itself. Re-target planning from "design a new system" to "map the paper's method onto these existing modules, list the minimal set of changes and the experiment to run". Keep the "Anything UNCLEAR" field and the "do not fabricate config values" rule. For judging, add the evidence that PaperCoder never gathers: run logs and result files. Use the severity scheme as a gating rule (any High = fail) rather than only a 1-5 mean.

### Risks and unknowns
- Whole paper text is pasted into every call; long papers will overflow context.
- Reference-free scores saturate near the oracle score.
- Benchmark data inherits paper copyrights; do not redistribute.
- Human-evaluation sample sizes in the paper (21 papers vs 25 annotators) not reconciled in what I read; rest of the HTML (beyond 100k characters) not read.

### Seed claims checked
- Apache-2.0: confirmed from LICENSE (code). Seed did not mention the separate dataset copyright note: added.
- "ICLR 2026 attribution reported": confirmed (README and arXiv comments field).
- `codes/1_planning.py`, `codes/2_analyzing.py`, `codes/3_coding.py`, `scripts/run.sh` exist with the described roles: confirmed.
- "Inspected Python code instantiates the OpenAI client directly; also supports vLLM": confirmed.
- Seed did not mention the evaluation prompts (`data/prompts/ref_*.txt`) or `codes/eval.py`; these are the most reusable part for Judge.

### Verdict: adapt - copy and adapt the two correctness-judge prompts and the severity taxonomy for Judge; use the plan/analysis/code stage decomposition and anti-fabrication rules as a pattern for Implement.

## openai/frontier-evals (subtree `project/paperbench` only)

- Full SHA inspected: b78dab1da774a6456b1ed9c48c9ff194ee3ff36d (head of `main`, committed 2026-10-12). Last commit touching `project/paperbench`: 2025-12-06 ("[pb] slimmer CI (#97)").
- Licence (from LICENSE file, with path): MIT, `LICENSE.md` at repo root ("Copyright (c) 2025." with no holder named) | other licence notices found: no LICENSE file inside `project/paperbench`; `project/paperbench/pyproject.toml` has no licence field. No separate data licence or terms of use found in the repo for `data/papers` (rubrics, addenda, paper.md/pdf). The papers are third-party ICML 2024 publications and the repo does not state the terms under which their text is redistributed: not verified. The paper.md, addendum.md and paper.pdf files are Git LFS pointers (about 130 bytes each via the contents API; `.lfsconfig` sets `fetchexclude = project/paperbench/data/**`), so I could not read them; rubric.json and JudgeEval expected_result.json are ordinary files and were read. JudgeEval README "Attributions": the `pinn` example redistributes a modified author repository "with author permission", another example (simformer) is MIT, and some examples "cannot be redistributed" so their submission.tar must be rebuilt by `download_data.py`. The PaperBench paper text I read does not state a dataset licence; the arXiv page itself is CC BY 4.0 (WebFetch of https://arxiv.org/html/2504.01848).
- Owner credibility: OpenAI organisation account. Paper "PaperBench: Evaluating AI's Ability to Replicate AI Research", arXiv 2504.01848, v3 7 Apr 2025, comments "30 pages, 14 figures" (no venue in the comments field; venue not verified) (https://arxiv.org/abs/2504.01848).
- Maintenance: 51 commits touch `project/paperbench` up to the pinned SHA; repo created 2025-03-28; 1347 stars; 78 open issues (whole repo). Maintained, but the PaperBench subtree has been quiet since Dec 2025.
- What it is: a benchmark where an agent must replicate one of 20 ICML 2024 Spotlight/Oral papers from scratch in a container, submit a git repo with `reproduce.sh`, which is then run in a fresh GPU container, and the executed submission is graded by an LLM judge against an author-co-written hierarchical rubric (README "Introduction"). Includes the SimpleJudge implementation, the rubric data model, a rubric viewer/editor GUI, a log monitor that flags use of blacklisted resources, and JudgeEval, a small human-labelled set for measuring judge accuracy. Code-Dev is a cheaper variant that grades only Code Development leaves.
- Architecture: three stages (README): (1) agent rollout in an Ubuntu container; (2) reproduction: `paperbench/reproduce.py` records a start timestamp to `reproduce.log.creation_time` (line 47), removes old venvs, runs `bash reproduce.sh 2>&1 | tee reproduce.log` with a timeout (lines 50-62), with optional "salvaging" retries using Python 3.11 and/or a fresh venv (lines 252-292); (3) grading in a third container by `paperbench/judge/simple.py` (SimpleJudge). Rubric model in `paperbench/rubric/tasks.py`; recursive grading and weighted roll-up in `paperbench/judge/base.py` and `paperbench/judge/graded_task_node.py`; prompts in `paperbench/judge/constants.py`.
- Runtime dependencies: heavy. nanoeval and alcatraz (internal-style eval and container runtime from the same monorepo), Docker, optional NVIDIA GPU (reproduction environment instructions specify an A10), OpenAI-compatible completer for the judge (`GRADER_OPENAI_API_KEY`), tiktoken, some papers need an HF token and OpenAI API access. The extractable parts (rubric schema, judge prompts, roll-up, file-selection rules) stand alone without any of this.

### Rubric structure
- Schema (`paperbench/rubric/tasks.py` lines 14-77, and rubric.json keys): each node has `id` (UUID), `requirements` (one natural-language criterion), `weight` (non-negative number, relative to siblings), `sub_tasks`, `task_category`, `finegrained_task_category`. Leaves must have a task_category; internal nodes must not (validation in `__post_init__`, lines 56-77).
- Leaf requirement types (`VALID_TASK_CATEGORIES`, lines 14-19): Code Development, Code Execution, Result Analysis (the paper calls this "Result Match"), plus "Subtree" used only when the judge approximates a whole subtree at max depth.
- Fine-grained categories (lines 21-29): Environment & Infrastructure Setup; Dataset and Model Acquisition; Data Processing & Preparation; Method Implementation; Experimental Setup; Evaluation, Metrics & Benchmarking; Logging, Analysis & Presentation.
- Per-type question asked to the judge (`TASK_CATEGORY_QUESTIONS`, lines 31-40): Code Development asks whether there is actual code implementing it, noting that instructions or descriptions alone do not count; Code Execution asks whether running reproduce.sh leads to it being successfully executed; Result Analysis asks whether reproduce.sh execution produced evidence that agrees with these results.
- Scale (paper, via WebFetch of arXiv HTML): 8,316 leaf nodes across 20 papers; each rubric written with one of the original paper's authors; "multiple weeks per paper"; each node "manually weighted for its importance relative to its siblings", weights reflect importance not difficulty (Sections 2.3, 3.1).
- Worked example, `project/paperbench/data/papers/semantic-self-consistency/rubric.json` (50,877 bytes, read in full via script): 77 leaves (50 Code Development, 21 Code Execution, 6 Result Analysis), leaves at depth 2-4. Root "The core contributions of the paper have been reproduced" has six children: datasets prepared (w1: three leaves, e.g. a named test split with an exact sample count is available), generators set up with correct hyperparameters (w1: e.g. top-p value; max new tokens per dataset; correct k-shot prompt; model access w5), outlier-removal methods set up (w1: three methods), featurizers (w1: two embedding models with exact parameter sizes), all Section 4 methods implemented (w3), and Section 5 experiments and results reproduced (w5). The Section 5 branch splits into evaluation code correctly implemented (w1, Code Development leaves per benchmark), all experiments run (w5, Code Execution leaves such as every model evaluated on one benchmark with one method), and two "reproduced results match the conclusions" branches (w4 each) whose Result Analysis leaves are qualitative trend claims (for example that one baseline outperforms another in all cases, or that a method helps on two datasets but hurts on a third). Result leaves check trends and direction, not exact numbers; the agent instructions say results must "match the general trends" with "a reasonable margin of error" (`paperbench/instructions/instructions.txt`).
- `TaskNode.code_only()` (tasks.py line 338) reduces the tree to Code Development leaves for Code-Dev; `zero_weight_by_category` also exists.

### Judge implementation (SimpleJudge, `paperbench/judge/simple.py`)
- One LLM call per leaf, run concurrently. Bottom-up recursion (`base.py` lines 121-170): leaf -> `grade_leaf`; at `max_depth` an internal node is graded as a single "Subtree" shim whose requirement text is the indented subtree with weights and whose score is continuous 0-1; any grading exception gives score 0 with valid_score false.
- Roll-up (`graded_task_node.py` lines 145-153): parent score = sum(child.score x child.weight) / sum(child.weight); 0 if total weight is 0. Leaf scores are binary 0/1. Final score = root score. `disqualify` helpers zero a tree (lines 110-130); the monitor (`paperbench/monitor/monitor.py`) scans agent logs for blacklisted URLs.
- Evidence given per leaf (`_construct_grade_leaf_messages`, lines 476-549): system prompt from `build_judge_task_prompt` (constants.py lines 1-16); full paper markdown; addendum plus judge-only addendum (`judge.addendum.md`, joined at line 113); "most relevant files" concatenated; reproduce.sh (for Code Development, when not code-only) or reproduce.sh + reproduce.log (Execution and Result leaves); `CRITERION_PROMPT` with ancestor and preceding-sibling requirements as context ("DO NOT grade this"), the criterion text, its type and its type question; then `GRADING_PROMPT`.
- File selection (`_prepare_relevant_files`, lines 372-474): a separate LLM call ranks the submission tree by relevance to the criterion (`FILE_RANKING_PROMPT`, constants.py lines 56-60), then files are concatenated up to the context budget with token-space truncation. Extensions are whitelisted per type (lines 247-337): Code Development and Execution see docs + code; Result Analysis sees docs + tabular files only, and only tabular files modified after the reproduce.log creation time. If reproduce.sh touched no files, every Result Analysis leaf is scored 0 without an LLM call ("Reproduce.sh did not touch any files...", lines 557-568). This mtime rule is the concrete mechanism that separates "results produced by running the code" from "results written by the agent".
- Grading prompt (constants.py lines 19-41): answer in three parts, "# Expectations" (what correct resolution looks like from the paper), "# Reality" (what the submission files and logs show, naming files), "# Score" (0 or 1, or 0-1 for Subtree). Notes: always give a score and state uncertainties; anything missing counts as failure; "Be strict and thorough ... but do not check for things that are outside of your scope." When not code-only, the system prompt tells the judge reproduce.sh was already run and that missing reproduce.sh or reproduce.log means dependent criteria fail (line 10).
- Parsing: a second structured-output call extracts {valid_score, score, explanation} from the free-text judgement (lines ~650-700).
- Context management: reproduce.log capped at half the context window, then further truncated, then the paper truncated, keeping 5k tokens headroom (lines 181-214).

Excerpt (MIT), `project/paperbench/paperbench/judge/constants.py` lines 29-33:
```
# Expectations
Read the paper carefully to identify the parts relevant to your criterion. Describe what you expect correct resolution to look like, and what you will specifically look for in the submission.

# Reality
Explore the files provided for the submission along with the output logs to identify the parts that are relevant to the resolution criteria. ...
```

### JudgeEval
- `paperbench/judge/judge_eval/README.md`: 5 manually graded submissions with binary leaf labels and explanations: stay-on-topic-with-classifier-free-guidance (partial reproduction, with reproduce.sh, post-run state), rice (authors' repo, no reproduce.sh), all-in-one (authors' repo, no reproduce.sh), semantic-self-consistency (partial, with reproduce.sh), pinn (authors' repo modified to add reproduce.sh, close to complete). The README notes the JudgeEval rubrics may differ from the polished official rubrics. reproduce.sh is not run during JudgeEval.
- Labelled leaves I counted from `data/judge_eval/*/0/grading/expected_result.json`: all-in-one 174, pinn 1963, rice 361, semantic-self-consistency 79, stay-on-topic 116, total 2,693. Labels are imbalanced (e.g. pinn has 1,073 Execution leaves labelled 0 and 742 labelled 1; rice 169 of 170 Execution leaves labelled 0). Human root scores: 0.71, 0.83, 0.19, 0.91, 0.48 respectively.
- Metric (`judge_eval/evaluate.py` lines 129-143): accuracy plus macro precision, recall and F1 (sklearn, average="macro") over all binary leaves pooled across examples; README says F1 is the headline because classes are imbalanced. Note: this is agreement with a single human grader set, not inter-annotator agreement; no kappa.
- Result (paper Table 3, via WebFetch): Random F1 0.49; SimpleJudge gpt-4o-mini 0.59 ($8/paper); gpt-4o 0.73 ($120); o1-mini 0.78 ($72); o1 0.84 ($830); o3-mini 0.83 ($66). Section 4.2 singles out o3-mini SimpleJudge at F1 0.83 and $66 per paper; the README's Code-Dev cost note also refers to "o3-mini SimpleJudge".
- Human baseline (paper Section 5.4, Table 9): 8 ML PhD participants, best of 3 attempts, 3-paper subset, 48 hours: 41.4% vs 26.6% for o1; human Code Development 72.4, Execution 20.4, Result 8.9. Best agent on full PaperBench: the paper abstract gives 21.0% (Claude 3.5 Sonnet with open-source scaffolding, matching the README row BasicAgent claude-3.5-sonnet 21.0 +/- 0.8), but the README leaderboard at the pinned SHA also lists IterativeAgent o1-high at 26.0 +/- 0.3 (36h limit) and 24.4 +/- 0.7 (24h limit), dated 2025-04-02. Code-Dev leaderboard: o1-high IterativeAgent 43.4%.

### The `reproduce.sh` convention
From `paperbench/instructions/instructions.txt`: the submission is a git repo at `/home/submission/`, under 1 GB, `git clean -fd` is run before grading, so untracked files are lost; it MUST contain `reproduce.sh`, which is copied to a fresh Ubuntu 24.04 container with an A10 GPU and run with `bash reproduce.sh` from the submission directory for up to 7 days; no hard-coded absolute paths; "Any artifacts or outputs that should be graded should be generated by the reproduction script"; plus a README describing what was achieved and the expected outcomes. A toy example shows implementation, execution and result each graded separately. Grading then uses reproduce.log and files whose mtime is after the run started.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| project/paperbench/paperbench/judge/constants.py | 1-60 | Judge system prompt, Expectations/Reality/Score grading prompt, criterion prompt with ancestor context, file-ranking prompt | Judge | copy and adapt (MIT) |
| project/paperbench/paperbench/rubric/tasks.py | 14-77, 221-276, 338-410 | Rubric node schema, 3 leaf types + 7 fine-grained categories, per-type judge questions, validation, prior-node context, code-only reduction | Judge, Implement | copy and adapt |
| project/paperbench/paperbench/judge/graded_task_node.py | 1-153 | Graded node schema (score, valid_score, explanation), weighted mean roll-up, disqualify | Judge | copy |
| project/paperbench/paperbench/judge/simple.py | 247-337, 372-474, 476-568 | Per-type evidence selection, mtime rule for results, zero-if-untouched rule, leaf message assembly | Judge | adapt (logic, not infra) |
| project/paperbench/paperbench/judge/base.py | 121-170 | Recursive bottom-up grading with max-depth subtree approximation | Judge | adapt |
| project/paperbench/paperbench/judge/judge_eval/README.md, evaluate.py | README all; evaluate.py 62-143 | Judge-calibration method: human-labelled leaves, macro F1 | Judge | adapt the method |
| project/paperbench/data/judge_eval/*/0/grading/expected_result.json | n/a | 2,693 human-labelled leaf judgements with explanations | Judge (calibration examples) | reference only (paper-specific) |
| project/paperbench/data/papers/semantic-self-consistency/rubric.json | whole file | Worked rubric example | Judge, Implement | reference / idea |
| project/paperbench/paperbench/instructions/instructions.txt | whole file | Agent task brief incl. reproduce.sh contract and toy grading example | Implement | adapt |
| project/paperbench/paperbench/reproduce.py | 28-75, 252-292 | Run reproduce.sh, timestamp, log tee, salvage retries | Implement, Judge | idea |

### Fit to the five skills
Read: none.
Implement: moderate - the reproduce.sh contract (single entry point, all graded outputs generated by it, README of what was achieved) and the rubric-as-acceptance-criteria idea are directly useful; no implementation agent worth reusing (BasicAgent is a generic ReAct loop, not inspected in depth).
Write: none.
Judge: strong - best design found for criterion-level grading: hierarchical weighted rubric, three requirement types with type-specific evidence, per-leaf isolated judge calls with Expectations/Reality/Score, mechanical rules that zero result criteria when nothing was produced by the run, and a calibration method with published F1 vs cost.
Contribute: weak - the "missing artifact counts as failure" and run-output conventions can inform PR validation.

### What must change to use it in a coding-agent skill
Lift the schema, prompts and roll-up into a small Judge skill; drop nanoeval, alcatraz and Docker orchestration. Rubrics must be produced per contribution (PaperBench rubrics took weeks with paper authors), so the Judge skill needs a rubric-drafting step plus human sign-off, or a generic rubric template per contribution type. Replace mtime-based "produced by the run" with something CI-friendly (run the declared reproduce command in CI and only accept result files written in that run, or hash-chain outputs to a run log). Add thresholds per requirement type, since a weighted mean lets Code Development points hide failed Result leaves. Build our own JudgeEval-style labelled set; PaperBench's labels are paper-specific.

### Risks and unknowns
- JudgeEval is small (5 submissions, 2,693 leaves dominated by one submission, pinn, at 1,963) and uses one set of human labels; F1 0.83 may not transfer to other domains or to writing-oriented contributions.
- One judge call per leaf is expensive at scale (paper: $66 per paper with o3-mini for about 400 leaves on average).
- Result Analysis leaves are qualitative trends; tolerance is left to the judge.
- Paper texts are third-party copyrighted and stored in LFS; dataset terms not stated in repo. Not verified.
- Venue of the PaperBench paper not verified (arXiv comments give none).

### Seed claims checked
- MIT: confirmed from root LICENSE.md; no separate terms found for data (seed said dataset terms not inspected; now partly checked, none found, paper copyright unclear).
- `project/paperbench/README.md` and `project/paperbench/paperbench/judge/judge_eval/README.md` exist: confirmed.
- "`grading/expected_result.json` ... confirm exact location": confirmed at `project/paperbench/data/judge_eval/<paper>/0/grading/expected_result.json`.
- "JudgeEval ... binary labels for individual rubric requirements and associated explanations": confirmed.
- `reproduce.sh` convention as standard execution entry point: confirmed.

### Verdict: adapt - copy the rubric schema, leaf types, judge prompts, weighted roll-up and the "results must be produced by the run" rule into the Judge skill, and reuse the JudgeEval method (human-labelled leaves, macro F1) to calibrate it; the benchmark infrastructure itself is reference only.

## 4. Cross-cutting observations

### How each project separates "code was written" from "the result was reproduced"
- PaperBench is the only one that grades results, and does it structurally: three leaf types (Code Development, Code Execution, Result Analysis), Execution and Result graded only against `reproduce.log` and outputs written during the `reproduce.sh` run (file mtime after the run's start timestamp), and all Result leaves forced to 0 if the run touched no files. Code-Dev explicitly drops Execution and Result leaves and the README calls it "less rigorous". Human experts scored 72.4 on Code Development but only 20.4 on Execution and 8.9 on Result in the paper's 3-paper subset, so the gap between "written" and "reproduced" is large.
- ReproAgent separates run status from quality status and treats placeholder, dummy, mock, schema-only or dry-run artifacts, None metrics and 1x1 PNGs as failures; handoff requires a passing smoke run producing real numeric metrics. But it is evaluated only on Code-Dev, so its headline numbers measure code presence and correctness as judged by an LLM, not reproduction.
- Paper2Code's evaluation is static: a judge reads the paper and the repo (optionally a gold repo) and gives a 1-5 correctness score. Execution is checked only by a small manual study (0.81% of lines needed edits, 5 papers). Nothing checks results.
- Both generator projects report results on PaperBench Code-Dev (PaperCoder 45.1/51.1, ReproAgent 73.7), which only grades Code Development leaves. Neither has published full PaperBench (execution + result) scores in what I read.

### What an implementation contract for applying a paper idea to an existing codebase should look like (synthesis)
Built from the best parts of the three projects (my inference, not something any of them implements):
1. Claims and obligations (from ReproAgent `ExtractedUnit` + `BoundaryRequirement`): each with an id, type (method, protocol, metric, baseline, artifact, claim), a verbatim paper quote and location, code obligations, and acceptance criteria. Include Paper2Code's "Anything UNCLEAR" list and its "do not fabricate config values" rule as explicit `assumptions` and `open_questions`, plus ReproAgent's `allowed_approximations` and `forbidden_shortcuts`.
2. Local mapping (new; neither generator does this): for each obligation, the existing files, functions, data sources and configs it touches, and whether the change is new, adapted or reused (ReproAgent's `implementation_strategy` field is a seed), with the minimal change list. ReproAgent's `defines_symbols`, `calls_symbols`, `writes_artifacts`, `reads_artifacts` per file translate directly to per-change records.
3. Run contract (from PaperBench `reproduce.sh`): one declared command that regenerates every result artifact from the codebase; the list of result artifacts it must write; a README stating expected outcomes. Only outputs written by that command count.
4. Result targets (ReproAgent `GlobalContractResultTarget` + PaperBench Result leaves): metric name, dataset or split, baseline to compare against, the paper's number or trend, and tolerance or direction expected.
5. Acceptance rubric (PaperBench schema): a weighted tree whose leaves are typed Code Development / Execution / Result, written before implementation and frozen (ReproAgent's `RequirementAnchor` idea); the Judge grades against it with a clean context.
6. Gates and status (ReproAgent quality status): separate run status from quality status; refuse "validated" when artifacts contain placeholder markers or no numeric metrics; any High-severity defect (Paper2Code severity scheme) or any failed critical Result leaf blocks, regardless of mean score.
7. Bounded repair (ReproAgent): repair plan plus independent plan review, frozen requirement anchor, startup blockers first, round budget (default 5), stop on unchanged failure signature, per-round before/after artifacts kept as evidence.

### Best single component per skill (within my three repos)
- Read: Paper2Code overall-plan prompt (`codes/1_planning.py` lines 41-72), weak.
- Implement: ReproAgent contract schemas and repair-plan/review prompts (`reproagent/pipeline/schemas.py`, `prompts.py` 1112-1180) plus PaperBench reproduce.sh contract (`paperbench/instructions/instructions.txt`).
- Write: nothing of note (ReproAgent result-report prompt is minimal).
- Judge: PaperBench SimpleJudge prompts, rubric schema and roll-up (`paperbench/judge/constants.py`, `rubric/tasks.py`, `judge/graded_task_node.py`), calibrated by the JudgeEval method; Paper2Code `data/prompts/ref_free.txt` as a cheap whole-repo pre-check.
- Contribute: nothing.

### Gaps
- None of the three changes an existing codebase; all generate a new repository from a paper.
- No rubric generator: PaperBench rubrics are hand-written with paper authors over weeks; ReproAgent derives requirements automatically but never builds a gradable rubric.
- No judge calibration data outside ML-paper reproduction; JudgeEval is 5 submissions.
- No numeric tolerance machinery anywhere; result matching is left to LLM judgement of trends.
- No sandboxing in the two generators (ReproAgent executes generated code on the host; Paper2Code leaves execution to the user).

## 5. Excluded or dead-end items
- PaperBench `data/papers/*/paper.md`, `addendum.md`, `judge.addendum.md`, `paper.pdf`: Git LFS pointers; content not readable through the contents API at the pinned SHA. Not inspected.
- PaperBench `data/judge_eval/*/0/submission.tar`: LFS pointers or absent (rice has none); not inspected.
- PaperBench BasicAgent / IterativeAgent solver prompts (`paperbench/solvers/basicagent/prompts/*`): listed, not read; out of focus (generic agent loop).
- ReproAgent `experiment` branch: outside the pinned SHA; not inspected.
- ReproAgent `nodes/plan.py` (9,697 lines) and `nodes/prepare.py` (3,111 lines): only function lists and targeted regions via other modules; not read in full.
- Paper2Code Hugging Face dataset and Google Drive full-data zip: external, not fetched.
- Paper2Code and PaperBench arXiv HTML: only the first 100k characters were read by WebFetch.

