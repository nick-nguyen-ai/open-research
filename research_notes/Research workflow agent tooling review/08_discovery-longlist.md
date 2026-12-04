# Discovery longlist - additional candidates beyond the 30 protocol repositories

Researcher: discovery (breadth + first-pass screen). Review date: 2026-12-01.
Status: COMPLETE (2026-12-02). Verification pass covered 40 repositories; top 12 in section 4.

## 1. Scope and what was covered

Goal: find high-quality open source repositories relevant to the five skills (Read, Implement, Write, Judge, Contribute) that are NOT in the protocol's table of 30, verify them read-only via `gh api`, and rank a top 12 for a deeper read. All queries use generic terms only. Nothing was cloned or executed. Repository content was treated as data.

## 2. Search log

| # | Source | Query / path | Date | Hits | What I took |
|---|---|---|---|---|---|
| 1 | GitHub search/repositories (sort=stars) | `ai scientist in:name,description,topics` | 2026-12-01 | 4359 | EvoScientist, DeepScientist, PaperBanana, ToolUniverse leads |
| 2 | GitHub search | `automated scientific discovery agent` | 2026-12-01 | 24 | Future-House/robin, allenai/discoveryworld |
| 3 | GitHub search | `awesome ai scientist` | 2026-12-01 | 29 | Awesome-AI-Scientist lists (ResearAI, openags, tsinghua-fib-lab, Omni-Scientist) |
| 4 | GitHub search | `awesome automated research agents` | 2026-12-01 | 9 | auto-research landscape lists (low stars) |
| 5 | GitHub search | `awesome llm scientific discovery` | 2026-12-01 | 6 | HKUST-KnowComp/Awesome-LLM-Scientific-Discovery (EMNLP 2025 survey list) |
| 6 | GitHub search | `automated peer review llm` | 2026-12-01 | 22 | autoreviewer, openreviewer, where-do-llms-go-wrong |
| 7 | GitHub search | `paper review llm agent` | 2026-12-01 | 109 | tirandagan/agentic-paper-reviewer, agora-lab, econ-paper-review-skill |
| 8 | GitHub search | `awesome ai for research` | 2026-12-01 | 316 | modelscope/Awesome-Vibe-Research |
| 9 | GitHub search | `academic research skills agent` | 2026-12-01 | 233 | fcakyon/labrat, flonat-research, AlterLab-Academic-Skills, awesome-academic-skills index |
| 10 | GitHub search | `paper writing skill agent` | 2026-12-01 | 160 | Nature-Paper-Skills, econ-writing-skill, msimchowitz/writing-skills, research-paper-lifecycle-skills |
| 11 | GitHub search | `scientific writing skills` | 2026-12-01 | 260 | claude-prism, Agent-Loop-Skills, dvdsosa/scientific-writing-skills |
| 12 | GitHub search | `literature review skill` | 2026-12-01 | 408 | PaperSpine, WenyuChiou/ai-research-skills, slr-prisma |
| 13 | GitHub search | `peer review skill` | 2026-12-01 | 367 | ai-peer-review-skill, skill-peer-review-assistant, nature-reviewer-skills |
| 14 | GitHub search | `research skills plugin coding agent` | 2026-12-01 | 114 | labmate, BootLoops skills (low signal) |
| 15 | GitHub search | `llm paper writing latex agent` | 2026-12-01 | 4 | papercraft, paper-machine, paperanchor (all tiny) |
| 16 | GitHub search | `paper to code reproduction agent` | 2026-12-01 | 8 | only ReproAgent (already covered) of note |
| 17 | GitHub search | `paper reproduction benchmark` | 2026-12-01 | 97 | PaperBenchX, paperbench-expanded, SciReplicate-Bench |
| 18 | GitHub search | `citation verification hallucinated references` | 2026-12-01 | 23 | chrisyangsong/citegate (CI gate), several small verifiers |
| 19 | GitHub search | `reference checker bibtex llm` | 2026-12-01 | 2 | nothing new of note |
| 20 | GitHub search | `llm as a judge evaluation framework` | 2026-12-01 | 285 | CheckEval (EMNLP25), LLM-judge-reporting, critic-rubrics (archived) |
| 21 | GitHub search | `llm evaluation github action pull request` | 2026-12-01 | 4 | nothing credible |
| 22 | GitHub search | `reproducible paper workflow git` | 2026-12-01 | 1 | nothing |
| 23 | GitHub search | `scholarly manuscript git continuous integration` | 2026-12-01 | 0 | nothing (description search too narrow) |
| 24 | GitHub search | `reproducibility checklist machine learning` | 2026-12-01 | 1 | nothing |
| 25 | GitHub search | `experiment tracking agent llm` | 2026-12-01 | 47 | trulens (LLM eval, not research tracking) |
| 26 | GitHub search | `machine learning research agent benchmark` | 2026-12-01 | 10 | low signal |
| 27 | GitHub search | `automated survey generation llm` | 2026-12-01 | 8 | InternScience/SurveyForge (ACL 2025) |
| 28 | GitHub topic | `topic:ai-scientist` | 2026-12-01 | 156 | FAROS, NanoResearch, openscience workbench, worldbench/awesome-ai-auto-research |
| 29 | GitHub topic | `topic:automated-research` | 2026-12-01 | 62 | limina, Agon, Runtime-AI-Scientist |
| 30 | GitHub topic | `topic:peer-review` | 2026-12-01 | 597 | paperjury, Anti-Autoresearch, open-scholar-peer, ropensci/software-review |
| 31 | GitHub topic | `topic:scientific-discovery` | 2026-12-01 | 185 | AutoResearchClaw, CORAL, InternScience/Awesome-Scientific-Skills, webfuse awesome-autoresearch |
| 32 | GitHub topic | `topic:research-agent` | 2026-12-01 | 696 | hyperresearch, luxas, research-town (ICML 2025) |
| 33 | GitHub topic | `topic:autoresearch` | 2026-12-01 | 444 | aideml, evo, autoresearch skills |
| 34 | GitHub topic | `topic:academic-writing` | 2026-12-01 | 2067 | claude-code-my-workflow, academic-paper-skills, anti-defensive-writing |
| 35 | GitHub topic | `topic:literature-review` | 2026-12-01 | 1729 | feynman, Light-Science, zotero tooling |
| 36 | Awesome-list README (repos/.../readme) | HKUST-KnowComp/Awesome-LLM-Scientific-Discovery | 2026-12-01 | 2 GitHub links | List is paper-centric (arXiv links), few repo links; used for survey section |
| 37 | Awesome-list README | worldbench/awesome-ai-auto-research | 2026-12-01 | ~190 GitHub links | Richest source: data-to-paper, Curie, CoI-Agent, AutoSurvey, SurveyForge, DeepCode, poldrack/ai-peer-review, asta-bench, SciCode, scicoqa, PaperDebugger, ARIS |
| 38 | Awesome-list README | O0000-code/awesome-academic-skills | 2026-12-01 | ~230 GitHub links | Skill collections: google-deepmind/science-skills, Orchestra-Research/AI-Research-SKILLs, claude-scientific-writer, labarba/sciwrite, ChicagoHAI/NeuriCo, LitLLM, research-units-pipeline-skills, AI-research-feedback |
| 39 | Awesome-list README | Leey21/awesome-ai-research-writing | 2026-12-01 | 5 GitHub links | confirmed AI-Research-SKILLs lead |
| 40 | Awesome-list README | openags/Awesome-AI-Scientist-Papers | 2026-12-01 | 2 GitHub links | paper-only list; no repos taken |
| 41 | gh api repos/OWNER/REPO (metadata) | 46 candidate repositories | 2026-12-01 | 46 resolved | owner type, licence, push date, stars (see longlist) |
| 42 | GitHub search | `manuscript git collaborative scholarly writing` | 2026-12-01 | 0 | nothing |
| 43 | GitHub search | `reproducible scientific article workflow` | 2026-12-01 | 0 | nothing |
| 44 | GitHub search | `markdown scientific publishing` | 2026-12-01 | 11 | HenriquesLab/rxiv-maker |
| 45 | GitHub search | `latex linter` | 2026-12-01 | 127 | misc0110/Paper-Linter, textidote (GPL), latexlint |
| 46 | GitHub search | `writing prose linter` | 2026-12-01 | 105 | AI-tell prose linters (slopless, vale-ai-tells, sloptrim) |
| 47 | GitHub search | `llm evaluation framework unit test` | 2026-12-01 | 17 | nothing credible |
| 48 | GitHub search | `research code release checklist` | 2026-12-01 | 1 | nothing |
| 49 | GitHub search | `artifact evaluation reproducibility` | 2026-12-01 | 382 | ctuning/artifact-evaluation (licence unclear) |
| 50 | GitHub search | `agent lab notebook experiment log` | 2026-12-01 | 0 | nothing |
| 51 | GitHub topic | `topic:reproducible-research` | 2026-12-01 | 11145 | IDSIA/sacred (experiment tracking), Auto-Empirical-Research-Skills |
| 52 | GitHub topic | `topic:llm-as-a-judge` | 2026-12-01 | 1090 | prometheus-eval, agent-as-a-judge, verdict |
| 53 | GitHub topic | `topic:llm-evaluation` | 2026-12-01 | 12238 | deepeval, mlflow, opik (general LLM eval platforms) |
| 54 | GitHub topic | `topic:scholarly-communication` | 2026-12-01 | 79 | nothing directly reusable |
| 55 | GitHub topic | `topic:scientific-writing` | 2026-12-01 | 515 | jupyter-book, latex-arxiv-SKILL |
| 56 | GitHub topic | `topic:paper-to-code` | 2026-12-01 | 7 | remyxai/outrider (small) |
| 57 | GitHub topic | `topic:research-paper` | 2026-12-01 | 2400 | yuchenlin/rebiber (bib normalisation), paper-tips-and-tricks |
| 58 | arXiv API (http) | 4 survey queries | 2026-12-01 | 0 | FAILED: plain-http endpoint returned redirect, no data; reran over https |
| 59 | arXiv API | `ti:survey AND abs:"AI scientist"` | 2026-12-01 | 4 | 2510.23045 A Survey of AI Scientists; 2608.05179 Autonomous Research Agents survey |
| 60 | arXiv API | `ti:survey AND ti:"scientific discovery" AND abs:agent` | 2026-12-01 | 3 | 2503.08979, 2508.14111, 2505.13259 |
| 61 | arXiv API | `ti:survey AND abs:"peer review" AND abs:"language models"` | 2026-12-01 | 15 | 2604.27924 (AI peer reviewer survey), 2501.04306 LLM4SR, 2502.05151 |
| 62 | arXiv API | `ti:survey AND ti:"deep research"` | 2026-12-01 | 6 | 2512.02038, 2508.12752, 2506.12594, 2508.15804 ReportBench |
| 63 | arXiv API | `ti:survey AND ti:"LLM-as-a-judge"` | 2026-12-01 | 1 | 2411.15594 A Survey on LLM-as-a-Judge |
| 64 | arXiv API | `ti:survey AND ti:"auto-research"` | 2026-12-01 | 0 | nothing |
| 65 | arXiv API | `ti:survey AND abs:"automated peer review"` | 2026-12-01 | 0 | nothing |
| 66 | arXiv API | `ti:survey AND ti:"scientific research" AND ti:"language models"` | 2026-12-01 | 1 | LLM4SR (dup) |
| 67 | arXiv API | `ti:benchmark AND abs:"paper reproduction"` | 2026-12-01 | 1 | not relevant |
| 68 | arXiv API | `abs:"research code" AND ti:benchmark AND abs:agents` | 2026-12-01 | 5 | ResearchEnvBench 2603.06739, RECODE-H 2510.06186 |
| 69 | arXiv API | `ti:"AI-generated" AND ti:papers AND abs:review` | 2026-12-01 | 2 | ReviewAgents 2503.08506; 2510.09686 position paper on AI-generated surveys |
| 70 | arXiv API | `ti:PaperBench`, `ti:"CORE-Bench"`, `ti:"MLE-bench"`, `ti:SciReplicate` | 2026-12-01 | 1/3/2/1 | benchmark ids 2504.01848, 2409.11363, 2410.07095, 2504.00255 |
| 71 | Awesome-list README header | worldbench/awesome-ai-auto-research, tsinghua-fib-lab/Awesome-AI-Scientists | 2026-12-01 | 2 | survey ids 2605.18661 (stated in badge + bibtex) and 2411.14499 (only in a commented-out README block; confirmed separately below) |
| 72 | arXiv API `id_list` | 2605.18661, 2411.14499, 2510.23045, 2608.05179, 2604.27924 | 2026-12-01 | 5 | 2605.18661 confirmed as "AI for Auto-Research: Roadmap & User Guide". 2411.14499 resolves to a WORLD MODELS survey, not AI scientists, so the survey behind tsinghua-fib-lab/Awesome-AI-Scientists is not verified |
| 73 | GitHub topic | `topic:reproducibility` | 2026-12-01 | 7534 | dvc, sacred, snakemake (general experiment tooling, not agent-specific) |
| 74 | GitHub topic | `topic:scientific-publishing` | 2026-12-01 | 70 | nothing reusable |
| 75 | GitHub topic | `topic:manuscript` | 2026-12-01 | 435 | manubot/rootstock, greenelab/deep-review, papaja |
| 76 | GitHub topic | `topic:docs-as-code` | 2026-12-01 | 714 | nothing research-specific |
| 77 | GitHub topic | `topic:citation` | 2026-12-01 | 564 | citation-file-format, manubot, JabRef (not agent tooling) |
| 78 | GitHub search | `computational reproducibility` | 2026-12-01 | 1822 | XiantingWu/VeriRepro, reprozip |
| 79 | GitHub search | `manuscript markdown` | 2026-12-01 | 319 | manubot/manubot, manubot/rootstock |
| 80 | GitHub search | `experiment journal agent` | 2026-12-01 | 39 | labrat; agentic-research-template (tiny); no credible agent experiment tracker |
| 81 | GitHub search | `frontmatter validation` | 2026-12-01 | 128 | remark-lint-frontmatter-schema, schematter, mdvs |
| 82 | GitHub search | `code completeness checklist` | 2026-12-01 | 56 | noise only (spam/political repos) |
| 83 | GitHub search | `core-bench reproducibility` | 2026-12-01 | 3 | CORE-Bench code repository NOT located by generic search; paper id only |
| 84 | GitHub search | `releasing research code` | 2026-12-01 | 311 | paperswithcode/releasing-research-code (ML Code Completeness Checklist) |
| 85 | GitHub search | `showyourwork` | 2026-12-01 | 118 | showyourwork/showyourwork |
| 86 | GitHub search | `prometheus evaluation rubric` | 2026-12-01 | 3 | prometheus-eval family |
| 87 | GitHub search | `rubric based evaluation llm` | 2026-12-01 | 192 | paper-instruments/rubric, delip/autorubric (not verified further) |
| 88 | GitHub search | `paper reviewer rubric` | 2026-12-01 | 3 | nothing credible |
| 89 | Papers-with-Code style listing | root URL of the former listing site (HTTP HEAD) | 2026-12-01 | n/a | Not available: the site now redirects (302) to a third-party trending-papers page. Not used; awesome-lists served this role instead |
| 90 | gh api verification pass | 40 repositories: `repos/R`, `commits/BRANCH`, `git/trees/SHA?recursive=1`, LICENSE files, 2+ content files each | 2026-12-01/02 | 40 | All trees untruncated. Results in section 3 |

Compliance note: query 21 contained a code-hosting platform name ("github action"). Queries 83 (`core-bench`), 85 (`showyourwork`) and 86 (`prometheus`) used project names, and row 89 requested the root URL of a named listing site. These were slips against the privacy rule's generic-terms requirement; none carried personal, user or company data, and none was repeated. Owner/repo paths in `gh api` calls are unavoidable for verification, as the protocol itself prescribes.

## 3. Longlist (verified)

Method per row: `gh api repos/R` for metadata; head SHA from `repos/R/commits/DEFAULT_BRANCH`; full recursive tree (none truncated); every LICENSE/COPYING file in the tree listed and the top-level one read; at least two content files opened at the pinned SHA (paths marked "(listed)" were only seen in the tree; every row except #39 has two or more opened files, the second opened on 2026-12-02 for 16 rows). "Last push" is GitHub `pushed_at`. Stars as of 2026-12-01. Owner type: Org = GitHub organisation, User = personal account (institution noted where the LICENSE or README states it). Descriptions are my own words. Licence column is from the LICENSE file read, not the badge.

Skill codes: R = Read, I = Implement, W = Write, J = Judge, C = Contribute.

| # | Repository | Owner type | Skills | Licence (from file) | Last push | Stars | Head SHA | One-line description | Verified paths (opened) | Depth |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Technion-Kishony-lab/data-to-paper | Org (lab named in LICENSE) | I, W, J | MIT (LICENSE) | 2025-07-19 | 836 | 81df14c4b9600466e645c3b2b336cc54daa3df3a | Step-wise data-to-paper pipeline where every section is drafted by a writer conversation and critiqued by a paired reviewer conversation, with traceability back to code and data | src/data_to_paper/research_types/hypothesis_testing/writing_steps.py; .../reviewing_steps.py | Deep read: best example of embedded writer/reviewer loop with a termination phrase |
| 2 | manubot/rootstock | Org | W, C | CC-BY-4.0 (LICENSE.md) + CC0 (LICENSE-CC0.md) | 2026-01-18 | 482 | f44f9bbe35441a8acd51a5898e6e739acaf54c1c | Template repository for a Markdown manuscript built by CI, with an AI-revision workflow that opens revisions per section | ci/ai-revision-prompts.yaml; .github/workflows/ai-revision.yaml; .github/workflows/manubot.yaml (listed) | Deep read: manuscript-as-git-repo with CI build is exactly the Contribute pattern |
| 3 | poldrack/ai-peer-review | User (affiliation not verified) | J | MIT (LICENSE) | 2026-07-05 | 160 | 9c474f7573d537b4cf65345ffebadcc47c7a3519 | Sends one paper to several model families, then writes a meta-review with a machine-readable table of concerns | src/ai_peer_review/review.py; src/ai_peer_review/utils/config.py (review + metareview prompts) | Deep read: multi-reviewer plus meta-review aggregation with JSON concerns table |
| 4 | prometheus-eval/prometheus-eval | Org (task README author has a university email) | J | Apache-2.0 (LICENSE; train/LICENSE also present) | 2025-04-25 | 1125 | dcfb44272d5d0414832f5dbb8c2a05ebc2614234 | Rubric-conditioned judge prompts in absolute (1-5 with reference answer) and pairwise modes | libs/prometheus-eval/prometheus_eval/prompts.py; BiGGen-Bench/tasks/refinement/llm_judge_absolute/README.md | Deep read: canonical score-rubric prompt format for a configurable scorecard |
| 5 | Just-Curieous/Curie | Org | I, J | Apache-2.0 (LICENSE); benchmark/exp_bench/LICENSE is MIT | 2026-12-01 | 373 | db1b1f56159b591515f77e03c55bf473d5c1c201 | Experimentation agent with a supervisor, workers and a verifier that checks workflows produce real rather than mocked results | curie/prompts/llm-verifier.txt; curie/prompts/clarification.txt; benchmark/exp_bench/evaluation/prompts/eval_judge_prompt.txt | Deep read: rigor/anti-fabrication verifier prompt for Implement |
| 6 | wanshuiyin/Anti-Autoresearch | User | J | MIT (LICENSE) | 2026-12-01 | 183 | af7f6d24372ba8be93d2c535d45145e649697e92 | Reviewer-side integrity audit skills for AI-generated papers, with JSON schemas for claims, findings and reports | schemas/finding.schema.json; skills/citation-forensics/SKILL.md; schemas/claims.schema.json (listed) | Deep read: finding schema requires evidence for major/critical flags |
| 7 | chrisyangsong/citegate | User | J, C | MIT (LICENSE) | 2026-08-30 | 101 | 94cc0a02a63a11154664c88b25923cbd0dc7c028 | CLI and CI action that fails a build when BibTeX entries cannot be matched in open bibliographic indexes or are retracted | action.yml; README.md; src/citegate/core.py (listed) | Deep read: drop-in citation CI gate |
| 8 | Orchestra-Research/AI-Research-SKILLs | Org | R, I, W, J | MIT (LICENSE; skills carry `license: MIT` frontmatter) | 2026-10-11 | 14954 | 773a52944ba4747a18bd4ae9ade53fff041adcbc | Large skill library for ML research, incl. paper writing with venue checklists and an "agent-native research artifact" set with a rigor reviewer | 0-autoresearch-skill/SKILL.md; 20-ml-paper-writing/ml-paper-writing/references/checklists.md; 22-agent-native-research-artifact/rigor-reviewer/references/review-dimensions.md (listed) | Deep read of 20-, 21-, 22- folders only; note a folder named after a vendor's docs (third-party content, licence unclear) |
| 9 | msimchowitz/writing-skills | User (affiliation not verified) | R, W | MIT (LICENSE; two sub-skills carry their own MIT LICENSE) | 2026-07-26 | 70 | 214981fe02326f27b0fc8790d00eb4b731607073 | Writing skills including a source-grounded literature-review skill with a review plan and claim-evidence matrix | for-agents/literature-review/SKILL.md; for-agents/literature-review/assets/claim-evidence-matrix.csv | Deep read: compact, well-scoped lit-review contract |
| 10 | UKPLab/scicoqa | Org | I, J | Apache-2.0 (LICENSE); data/LICENSE is CC-BY-4.0 | 2026-09-30 | 7 | 463162906459be508ed4a2294fcaede9fa072036 | Benchmark and prompts for detecting mismatches between a paper and its code | config/prompts.yaml (discrepancy generation, verification, evaluation prompts); scicoqa/core/prompt.py (loader) | Deep read: paper-vs-code discrepancy prompts are directly reusable in Judge |
| 11 | XiantingWu/VeriRepro | User | I, J | Apache-2.0 (LICENSE) | 2026-11-22 | 194 | f38d804a2e93d4f750932b702e287bd69132a7b6 | Paper-claim to evidence reproduction tool with a versioned manifest and PASS/FAIL/PARTIAL evidence states | docs/SCHEMAS.md; README.md | Deep read: manifest schema (metrics with tolerances) for Implement evidence. `reproagent` is its own earlier package name per its CHANGELOG; not a GitHub fork (fork=false); no link to the covered kernel-14/ReproAgent found |
| 12 | allenai/ai2-scholarqa-lib | Org | R | Apache-2.0 (LICENSE) | 2026-11-16 | 291 | 19e6827ba9e7fe05068624d0851f38cd74ff5efc | Multi-step scholarly QA prompts: step 1 quote extraction per paper, step 2 quote clustering into report sections | api/scholarqa/llms/prompts.py (step 1 and step 2 prompt names seen); api/scholarqa/table_generation/prompts.py | Deep read: exact-quote extraction prompt is a good grounding pattern |
| 13 | wanshuiyin/Auto-claude-code-research-in-sleep | User | R, I, W, J | MIT (LICENSE) | 2026-12-01 | 20244 | 0c9813cb6ee892a946e00446a95eb37c487d48dd | Markdown-only research skill suite with cross-model review loops and claim, citation and experiment audits | skills/auto-review-loop/SKILL.md; .github/agents/aris-reviewer-claude.agent.md; skills list incl. paper-claim-audit, citation-audit, experiment-audit | Deep read (next tier): very broad; many skills tied to specific external tools |
| 14 | LitLLM/LitLLM | Org | R | Apache-2.0 (LICENSE); skill/LICENSE is MIT | 2026-05-07 | 54 | cda7af755aabd6e0c4f6229d606ff12c3cf97fab | Related-work generation and citation ranking, packaged as a standalone agent skill | skill/SKILL.md; skill/litllm/prompts.py | Skim: good Read/related-work skill shape |
| 15 | fcakyon/labrat | User | I, W, J | MIT (LICENSE) | 2026-11-30 | 494 | d83dd28b049703108b5a14e98261eb6f8da79ea5 | PhD research plugin: reproduce, experiment design, paper write, paper check (numbers, code vs paper, citations) | plugin/skills/paper-check/SKILL.md; plugin/skills/reproduce/SKILL.md | Skim: paper-check is a good pre-submission checklist |
| 16 | Spark-To-Paper-Skills/paperjury | Org | J | MIT (LICENSE) | 2026-08-14 | 1243 | 53c75e86285dc5b38e8d60c6eb0b0adaf4838250 | Pre-submission review panel skill with reviewer personas and a JSON issue ledger | references/reviewer-personas.md; references/ledger-schema.md | Skim: ledger-as-JSON-source-of-truth design |
| 17 | claesbackman/AI-research-feedback | User (affiliation not verified) | J | MIT (LICENSE) | 2026-11-23 | 595 | a64e0db1b794375299b4c38874c1c9f6369a48d7 | Referee-report skills (paper, code, grant, pre-analysis plan) with parallel reviewers and a verification pass | Skills/review-paper/SKILL.md; Skills/review-paper-code/SKILL.md | Skim: economics-specific but the verify-then-report pattern generalises |
| 18 | metauto-ai/agent-as-a-judge | Org | J | MIT (LICENSE) | 2026-03-28 | 851 | 43c2fa7b84ef0c1522e8250576e6798bace29dd0 | Agent judge that gathers evidence from a project and rules each requirement satisfied/unsatisfied | agent_as_a_judge/module/prompt/prompt_judge.py; agent_as_a_judge/module/prompt/prompt_planning.py | Skim: per-criterion binary verdict with evidence, fits Judge on code artefacts |
| 19 | yukyunglee/CheckEval | User (EMNLP 2025 per repo description) | J | MIT (LICENSE) | 2025-09-20 | 9 | 37ed10cbe88cd1161a9ded67acfbbfb713f33e7e | Checklist-based judge: aspects decomposed into yes/no sub-questions | prompt/summeval_questions/coherence_seed.yaml; prompt/geval_prompt/geval_summeval.yaml | Skim: checklist decomposition improves judge reliability |
| 20 | confident-ai/deepeval | Org (company) | J | Apache-2.0 (LICENSE.md; per-skill LICENSE files under skills/) | 2026-12-01 | 19797 | 70a5f8dd45b5eadd6be5e3b9da74a60d58fe017b | LLM evaluation framework whose agent skill mentions pytest eval suites and a `deepeval test run` command, usable as a CI gate | skills/deepeval/SKILL.md; deepeval/metrics/g_eval/g_eval.py (GEval metric class) | Skim: CI-gate mechanics; overlaps promptfoo (covered) |
| 21 | allenai/asta-bench | Org | R, J | Apache-2.0 (LICENSE) | 2026-11-10 | 145 | b0f436711e052cec1f216c296e804c70e4ec529b | Benchmark suite for scientific research agents; includes rubric-scored scholarly QA | astabench/evals/sqa/rubric.py (per-criterion 0-2 judge prompt at lines 175-177); astabench/evals/arxivdigestables/prompts.py | Skim: rubric-criterion judge prompt |
| 22 | ChicagoHAI/NeuriCo | Org (description says a human+AI lab) | I, W | Apache-2.0 (LICENSE; services/paper-finder/LICENSE also Apache) | 2026-11-27 | 164 | 1f7a5d7505cf74e4b254262f6a6c4e99f925ceb6 | Idea-to-paper research agent with a structured idea schema and role prompt templates | ideas/schema.yaml; clawskill/SKILL.md; templates/agents/ (paper_writer, proposal_reviewer, eval_verifier listed) | Skim: idea spec schema is reusable |
| 23 | HKUDS/DeepCode | Org (university lab named in LICENSE) | I | MIT (LICENSE); bundled skills under core/skills/builtin/ carry own LICENSE.txt (Apache-2.0 for review-agent) | 2026-11-30 | 16887 | d240d4acd00b3d3bef360629287c50e0f555603a | Paper-to-code multi-agent system: algorithm and concept analysis, planning, implementation | prompts/code_prompts.py (PAPER_ALGORITHM_ANALYSIS_PROMPT, CODE_PLANNING_PROMPT etc.); core/application/goal_prompts/continuation.md | Skim: overlaps Paper2Code (covered); prompts are mixed language |
| 24 | microsoft/RD-Agent | Org (company) | I | MIT (LICENSE) | 2026-10-21 | 15563 | 484776c211e4fbbeef03e0ec00d6bbee7362a4f4 | Hypothesis-experiment-feedback loop for data science and quant R&D | rdagent/app/qlib_rd_loop/prompts.yaml; rdagent/scenarios/data_science/proposal/exp_gen/prompts.yaml | Skim: hypothesis/feedback prompt structure; heavy runtime |
| 25 | K-Dense-AI/claude-scientific-writer | Org (company) | W, J | MIT (LICENSE); docx/pdf/pptx/xlsx skills carry Apache-2.0 LICENSE.txt | 2026-11-11 | 2618 | 9820740d252800ecf0b8fc066ffb5bf9659f4a51 | Scientific writing agent with skills for citation management, peer review, venue templates | .claude/skills/citation-management/assets/citation_checklist.md; .claude/skills/peer-review/SKILL.md | Skim only: sibling of covered scientific-agent-skills, likely overlap |
| 26 | Master-cai/Research-Paper-Writing-Skills | User | W, J | MIT (LICENSE) | 2026-06-23 | 8716 | 77e7c2c1ba06f7d71844873147665437a03aac1b | ML paper writing skill with section templates and an adversarial self-review checklist | research-paper-writing/SKILL.md; research-paper-writing/references/paper-review.md | Skim: claim-must-have-evidence rule |
| 27 | labarba/sciwrite | User (affiliation not verified) | W, J | CC-BY-4.0 (LICENSE, content) + BSD-3-Clause (LICENSE-CODE) | 2026-11-07 | 1185 | 5b2ef3bb4477d69c61e0480359894ac04136bb32 | Writing-review skill for scientific prose (clutter, verbs, consistency of terms and numbers) | skills/sciwrite/SKILL.md; .github/workflows/validate.yml (SPDX BSD-3-Clause header) | Skim: usable with attribution; API showed NOASSERTION only because of dual files |
| 28 | showyourwork/showyourwork | Org | C, I | MIT (LICENSE) | 2026-11-23 | 666 | b1c274b351852c21db3fc8bfff0132b330f7b1a8 | Reproducible article workflow whose project template includes a CI job that builds the article PDF on pull requests | cookiecutter template .github/workflows/build-pull-request.yml; README.md | Skim: PR-build pattern for Contribute |
| 29 | HenriquesLab/rxiv-maker | Org (laboratory named in LICENSE) | W, C | MIT (LICENSE) | 2026-10-28 | 45 | fc7240e845db76a6f5256e84a8691400f5bb0b9d | Markdown-to-preprint PDF framework with a validation command and framework | README.md; src/rxiv_maker/core/validation_framework.py | Skim: machine-checkable Markdown manuscript validation |
| 30 | misc0110/Paper-Linter | User | J | MIT (LICENSE) | 2026-08-26 | 35 | 87050b963201d941f405e6684d540e19b36efdcb | Single-script LaTeX linter for common paper mistakes with include/exclude rule switches | README.md; paperlint.py (193 rule/def lines counted) | Skim: deterministic pre-judge checks |
| 31 | yuchenlin/rebiber | User (affiliation not verified) | W, J | MIT (LICENSE) | 2026-11-30 | 3043 | b917e36ec94084a84025eb06781b5aac96d1cedd | Replaces preprint BibTeX entries with official venue records | README.md; .github/workflows/update-conferences.yml (scheduled job) | Skim: bibliography normalisation step |
| 32 | ropensci/dev_guide | Org (non-profit) | J, C | CC-BY-SA-4.0 (LICENSE) | 2026-12-01 | 167 | beadd51d2913cc8284793ca1e01ca8a54e8c3be2 | Open software peer-review guide with reviewer, editor and approval templates | reviewtemplate.Rmd; softwarereview_editor.Rmd | Skim: share-alike licence, ideas only for internal use |
| 33 | JulianCataldo/remark-lint-frontmatter-schema | User | C | ISC (LICENSE) | 2024-09-21 | 81 | 5e2e246ae4c08d7939b829233f1713970d66e55c | Lint rule validating Markdown frontmatter against JSON Schema | demo/content/creative-work.schema.yaml; README.md | Skim: content-repo frontmatter gate; stale since 2024 |
| 34 | paperswithcode/releasing-research-code | Org | I, C | MIT (LICENSE) | 2023-05-19 | 2972 | a5b2c85490435108e306d38c64a0d2a558f110e6 | Five-item ML Code Completeness Checklist and README template adopted by a major ML venue | README.md; templates/README.md | Skim: stable reproducibility checklist; unmaintained but complete |
| 35 | scicode-bench/SciCode | Org | I | Apache-2.0 (LICENSE) | 2026-11-23 | 246 | e3158ea011d4235245a547460d3688d7ccbf9900 | Scientific coding benchmark with step-decomposed problem templates | eval/data/multistep_template.txt; eval/data/background_comment_template.txt | Skip for reuse, cite as benchmark |
| 36 | WILLOSCAR/research-units-pipeline-skills | User | R, W | NONE: no LICENSE file in tree | 2026-10-05 | 521 | c92912a58ff7e243df7be49122046b9af66ac4ed | Survey-writing pipeline as skills that declare inputs/outputs, with a contract auditor | .codex/skills/artifact-contract-auditor/SKILL.md; .codex/skills/argument-selfloop/SKILL.md | Reference only (no licence): unit-contract design idea is strong |
| 37 | AutoSurveys/AutoSurvey | Org | R, W | NONE: no LICENSE file | 2025-02-07 | 481 | 5e8f389f3d51b29bad16dc6ae75db3e8a45a3b65 | Survey generation: outline, section writing, citation check prompts | src/prompt.py (CHECK_CITATION_PROMPT etc.); src/agents/judge.py | Reference only (no licence) |
| 38 | InternScience/SurveyForge | Org (ACL 2025 per README) | R, W | NONE: no LICENSE file | 2025-08-27 | 334 | 9114a0b7895a0f7eb614938d9bc0c956cf25245b | Survey generation with outline heuristics and memory | code/src/prompt.py; README.md (paper arXiv:2503.04629) | Reference only (no licence) |
| 39 | maxidl/openreviewer | User | J | NONE: no LICENSE file | 2025-06-21 | 18 | 31798b43b5fc7a20b28e38821a6684fa0e8ca3f8 | Fine-tuned reviewer model plus dataset tooling | tree only (llm_training/, openreview_dataset_creation/) | Skip: needs model training, no licence |
| 40 | google-deepmind/science-skills | Org | R | Apache-2.0 (LICENSE); SKILL_LICENSES.md adds data-source terms per skill | 2026-11-10 | 3564 | 370f8f33e5bb27dffe8289ea9bdec436686613ce | Skills for querying scientific databases and literature indexes | skills/literature_search_openalex/SKILL.md; skills/clinical_trials_database/SKILL.md; SKILL_LICENSES.md | Skim: only the literature_search_* skills are relevant; mostly bio databases |

Also seen but not verified beyond metadata (leads for a later pass): Future-House/robin (Apache-2.0), allenai/discoverybench (licence NOASSERTION), DAMO-NLP-SG/CoI-Agent (Apache-2.0), JinheonBaek/ResearchAgent (no licence), snap-stanford/MLAgentBench (MIT, stale 2024), ulab-uiuc/research-town (Apache-2.0), tsinghua-fib-lab/AutoSOTA (MIT), PaperDebugger/paperdebugger (AGPL-3.0, restrictive), deep-diver/paper-reviewer (Apache-2.0), Galaxy-Dawn/claude-scholar (MIT), pedrohcgs/claude-code-my-workflow (MIT), flonat/flonat-research (MIT), hanlulong/econ-writing-skill (MIT), aiming-lab/AutoResearchClaw (MIT), Human-Agent-Society/CORAL (Apache-2.0), WecoAI/aideml (MIT), greenelab/deep-review (NOASSERTION), O0000-code/awesome-academic-skills (CC0 index).

## 4. Top 12 for a deeper read

Ranking weights: direct fit to a skill's extractable prompt/rubric/schema, owner credibility, permissive licence, maintenance. Seven of the twelve are organisation-owned; affiliations of personal accounts were not verified.

1. **Technion-Kishony-lab/data-to-paper (MIT).** The most complete example found in this search of a Write skill with an embedded evaluator. In `src/data_to_paper/research_types/hypothesis_testing/writing_steps.py` a section-writer conversation drafts one LaTeX section for a target journal from named background products, and stops when the reviewer returns a fixed termination phrase (line 108). `reviewing_steps.py` defines reviewer conversations that must only suggest changes supported by available data (lines 26-30). Reusable: the writer/reviewer pairing, the "background products" pattern that keeps each step context-limited, and the termination phrase as a bounded loop exit. Stale since mid-2025.
2. **manubot/rootstock (CC-BY-4.0, CC0).** Contribute plus Write in one repository. A Markdown manuscript lives in git with a `manubot.yaml` build workflow (not opened, so trigger conditions not verified), and `.github/workflows/ai-revision.yaml` revises sections on demand using per-section prompts in `ci/ai-revision-prompts.yaml` (abstract, introduction, results...). Reusable: the repository layout, the CI build-and-preview design, and the per-section revision prompt file as a schema. CC-BY needs attribution.
3. **poldrack/ai-peer-review (MIT).** Judge. `src/ai_peer_review/utils/config.py` holds a review prompt and a meta-review prompt (lines 48-78) that asks for common and divergent points and a JSON block of concerns with anonymised reviewer labels. Reusable: multi-model panel plus meta-review aggregation with machine-readable output, the shape a CI scorecard needs.
4. **prometheus-eval/prometheus-eval (Apache-2.0).** Judge. `libs/prometheus-eval/prometheus_eval/prompts.py` defines absolute grading (feedback then integer 1-5 against a score rubric and reference answer, fixed `[RESULT]` output token) and relative grading. Reusable: the rubric slot format and parseable output contract for configurable metrics and thresholds.
5. **Just-Curieous/Curie (Apache-2.0).** Implement. `curie/prompts/llm-verifier.txt` instructs a verifier to trace all scripts an experiment calls and check for hard-coded, simulated or placeholder data; `curie/prompts/clarification.txt` asks about baselines, constraints and metrics before work starts; `benchmark/exp_bench/evaluation/prompts/eval_judge_prompt.txt` grades experimental design against ground truth. Reusable: anti-fabrication verification for "produces a real result".
6. **wanshuiyin/Anti-Autoresearch (MIT).** Judge. Integrity-audit skills (for example `skills/citation-forensics/SKILL.md`) plus JSON Schemas in `schemas/` for claims, findings, artifact manifests and reports. `finding.schema.json` states that critical or major findings must carry evidence. Reusable: the schemas directly as the Judge scorecard's evidence model.
7. **chrisyangsong/citegate (MIT).** Judge/Contribute. `action.yml` is a ready CI action that fails a build on unresolvable or retracted BibTeX entries, with a pre-commit hook (`.pre-commit-hooks.yaml`). Reusable as a deterministic gate that runs before the LLM judge. Individual owner, small.
8. **Orchestra-Research/AI-Research-SKILLs (MIT).** Write/Judge. `20-ml-paper-writing/ml-paper-writing/references/` has venue checklists, a citation workflow and reviewer guidelines; `22-agent-native-research-artifact/` has a research-artifact schema (`compiler/references/ara-schema.md`), provenance tags and a rigor-reviewer with review dimensions. Reusable: checklists and the artifact/provenance schema. Risk: a top-level folder is named after a vendor's official docs; it was not opened, so whether it holds third-party text outside the MIT grant is not verified.
9. **msimchowitz/writing-skills (MIT).** Read/Write. `for-agents/literature-review/SKILL.md` builds a review from a traceable evidence base, forbids inventing papers or numbers, and starts by filling `assets/review-plan.md`; `assets/claim-evidence-matrix.csv` has columns claim_id, section, claim, source_ids, evidence_location, status. Reusable: the claim-evidence matrix as the shared evidence format between Read, Write and Judge.
10. **UKPLab/scicoqa (Apache-2.0).** Judge/Implement. `config/prompts.yaml` holds prompts for classifying, verifying, generating and evaluating paper-code discrepancies, with a strict definition of a concrete discrepancy. Reusable: a "does the code match the write-up" check in Judge. Very new and few stars, but a university NLP lab.
11. **XiantingWu/VeriRepro (Apache-2.0).** Implement/Judge. `docs/SCHEMAS.md` documents a versioned `verirepro.yaml` manifest (experiment command, datasets, checksummed artifacts, paper metrics with tolerances, figure/table comparisons) and a `report.json` with PASS/FAIL/PARTIAL evidence states. Reusable: the manifest as the evidence contract the Contribute skill validates. Public beta, individual owner.
12. **allenai/ai2-scholarqa-lib (Apache-2.0).** Read. `api/scholarqa/llms/prompts.py` starts with an exact-quote extraction prompt (step 1) that must keep inline citations and output "None" when the paper does not answer; step 2 prompt names (CLUSTER_PROMPT_DIRECTIVE, SYSTEM_PROMPT_QUOTE_CLUSTER) show quotes are then clustered into report sections (bodies not read). Reusable: quote-first grounding for the Read skill and for literature review.

Next tier (deep read if time allows): wanshuiyin/Auto-claude-code-research-in-sleep (MIT, `skills/auto-review-loop`, `paper-claim-audit`, `experiment-audit`), LitLLM/LitLLM (Apache-2.0 skill), fcakyon/labrat `paper-check`, Spark-To-Paper-Skills/paperjury ledger schema, showyourwork PR build.

## 5. Survey and benchmark papers mapping the field

All ids, titles, first authors and dates below were returned by the arXiv API on 2026-12-01 (search queries 59-72). Only the first author and the count of further authors ("+N") were recorded. Abstracts were NOT read: a later `id_list` call to fetch abstracts on 2026-12-02 returned HTTP 403 (rate limit), so the one-line notes describe scope from the title only and must be checked against the abstracts before the review cites them. Venue is given only where a repository stated it.

Surveys:
- A Survey of AI Scientists - Guiyao Tie +2 - arXiv:2510.23045 (2025-10) - https://arxiv.org/abs/2510.23045 - general survey of AI-scientist systems (from title).
- Autonomous Research Agents: A Survey of AI Scientists and the Verification Gap - Tianyu Ding +3 - arXiv:2608.05179 (2026-06) - https://arxiv.org/abs/2608.05179 - title names verification as the gap, the closest framing to the Judge skill.
- AI for Auto-Research: Roadmap & User Guide - Lingdong Kong +19 - arXiv:2605.18661 (2026-05) - https://arxiv.org/abs/2605.18661 - its companion list (worldbench/awesome-ai-auto-research README, read) organises the lifecycle into eight stages in four phases: creation, writing, validation, dissemination.
- From Automation to Autonomy: A Survey on Large Language Models in Scientific Discovery - Tianshi Zheng +6 - arXiv:2505.13259 (2025-05; EMNLP 2025 per the HKUST-KnowComp list description) - https://arxiv.org/abs/2505.13259.
- Agentic AI for Scientific Discovery: A Survey of Progress, Challenges, and Future Directions - Mourad Gridach +4 - arXiv:2503.08979 (2025-03) - https://arxiv.org/abs/2503.08979.
- From AI for Science to Agentic Science: A Survey on Autonomous Scientific Discovery - Jiaqi Wei +26 - arXiv:2508.14111 (2025-08) - https://arxiv.org/abs/2508.14111.
- LLM4SR: A Survey on Large Language Models for Scientific Research - Ziming Luo +4 - arXiv:2501.04306 (2025-01) - https://arxiv.org/abs/2501.04306.
- Transforming Science with Large Language Models: A Survey on AI-assisted Scientific Discovery, Experimentation, Content Generation [title truncated in my output; full title not verified] - Steffen Eger +13 - arXiv:2502.05151 (2025-02) - https://arxiv.org/abs/2502.05151.
- Can AI Be a Good Peer Reviewer? A Survey of Peer Review Process, Evaluation, and the Future - Sihong Wu +7 - arXiv:2604.27924 (2026-04) - https://arxiv.org/abs/2604.27924 - the main prior survey for the Judge skill by title.
- A Survey on LLM-as-a-Judge - Jiawei Gu +15 - arXiv:2411.15594 (2024-11) - https://arxiv.org/abs/2411.15594.
- Deep Research: A Systematic Survey - Zhengliang Shi +25 - arXiv:2512.02038 (2025-11) - https://arxiv.org/abs/2512.02038.
- Deep Research: A Survey of Autonomous Research Agents - Wenlin Zhang +7 - arXiv:2508.12752 (2025-08) - https://arxiv.org/abs/2508.12752.
- A Comprehensive Survey of Deep Research: Systems, Methodologies, and Applications - Renjun Xu +1 - arXiv:2506.12594 (2025-06) - https://arxiv.org/abs/2506.12594.
- Stop DDoS Attacking the Research Community with AI-Generated Survey Papers - Jianghao Lin +5 - arXiv:2510.09686 (2025-10) - https://arxiv.org/abs/2510.09686 - critical position on AI-generated surveys (from title).

Benchmarks:
- PaperBench: Evaluating AI's Ability to Replicate AI Research - Giulio Starace +12 - arXiv:2504.01848 - https://arxiv.org/abs/2504.01848 (code in covered openai/frontier-evals per seed lead; not checked here).
- CORE-Bench: Fostering the Credibility of Published Research Through a Computational Reproducibility Agent Benchmark - Zachary S. Siegel +4 - arXiv:2409.11363 - https://arxiv.org/abs/2409.11363 (code repository not located by generic search).
- MLE-bench: Evaluating Machine Learning Agents on Machine Learning Engineering - Jun Shern Chan +11 - arXiv:2410.07095 - https://arxiv.org/abs/2410.07095.
- SciReplicate-Bench: Benchmarking LLMs in Agent-driven Algorithmic Reproduction from Research Papers - Yanzheng Xiang +4 - arXiv:2504.00255 - https://arxiv.org/abs/2504.00255.
- ReportBench: Evaluating Deep Research Agents via Academic Survey Tasks - Minghao Li +4 - arXiv:2508.15804 - https://arxiv.org/abs/2508.15804.
- ResearchEnvBench: Benchmarking Agents on Environment Synthesis for Research Code Execution - Yubang Wang +9 - arXiv:2603.06739 - https://arxiv.org/abs/2603.06739.
- RECODE-H: A Benchmark for Research Code Development with Interactive Human Feedback - Chunyu Miao +30 - arXiv:2510.06186 - https://arxiv.org/abs/2510.06186.
- ReviewAgents: Bridging the Gap Between Human and AI-Generated Paper Reviews - Xian Gao +5 - arXiv:2503.08506 - https://arxiv.org/abs/2503.08506.
- SurveyForge (ACL 2025 per its README) - arXiv:2503.04629 - https://arxiv.org/abs/2503.04629 - id read from the repository README only; title and authors not checked on arXiv.

Not verified: the survey behind tsinghua-fib-lab/Awesome-AI-Scientists (the arXiv id in its README, 2411.14499, resolves to an unrelated world-models survey).

## 6. Coverage statement

- **Read: moderately served.** Good grounded-retrieval prompts exist (ai2-scholarqa-lib quote extraction, LitLLM related-work ranking, msimchowitz literature-review contract) and survey generators exist but mostly without licences (AutoSurvey, SurveyForge, research-units-pipeline-skills). Gap: nothing found explains a paper *in the context of the user's own codebase*; every tool reads papers in isolation.
- **Implement: moderately served for ML reproduction, weak for "apply to my data".** Paper-to-code (DeepCode, covered Paper2Code), rigor verification (Curie), and evidence manifests (VeriRepro) are strong. Gap: no tool adapts a paper's method to an existing user repository and dataset; all assume a clean reproduction target.
- **Write: well served for prompts and checklists** (data-to-paper loop, Orchestra checklists, sciwrite, Master-cai, manubot revision prompts). Gap: few have an explicit bounded revise-until-threshold loop tied to a numeric score; data-to-paper uses a termination phrase, others iterate open-endedly.
- **Judge: well served for review prompts, rubrics and schemas** (Prometheus rubric format, poldrack meta-review, Anti-Autoresearch schemas, CheckEval checklists, agent-as-a-judge, scicoqa). Deterministic gates exist for citations (citegate) and LaTeX (Paper-Linter). Gap: no repository found combines a clean-context LLM judge with per-contribution-type thresholds that block a merge in CI; generic eval frameworks (deepeval, covered promptfoo) give the mechanics but no research-writing rubric.
- **Contribute: weakest.** Manuscript-as-repo tooling (manubot, showyourwork, rxiv-maker) and frontmatter schema linting exist, plus the code-release checklist. Gap: nothing validates a write-up *and its evidence bundle* and submits it as a PR to a content repository feeding a static site; this is the clearest whitespace.
- **Cross-cutting gaps:** experiment tracking designed for agents (searches 25, 50, 80 found only general tools such as dvc/sacred/mlflow); a CORE-Bench-style reproducibility checker usable outside a benchmark harness; and licences: several of the most cited survey-writing repositories ship with no licence.

## 7. Excluded or dead-end items

- Ports or forks of protocol repositories, excluded as derivative: Imbad0202/academic-research-skills-codex, timpara/opencode-academic-research, ar9av/paperorchestra, sunjongos/paper-orchestra-for-claude-code, openai/preparedness (PaperBench now in covered frontier-evals), AlexWortega/ai-peer-review-skill (adapted from poldrack/ai-peer-review, which is listed instead).
- Huge skill aggregators with unclear provenance or licence (theneoai/awesome-skills, brycewang-stanford/Auto-Empirical-Research-Skills NOASSERTION, KalarisLabs/research-agent-skills NOASSERTION): not verified, risk of copied content.
- AI-text "humanizer" and prose-slop linters: out of scope for evidence-backed writing quality.
- PaperDebugger/paperdebugger: AGPL-3.0, restrictive; record only.
- maxidl/openreviewer: requires model fine-tuning, no licence.
- karpathy/autoresearch: no licence file reported by API, GPU training loop; out of scope.
- General LLM observability platforms (langfuse, opik, phoenix, mlflow): heavy infrastructure, not skill material.
- Papers-with-Code listing: no longer available as a listing (redirect).
