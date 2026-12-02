# Research-Workflow Plugin: Open-Source Reuse Analysis

## Scope

This analysis identifies open-source work that can be reused for an internal knowledge-sharing platform and Claude Code plugin. The plugin turns everyday AI work into evidence-backed written contributions—papers, technical reports, tutorials, and notes—published on a static site.

The five target skills are:

1. **Read** — explain papers, articles, and technical reports in the context of the user’s workflow and codebase; support literature review.
2. **Implement** — apply a paper’s idea to the user’s data, code, and workflow; run an experiment or analysis that produces a real result.
3. **Write** — turn results into a high-quality write-up, with an embedded evaluator and revision loop.
4. **Judge** — independently review a submitted contribution against configurable metrics; run in CI as a merge gate.
5. **Contribute** — validate and submit a contribution as a pull request to a content repository.

The repositories excluded because they were already known are:

- https://github.com/google-research/paper-orchestra
- https://github.com/HKUDS/AI-Researcher

## Verification note

This report is based on repository pages, README content, and search results inspected during the analysis. Where a repository’s file tree, license, commit history, or exact file contents could not be opened and verified, that limitation is stated explicitly. Do not treat unverified items as production-ready.

## Summary table

| Repository | Owner / group | Skills served | License | Last commit | Verdict |
|---|---|---|---|---|---|
| [PaperOrchestra](https://github.com/google-research/paper-orchestra) | Google Cloud AI Research | Read, Write, Judge | Apache-2.0 | Not verified from the available repository view; 8 commits total | **Adapt** — strongest source for writing-agent decomposition, literature synthesis, and automated raters |
| [AI-Researcher](https://github.com/HKUDS/AI-Researcher) | HKUDS | Read, Implement, Write | Not verified from the available repository view | Not verified from the available repository view; 36 commits total | **Reference only** — useful pipeline design, but heavy Docker/GPU/API assumptions |
| [Academic Research Skills](https://github.com/Imbad0202/academic-research-skills) | Imbad0202 | Read, Write, Judge, Contribute | **CC-BY-NC 4.0** | Not verified from the available repository view; 941 commits total | **Adapt with legal review** — excellent Claude Code-native prompts and rubrics, but non-commercial license |
| [paper-agent](https://github.com/MassEast/paper-agent) | MassEast | Read | MIT | Not verified from the available repository view; 44 commits total | **Adopt** — clean, model-agnostic prompt library for retrieval, screening, and paper Q&A |
| [paper-to-code skill](https://github.com/jurgendn/agent-skills/blob/main/skills/research-engineering/paper-to-code/SKILL.md) | jurgendn | Implement | Not verified | Not verified | **Adapt** — directly reusable skill specification for minimal paper reproduction |
| [artifact-evaluation checklist](https://github.com/ml-eda/artifact-evaluation/blob/main/checklist.md) | ml-eda | Judge, Contribute | Not verified | Published 2024-06-27 in search result | **Adapt** — practical artifact/reproducibility checklist for evidence packages |
| [docs-as-code](https://github.com/ytranhn/docs-as-code) | ytranhn | Contribute | Not verified | Published 2026-02-26 in search result | **Adapt** — frontmatter schema enforcement and structured Markdown publishing pattern |

## Skill 1: Read

### 1. paper-agent — adopt

**Repository:** https://github.com/MassEast/paper-agent

**What it does.** `paper-agent` is a self-hosted literature assistant that discovers candidates through arXiv and Semantic Scholar, screens them against a project-specific research interest, extracts summaries and relevance rationales, and supports full-text question answering. It is explicitly designed to work with any chat-completions-compatible endpoint, including self-hosted vLLM, Ollama, or llama.cpp servers.

**What to reuse.**

- `app/prompts.py` — the central, plain-text prompt library. It contains prompts for keyword extraction, quick and deep relevance screening, summaries, main contributions, institution extraction, featured-paper selection, and paper chat.
- The screening flow: quick relevance check, then full-text deep relevance check with a written “why it is relevant” rationale.
- The collection-calibration idea: selected papers from the user’s collection are supplied as concrete positive examples when judging relevance.

**Claude Code adaptation.** Convert the Flask service into a skill that takes a research question, local PDF/Markdown corpus, and optional internal-code context. Keep the prompt templates but replace the crawler and database with local retrieval. The prompts are directly portable because they are ordinary templates rather than provider-specific tool calls.

**Risks.** It is a small project—2 stars and 0 forks in the available view—so treat it as a prompt/workflow source rather than production infrastructure. The README says PDF downloads are restricted to an allowlist of open-access hosts, which is appropriate but means enterprise-internal documents need a separate ingestion path. The exact last-commit date was not visible in the material inspected.

### 2. PaperOrchestra — adapt

**Repository:** https://github.com/google-research/paper-orchestra

**What it does.** PaperOrchestra is a multi-agent framework that turns raw ideas and experiment logs into a LaTeX manuscript. Its agents cover outline generation, literature review, section writing, content refinement, and plotting; it also includes an `autoraters/` directory for automated evaluation.

**What to reuse.**

- `methods/` — core agent and pipeline execution logic.
- `templates/` — conference LaTeX templates and the extension pattern for an internal template.
- `autoraters/` — automated evaluation scripts, useful as a starting point for the embedded evaluator in **Write** and the independent reviewer in **Judge**.
- `utils/` — PDF handling and API-call utilities.

**Claude Code adaptation.** Extract the agent responsibilities and prompts rather than running the whole Python orchestration service. Replace Gemini/OpenAI/Vertex configuration with an internal Anthropic-compatible gateway, and replace external Semantic Scholar access with an approved enterprise bibliographic service where required.

**Risks.** Apache-2.0 is favorable. The repository is credible and highly visible—about 7,000 stars and 862 forks in the available view—but has only 8 commits, so assess maintenance and test coverage before adopting runtime code. Its dataset is not included in the repository.

### 3. Academic Research Skills — adapt, subject to license

**Repository:** https://github.com/Imbad0202/academic-research-skills

**What it does.** This is a Claude Code plugin containing research, writing, review, revision, and finalization skills. Its **Deep Research** skill provides a 13-agent research workflow with literature-review, fact-check, systematic-review, and paper-review modes; its **Academic Paper** skill provides a 12-agent writing pipeline with outline, revision, citation checking, and formatting modes.

**What to reuse.**

- `deep-research/` — research and literature-review skill definitions.
- `academic-paper/` — outline, drafting, revision, citation, disclosure, and format-conversion workflows.
- `academic-paper-reviewer/` — multi-perspective reviewer prompts and evidence-anchored rubrics.
- `shared/` — reusable patterns including ground-truth isolation, benchmark reporting, artifact reproducibility, and cross-model verification.
- `academic-pipeline/references/ai_research_failure_modes.md` — a seven-mode blocking checklist for research-integrity gates.

**Claude Code adaptation.** This is the closest structural match to the proposed plugin: it already uses Claude Code skills, commands, hooks, agents, and staged checkpoints. Its reviewer is designed as a read-only, criterion-bound panel, and its pipeline includes mandatory integrity gates at Stages 2.5 and 4.5.

**Risks.** **The license is CC-BY-NC 4.0**, which is non-commercial. For an internal bank platform this may be usable only after legal review; it is not a safe default for redistribution or commercial productization. The project itself states that its live reviews are `NOT_CALIBRATED`, and that its checks do not establish that experiments were actually performed or that results reproduce.

## Skill 2: Implement

### 1. paper-to-code skill — adapt

**Repository:** https://github.com/jurgendn/agent-skills/blob/main/skills/research-engineering/paper-to-code/SKILL.md

**What it does.** The `paper-to-code` skill is designed to reproduce a paper’s method in minimal, direct PyTorch when no official implementation exists, with the explicit goal of testing whether the method works as claimed.

**What to reuse.**

- `skills/research-engineering/paper-to-code/SKILL.md` — the skill specification, scope, and workflow.
- Its central framing: produce the smallest implementation that answers one question—“does the method work as the paper claims?”

**Claude Code adaptation.** This is already shaped as a Claude-style skill, so it is likely the best direct starting point for the **Implement** skill. Add enterprise constraints:

- Approved dependency registry.
- Data-access approval.
- Compute budget.
- Experiment manifest.
- Deterministic seeds.
- Required result-artifact directory.

**Risks.** The repository tree, license, maintainer credibility, maintenance status, and accompanying scripts could not be verified in the available material. Use it as a specification and prompt reference, not as trusted executable infrastructure, until those checks are completed.

### 2. AI-Researcher — reference only

**Repository:** https://github.com/HKUDS/AI-Researcher

**What it does.** AI-Researcher automates a research lifecycle: literature collection and filtering, idea generation, algorithm design, implementation, validation, result analysis, and manuscript creation. It supports reference-based ideation and includes benchmark tasks, Docker-based research environments, and a web interface.

**What to reuse.**

- `research_agent/` and `paper_agent/` — agent decomposition and workflow logic.
- `benchmark/` and `benchmark_collection/` — task definitions and evaluation structures.
- `examples/` — detailed prompt-style examples of translating a paper idea into implementation steps.

**Claude Code adaptation.** Do not adopt its Docker/GPU research environment as-is. Extract the task decomposition and validation loop, then bind it to the user’s repository, approved compute environment, and internal data controls.

**Risks.** The available README shows dependencies on Docker images, GPU configuration, OpenRouter/API tokens, and model-specific configuration. The license and latest commit date could not be verified from the material inspected. Its scope is much broader than a single implement skill, so it is better as design reference than as a component to lift.

### 3. PaperOrchestra — adapt

**Repository:** https://github.com/google-research/paper-orchestra

Although primarily a writing system, PaperOrchestra’s input contract is highly relevant to **Implement**: it accepts raw materials such as ideas and experimental logs and turns them into a manuscript. This implies a useful separation between experiment artifacts, evidence logs, figures, and prose.

**What to reuse.**

- `methods/` — agent pipeline structure.
- `autoraters/` — evaluation logic that can be repurposed to check whether an implementation produced the evidence needed for a write-up.
- `templates/` — a pattern for attaching venue or internal-report templates to generated outputs.

**Risks.** It does not appear to provide a general “apply paper method to arbitrary enterprise codebase” harness. Treat it as a writing-and-evaluation complement, not a complete implementation agent.

## Skill 3: Write

### 1. PaperOrchestra — adopt

**Repository:** https://github.com/google-research/paper-orchestra

**What it does.** PaperOrchestra is purpose-built for automated research-paper writing: it converts pre-writing materials into submission-ready LaTeX, including literature synthesis and generated visuals.

**What to reuse.**

- `methods/` — outline, literature-review, section-writing, refinement, and plotting agents.
- `templates/` — LaTeX template handling and the ability to add an internal template as a subfolder.
- `autoraters/` — automated evaluation for the revision loop.
- `paper_writing_cli.py` — the end-to-end orchestration entry point.

**Claude Code adaptation.** Retain the agent decomposition and evaluation loop, but replace the CLI with a Claude Code skill that operates on a contribution workspace. Use internal templates for technical reports, tutorials, and notes rather than conference LaTeX alone.

**Risks.** Apache-2.0 is suitable. The main limitations are external API assumptions, absent bundled datasets, and the fact that its output target is a conference paper rather than the broader set of enterprise contribution types required.

### 2. Academic Research Skills — adapt, subject to license

**Repository:** https://github.com/Imbad0202/academic-research-skills

**What it does.** Its `academic-paper` skill provides a 12-agent writing pipeline, including planning, drafting, revision coaching, citation conversion, LaTeX hardening, visualization, and AI-disclosure generation.

**What to reuse.**

- `academic-paper/` — the complete writing skill.
- `academic-paper/SKILL.md` and its mode definitions for full drafting, outline-only, revision, abstract-only, citation checking, and format conversion.
- `shared/` — provenance, benchmark-report, and reproducibility patterns.
- `docs/ARCHITECTURE.md` — the staged pipeline and quality-gate design.

**Claude Code adaptation.** This is the strongest source of Claude Code-native writing prompts and revision-loop structure. Replace its academic-paper assumptions with the contribution taxonomy: original paper, technical report, tutorial, and note.

**Risks.** CC-BY-NC 4.0 is the central blocker. Also, the project explicitly says its integrity checks do not prove that procedures occurred or that results reproduce; the platform will need stronger artifact and execution evidence.

### 3. paper-agent — adapt

**Repository:** https://github.com/MassEast/paper-agent

**What it does.** Although positioned as a literature tool, its prompt set includes neutral summaries and main-contribution extraction, which are useful inputs to a grounded first draft.

**What to reuse.**

- `app/prompts.py` — `SUMMARY_WITH_FULL_CONTENT`, `MAIN_CONTRIBUTIONS`, and `PAPER_CHAT_SYSTEM` templates.

**Claude Code adaptation.** Use these as evidence-extraction prompts feeding the **Write** skill, rather than as the writer itself.

**Risks.** MIT license is favorable, but the project is very small and primarily oriented to external literature rather than enterprise result write-ups.

## Skill 4: Judge

### 1. Academic Research Skills — adapt, subject to license

**Repository:** https://github.com/Imbad0202/academic-research-skills

**What it does.** Its reviewer uses a seven-agent, multi-perspective panel: a journal-fit reviewer, three dynamic reviewers, and a devil’s advocate. It produces criterion-bound, evidence-anchored narrative judgments and supports re-review, methodology-focused review, and calibration modes.

**What to reuse.**

- `academic-paper-reviewer/` — reviewer personas, review workflow, rubric structure, and re-review logic.
- `academic-pipeline/references/ai_research_failure_modes.md` — the seven-mode blocking checklist.
- `shared/benchmark_report_pattern.md` — schema and lint ideas for honest benchmark comparisons.
- `shared/artifact_reproducibility_pattern.md` — a starting model for reproducibility metadata.
- `plugin-evals-citation-check/` — citation-verification evaluation assets.

**Claude Code adaptation.** Build the Judge as a fresh-context skill that receives only the rendered contribution, evidence manifest, code/data links, and configurable rubric. Use ARS’s reviewer structure as inspiration, but remove its non-commercial license constraints by writing an original rubric and prompts.

**Risks.** CC-BY-NC 4.0 means do not copy its prompt text or rubric verbatim into a commercial internal product without legal approval. The project itself says live reviews are not calibrated and that its checks cannot establish actual experimental execution or reproducibility.

### 2. PaperOrchestra — adapt

**Repository:** https://github.com/google-research/paper-orchestra

**What it does.** Its `autoraters/` directory contains automated evaluation scripts, making it a credible starting point for an embedded evaluator and revision gate.

**What to reuse.**

- `autoraters/` — evaluation scripts and criteria.
- `methods/` — reflection-agent patterns that can inform a revise-until-threshold loop.

**Claude Code adaptation.** Convert the automated rater into a standalone Judge skill with a versioned rubric, evidence-binding requirements, and a machine-readable scorecard.

**Risks.** Apache-2.0 is favorable. The individual rater files, exact criteria, dependencies, and model assumptions were not inspected in the available material, so they remain unverified.

### 3. Artifact-evaluation checklist — adopt as rubric input

**Repository:** https://github.com/ml-eda/artifact-evaluation/blob/main/checklist.md

**What it does.** The ml-eda artifact-evaluation checklist provides concrete questions for evaluating whether an ML or LLM artifact is identifiable, accessible, licensed, and reproducible. It specifically asks about model identity/version, prompt provenance, inference settings, metrics, raw or cached outputs, validation path, and code licenses.

**What to reuse.**

- `checklist.md` — convert each item into a Judge scorecard dimension and a Contribute validation rule.

**Claude Code adaptation.** Encode it as YAML/JSON rubric criteria and deterministic checks where possible:

- Artifact present.
- License declared.
- Model/version pinned.
- Prompt hash recorded.
- Data-access statement present.
- Validation path declared.

**Risks.** The repository license and maintenance status could not be verified. The checklist is informal rather than a formal standard, so use it as a practical internal rubric rather than as a compliance certification.

## Skill 5: Contribute

### 1. docs-as-code — adapt

**Repository:** https://github.com/ytranhn/docs-as-code

**What it does.** This repository provides a docs-as-code framework in which documents use YAML frontmatter validated against `schemas/frontmatter.schema.yaml`. It explicitly frames structured frontmatter and consistent section layouts as inputs that AI agents can parse.

**What to reuse.**

- `schemas/frontmatter.schema.yaml` — the core idea to adapt for contribution metadata: title, type, authors, date, evidence links, code repository, dataset references, review status, and classification.
- Its validation-first publishing pattern: schema enforcement before content is accepted.

**Claude Code adaptation.** Create a `contribute` skill that validates a contribution against a custom JSON Schema, runs deterministic checks, creates a branch, commits normalized Markdown plus an evidence manifest, and opens a PR. Do not depend on its exact schema; it is a pattern, not necessarily the target domain model.

**Risks.** The repository license, last-commit date, and whether its validation is GitHub-Actions-native could not be verified. The repository is a useful architectural reference but should not be adopted wholesale without that review.

### 2. Artifact-evaluation checklist — adapt

**Repository:** https://github.com/ml-eda/artifact-evaluation/blob/main/checklist.md

**What it does.** It supplies an artifact checklist that can become the evidence package attached to every contribution: model details, prompts, inference settings, metrics, raw/cached outputs, validation path, and licenses.

**What to reuse.**

- `checklist.md` — the evidence-manifest fields and reviewer-facing questions.

**Claude Code adaptation.** Require a machine-readable `evidence.yaml` alongside every contribution. The Contribute skill should fail closed if mandatory evidence fields or links are absent.

**Risks.** Same verification limits as above: license and maintenance status unverified.

### 3. Academic Research Skills — reference only

**Repository:** https://github.com/Imbad0202/academic-research-skills

Its `Material Passport`, `experiment_provenance[]`, claim-to-experiment linkage, and fail-closed experiment-intake declaration are directly relevant to a contribution submission workflow.

**What to reuse.**

- The concept of a contribution-level material passport.
- The distinction between declared experiments, provenance records, negative results, and limitations.
- The claim-to-evidence linkage model.

**Risks.** Its non-commercial license makes direct reuse legally uncertain. Its own documentation also says that a consistently reported fabrication can pass its checks, so the platform needs execution logs, signed artifacts, or approved data lineage—not merely self-reported provenance.

## Gaps

- **No strong, verified, permissively licensed Judge system** that combines a conference-style rubric, evidence-only inputs, calibration, and a GitHub Actions merge gate. The closest candidates either have restrictive licensing, unverified maintenance, or are not designed as CI merge gates.
- **No verified, production-ready “paper-to-enterprise-codebase” implementation skill.** The `paper-to-code` skill is promising but unverified; AI-Researcher is broader and infrastructure-heavy.
- **No verified open-source contributor reputation or leaderboard system** appeared in the searches conducted. This likely needs to be built internally, with careful separation between contribution volume, review quality, and review independence.
- **Contribution-type taxonomy needs original work.** Reproducibility and docs-as-code patterns were found, but not a credible, reusable classification scheme that cleanly distinguishes original paper, technical report, tutorial, note, and review for an enterprise knowledge platform.
- **Citation verification remains a weak point.** Academic Research Skills documents hallucinated-reference and claim-support risks and includes citation-oriented evaluation assets, but also acknowledges that its checks are sampled or LLM-mediated and do not prove reproduction.

## Top five overall

1. **PaperOrchestra** — the best permissively licensed source for the writing pipeline, literature synthesis, templates, and automated raters.
2. **Academic Research Skills** — the closest Claude Code-native architecture and richest prompt/rubric material, but requires legal review because of CC-BY-NC 4.0.
3. **paper-agent** — the cleanest adoptable prompt library for Read, with a model-agnostic design and MIT license.
4. **paper-to-code skill** — the most direct starting specification for Implement, though its repository provenance and license still need verification.
5. **artifact-evaluation checklist** — the most immediately useful foundation for evidence manifests, Judge criteria, and Contribute validation.

## Recommended build strategy

- **Read:** adopt `paper-agent` prompts; adapt PaperOrchestra’s literature-review agent structure; build an enterprise corpus connector and internal-code context retrieval.
- **Implement:** use the `paper-to-code` skill as the workflow skeleton; add an experiment manifest, approved-environment controls, deterministic execution, and evidence capture.
- **Write:** adopt PaperOrchestra’s pipeline and template architecture; use original internal templates for paper, technical report, tutorial, and note output types.
- **Judge:** build an original evidence-only rubric and scorecard; use the artifact checklist as a base and PaperOrchestra’s raters as technical reference. Make the CI gate fail on missing evidence, invalid citations, unverified claims, or reproducibility gaps.
- **Contribute:** build a custom JSON Schema, evidence manifest, deterministic validators, and PR-opening workflow; use docs-as-code as the architectural pattern.
