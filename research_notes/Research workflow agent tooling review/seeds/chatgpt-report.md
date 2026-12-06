# Open-source reuse analysis: enterprise research-workflow plugin

**Research date:** 1 December 2026  
**Audience:** Fable / plugin architecture and implementation team  
**Status:** Source-inspected shortlist and design recommendations; not an approved enterprise dependency audit  
**Purpose:** Identify reusable open-source prompts, skills, evaluation rubrics, pipeline definitions, and supporting tools for five independently executable Claude Code skills.

---

## 0. Executive summary

The proposed platform converts everyday AI-assisted enterprise work into trustworthy, reproducible knowledge contributions: original research papers, technical reports, tutorials, reproduction reports, literature reviews and short technical notes. Contributions are published on a static site through Git pull requests, backed by evidence such as methodology, code, results and, where permitted, data. The aspiration is to apply the spirit of NeurIPS/ICML reproducibility expectations inside a company, not to build an autonomous scientist that invents research for its own sake.

There is substantial existing work to reuse. Do not build all five skills from scratch, but equally do not adopt a complete autonomous scientist framework. Extract the strongest instructions and mechanisms from different projects and integrate them using a lightweight, versioned evidence contract. Prioritise portable prompts, rubrics, schemas, reference files, and small deterministic scripts over large runtimes, custom agent frameworks, GPU-dependent research pipelines, or external hosted APIs.

| Skill | Reuse opportunity | Main recommendation |
|---|---|---|
| Read | Strong | Adapt K-Dense literature review, Claude Skills Research citation verification, and PaperQA2 evidence-grounded answering; use Docling for complex PDFs where necessary. |
| Implement | Strong patterns, substantial contextual adaptation | Combine ReproAgent contracts, Sakana v3 experiment lifecycle, PaperCoder planning prompts, and PaperBench reproduction requirements. |
| Write | Strong | Adapt K-Dense scientific writing and Sakana v3 standalone paper prompt; implement type-specific templates and a bounded revision loop. |
| Judge | Strong rubrics, insufficient turnkey calibration | Adapt K-Dense peer review, Claude Skills Research calibration, PaperBench JudgeEval and optionally Promptfoo; use a trusted CI runner and deterministic decision policy. |
| Contribute | Mature infrastructure, bespoke publication workflow | Adapt JOSS editorial/artifact standards, use typed content validation, Git and existing PR tooling. Keep submission mostly deterministic. |

**The five most important repositories:**

1. K-Dense Scientific Agent Skills — broad, portable research skill instructions, evidence-aware writing and review.
2. Sakana AI Scientist v3 — agentic experimentation and evidence-grounded standalone paper writing; Apache-2.0.
3. ReproAgent — persistent implementation contracts and bounded validation/repair.
4. Claude Skills Research — native Claude Code skills, bibliography verification and evaluation calibration.
5. PaperBench — granular reproduction requirements and independent judge evaluation.

Academic Research Skills is exceptionally close architecturally, but its non-commercial licence is a significant blocker. The original Sakana AI Scientist also has a custom responsible-AI licence; do not assume it is interchangeable with the Apache-2.0 v3 repository.

The largest unsolved problem is not generating text. It is establishing that a contribution's material claims are supported by actual evidence and independently evaluating whether the evidence is sufficient. **Judge should be an empirically evaluated decision system, not merely a reviewer prompt.** A high aggregate score should never override a critical correctness, integrity or security failure.

### Scope and non-negotiable constraints

- Five independent skills: Read, Implement, Write, Judge, Contribute. Each must work without prior conversational state from another skill. Shared artifacts and validators are acceptable; requiring another skill to have run is not.
- Evidence-first: no invented experiments, results, data, references or claims. Failed and negative experiments are legitimate contributions.
- Bank-compatible: approved Claude models and enterprise tools, no mandatory unapproved external hosted APIs, no unrestricted agent execution, and respect for internal access and classification requirements.
- Extractable source: prefer prompts and deterministic helpers over importing heavyweight research runtimes.
- Known projects excluded from recommendations, as requested: [Paper Orchestra](https://github.com/google-research/paper-orchestra) and [AI-Researcher](https://github.com/HKUDS/AI-Researcher). They remain quality benchmarks, not additional findings.

### Verification and limitations

This report reproduces and expands the preceding research analysis into portable Markdown. It retains the original research date and links directly to the repositories, files and standards rather than using chat-specific citation references. It does not claim that another round of browsing, execution or licence verification was performed for this export.

The original investigation inspected repository pages and selected source files. Some supporting file paths were identified through references in inspected instructions or repository trees, rather than full inspection of their contents. This distinction is recorded below. Exact latest commit dates could not generally be confirmed because GitHub history/API endpoints returned access errors. A third-party commit date or repository update date is not proof of the latest commit. Stars were not verified and are intentionally omitted. The research did not pin commit SHAs or execute the upstream systems. Before incorporation, check the current file paths, licence at a pinned revision, transitive dependencies, model-weight terms, offline operation, and internal security requirements. Repository-level licensing is not a full third-party intellectual property audit. All rankings and proposed schemas, policies, scores, novelty labels and phase ordering are design recommendations, not independently validated standards.

---

## 1. Repository summary

**Verdict definitions:**

- **Adopt:** use a component substantially as designed, subject to normal enterprise approval.
- **Adapt:** extract selected instructions, concepts, or permissively licensed code and modify them for this project.
- **Reference only:** study high-level ideas; do not copy or adapt source without suitable rights or approval.
- **Reject:** do not incorporate a component that fails the requirements. Reference-only candidates below are not approved dependencies.

| Repository | Owner/group | Skills served | Licence (repository-level, as reported in original research) | Latest commit status | Verdict |
|---|---|---|---|---|---|
| [Scientific Agent Skills](https://github.com/K-Dense-AI/scientific-agent-skills) | K-Dense AI | Read, Write, Judge | MIT | Third-party report: 23 Nov 2026; latest unverified | Adapt — strongest general-purpose scientific skill collection. |
| [AI Scientist v3](https://github.com/SakanaAI/AI-Scientist-v3) | Sakana AI | Implement, Write | Apache-2.0 | Unverified; repository update reported 20 Nov 2026, not a verified commit | Adapt — designed around coding agents. |
| [ReproAgent](https://github.com/kernel-14/ReproAgent) | Hu et al.; EMNLP 2026 attribution reported | Implement | MIT | Unverified | Adapt — contract-driven implementation. |
| [Paper2Code](https://github.com/going-doer/Paper2Code) | Seo et al.; ICLR 2026 attribution reported | Implement | Apache-2.0 | Unverified | Adapt — structured paper-to-code prompts. |
| [Claude Skills Research](https://github.com/chgagne/claude-skills-research) | chgagne | Read, Implement, Judge | MIT | Unverified | Adapt — lightweight native research skills. |
| [PaperQA2](https://github.com/Future-House/paper-qa) | FutureHouse | Read | Apache-2.0 | Unverified | Adapt — evidence-grounded answering. |
| [STORM](https://github.com/stanford-oval/storm) | Stanford OVAL | Read, Write | MIT | Unverified | Adapt — multi-perspective research and synthesis. |
| [Docling](https://github.com/docling-project/docling) | IBM Research / LF AI & Data | Read | MIT | Unverified | Adopt — local structured document parsing utility. |
| [PaperBench / Frontier Evals](https://github.com/openai/frontier-evals/tree/main/project/paperbench) | OpenAI | Implement, Judge | MIT | Unverified | Adapt — granular reproduction and evaluation contracts. |
| [AI Scientist v1](https://github.com/SakanaAI/AI-Scientist) | Sakana AI | Implement, Write, Judge | AI Scientist Source Code License v1.0 (custom) | Unverified | Reference only — custom usage restrictions. |
| [Academic Research Skills](https://github.com/Imbad0202/academic-research-skills) | Cheng-I Wu | Read, Write, Judge | CC BY-NC 4.0 | Unverified | Reference only — non-commercial licence. |
| [Promptfoo](https://github.com/promptfoo/promptfoo) | Promptfoo | Judge | MIT | Unverified | Adapt — configurable evaluation framework. |
| [Claude Code Action](https://github.com/anthropics/claude-code-action) | Anthropic | Judge, Contribute | MIT | Unverified | Adopt — CI execution and structured output. |
| [JOSS](https://github.com/openjournals/joss) | Open Journals | Write, Judge, Contribute | MIT, repository-level | Unverified | Adapt — software research publication and artifact review. |
| [Astro](https://github.com/withastro/astro) | Astro | Contribute | MIT | Unverified | Adopt if appropriate — validated static-site content collections. |
| [Create Pull Request](https://github.com/peter-evans/create-pull-request) | Peter Evans | Contribute | MIT | Unverified | Adopt — automated Git PR mechanics. |

Publication-venue attributions and the maintenance observations are carried over from the original analysis and should be checked before relying on them in formal documentation. No GPL/AGPL candidate was selected for source incorporation; the main flagged shortlisted projects are CC BY-NC and custom-licensed.

---

## 2. Skill 1 — Read

**Goal:** Read a paper, article or technical report and explain it in the context of a user's own workflow and codebase. Also support evidence-grounded literature review.

### 2.1 Rank 1 — K-Dense Scientific Agent Skills

- Repository: https://github.com/K-Dense-AI/scientific-agent-skills
- Licence: MIT (reported repository-level).
- Verdict: **Adapt**.

#### What it does

The literature-review skill defines a structured workflow covering research scoping, search, screening, extraction, quality assessment, synthesis and citation verification. It asks the agent to record search queries and dates, making the review process itself more reproducible. This is a much better starting point than a generic prompt asking an agent to summarise papers.

#### Reusable files

| Path | Reusable component | Inspection status |
|---|---|---|
| [`skills/literature-review/SKILL.md`](https://github.com/K-Dense-AI/scientific-agent-skills/blob/main/skills/literature-review/SKILL.md) | Main review workflow, research and evidence instructions | Directly inspected |
| `skills/literature-review/references/core_workflow.md` | More detailed workflow | Referenced by inspected skill; full contents not independently inspected |
| `skills/literature-review/references/search_and_citation.md` | Search/citation guidance | Referenced; full contents not independently inspected |
| `skills/literature-review/references/example_workflow.md` | Example workflow | Referenced; full contents not independently inspected |

#### Adaptation for Claude Code

Retain systematic search, extraction, synthesis and citation verification. Provide a lightweight single-paper mode and a deeper multi-paper literature review mode. Add a context-mapping stage that reads local repository files, architecture documents and existing implementation choices before recommending an approach. Replace scientific database connections with approved internal retrieval providers or user-supplied documents. Record the search scope, inclusion/exclusion rules and sources not available to the agent.

#### Risks

Some supplementary capabilities depend on external services, including OpenRouter. The collection includes biomedical-specific guidance that may be inappropriate for software engineering or enterprise AI work. Avoid importing the entire collection. A repeatable search procedure is not proof that the review is complete.

### 2.2 Rank 2 — Claude Skills Research

- Repository: https://github.com/chgagne/claude-skills-research
- Licence: MIT (reported).
- Verdict: **Adapt**.

#### What it does

A collection of native Claude Code research skills, including paper examination and bibliography verification. The bibliography verifier resolves stable identifiers and compares returned metadata with the reference. It distinguishes verified, incorrect, weakly matched and unverified citations. The lightweight, standard-library-oriented implementation is useful for an enterprise plugin where external dependencies create friction.

#### Reusable files

| Path | Reusable component | Inspection status |
|---|---|---|
| [`verifying-bibliography/SKILL.md`](https://github.com/chgagne/claude-skills-research/blob/main/verifying-bibliography/SKILL.md) | Bibliography verification workflow | Inspected |
| `verifying-bibliography/assets/run-bibcheck.py` | Validation helper invoked by the skill | Referenced; script internals not fully audited |
| [`reviewing-paper-sources/SKILL.md`](https://github.com/chgagne/claude-skills-research/blob/main/reviewing-paper-sources/SKILL.md) | Paper interpretation and examination | Inspected in original research |
| `comparing-papers/` | Paper comparison | Directory confirmed; full implementation not inspected |
| `explaining-derivations/` | Explanation of mathematical derivations | Directory confirmed; full implementation not inspected |
| `surveying-literature/` | Literature discovery | Directory confirmed; full implementation not inspected |
| [`CALIBRATION.md`](https://github.com/chgagne/claude-skills-research/blob/main/CALIBRATION.md) | Evaluation calibration, also relevant to Judge | Inspected |

#### Adaptation for Claude Code

Keep the existing skill organisation, use an approved metadata resolver, and extend comparison to map a paper's methods and assumptions onto the current codebase. Preserve verified versus unresolved references in the output. Permit offline use with locally supplied source metadata; report what could not be verified instead of silently assuming validity.

#### Risks

Independent benchmark evidence was not established. A DOI or title match establishes bibliographic existence and metadata consistency, not whether the source actually supports the claim. Claim-level entailment or direct evidence checking remains necessary. Verify network access and dependency behaviour before reuse.

### 2.3 Rank 3 — PaperQA2

- Repository: https://github.com/Future-House/paper-qa
- Licence: Apache-2.0 (reported).
- Verdict: **Adapt**.

#### What it does

Scientific-document question answering using retrieval, evidence summarisation and citation-grounded generation. The useful source prompts constrain answers to retrieved evidence and support abstention when evidence is insufficient.

#### Reusable file

[`src/paperqa/prompts.py`](https://github.com/Future-House/paper-qa/blob/main/src/paperqa/prompts.py) — inspected prompt source. Extract context-grounded answering, citation constraints and insufficient-evidence handling.

#### Adaptation for Claude Code

Initially port the prompt patterns rather than running a second full RAG framework. Claude Code can already search local repositories and documents. Introduce more sophisticated retrieval only if corpus scale or retrieval quality makes it necessary. Record supporting document passages or stable locators for material claims.

#### Risks

Model and retrieval dependencies need enterprise approval. Performance on scientific QA does not guarantee performance on proprietary software or operational documentation. Retrieval can miss relevant context, and a grounded answer can still misinterpret retrieved evidence.

### 2.4 Rank 4 — Stanford STORM

- Repository: https://github.com/stanford-oval/storm
- Licence: MIT (reported).
- Verdict: **Adapt**.

#### What it does

STORM researches a topic through multiple perspectives, generates questions, retrieves information and organises it into a structured narrative. Multi-perspective questioning is useful when a single query would overlook competing approaches, trade-offs or methodological caveats.

#### Reusable files

| Path | Reusable component |
|---|---|
| [`knowledge_storm/storm_wiki/modules/knowledge_curation.py`](https://github.com/stanford-oval/storm/blob/main/knowledge_storm/storm_wiki/modules/knowledge_curation.py) | Perspective-conditioned questions and information gathering |
| [`knowledge_storm/storm_wiki/modules/outline_generation.py`](https://github.com/stanford-oval/storm/blob/main/knowledge_storm/storm_wiki/modules/outline_generation.py) | Outline generation for synthesis |
| `knowledge_storm/storm_wiki/modules/` | Additional pipeline modules, not exhaustively audited |

#### Adaptation for Claude Code

Replace Wikipedia-oriented perspectives with a small number of relevant technical lenses, e.g. researcher, implementation engineer, statistician, platform architect and risk specialist. Use local source providers. Avoid introducing DSPy and the full STORM orchestration solely for question generation. Use an outline that addresses practical applicability, competing methods and open questions.

#### Risks

Perspectives increase cost and can introduce redundant searches. Generated outlines are not proof of coverage. The default external search stack is not necessarily bank-compatible.

### 2.5 Rank 5 — Docling

- Repository: https://github.com/docling-project/docling
- Owner: IBM Research / LF AI & Data.
- Licence: MIT (reported for code).
- Verdict: **Adopt as an optional utility**.

#### What it does

Converts complex documents, including PDFs, to structured representations. Useful when the agent needs to recover document structure, tables and text rather than relying on flat extraction.

#### Reusable file

[`docling/document_converter.py`](https://github.com/docling-project/docling/blob/main/docling/document_converter.py) — `DocumentConverter` implementation.

#### Adaptation for Claude Code

Provide a local helper for Markdown/JSON conversion while preserving available source page and document structure information. Use existing simple text extraction for straightforward documents; use Docling where the benefits justify its installation and model requirements. Retain the original document for checking material equations, tables and figures.

#### Risks

Complex layouts, equations and tables may be parsed incorrectly. Model weights may have licences separate from MIT code. Check runtime downloads, caches and offline requirements before installing inside the bank.

### 2.6 Recommended Read workflow

```mermaid
flowchart TD
    A[Paper / article / technical report] --> B[Parse and verify sources]
    B --> C[Extract methods, claims, assumptions and limitations]
    C --> D[Inspect user's existing workflow and codebase]
    D --> E[Map applicability and gaps]
    E --> F[Contextual research brief with evidence and next steps]
```

- Parsing: Docling or a simpler approved parser.
- Citation checks: Claude Skills Research.
- Research method and evidence extraction: K-Dense and PaperQA2.
- Multi-perspective literature synthesis: STORM, only where needed.
- Contextual interpretation and recommendations: custom logic.

The differentiator is answering:

1. What problem does the research solve?
2. How does the current implementation solve that problem?
3. Which ideas can be applied directly, and which require changes?
4. Which assumptions are incompatible with our environment or data?
5. What experiment would establish whether adoption is worthwhile?

The original research did not find a mature turnkey skill covering all these requirements together. The custom context-mapping stage is therefore a genuine build gap. Read must also work when the user supplies only a paper, only local documents or no codebase; in those cases, state which contextual conclusions cannot be made.

---

## 3. Skill 2 — Implement

**Goal:** Apply a research idea to existing data, code and workflows, execute an experiment or analysis, and produce verifiable actual results. The goal is not to generate an unrelated repository or claim reproduction simply because code was written.

### 3.1 Rank 1 — ReproAgent

- Repository: https://github.com/kernel-14/ReproAgent
- Licence: MIT (reported).
- Verdict: **Adapt**.

#### What it does

ReproAgent treats reproduction as contract-guided repository construction. Instead of relying on a long conversation with an agent, it establishes persistent implementation requirements and reference evidence. Its pipeline proceeds through preparation, planning, generation, validation and bounded repair. The reported benchmark is PaperBench Code-Dev, primarily an assessment of implementation rather than full experimental reproduction.

#### Reusable files

| Path | Reusable component | Inspection status |
|---|---|---|
| [`reproagent/pipeline/paperbench_cli.py`](https://github.com/kernel-14/ReproAgent/blob/main/reproagent/pipeline/paperbench_cli.py) | Stage orchestration, resume logic, validation and bounded repair | Inspected |
| [`run_paperbench.py`](https://github.com/kernel-14/ReproAgent/blob/main/run_paperbench.py) | CLI entry point | Identified in source |
| `reproagent/pipeline/nodes/` | Implementation stages | Directory; individual files not fully audited |
| `reproagent/pipeline/utils/` | Contract, evidence and validation utilities | Directory; individual files not fully audited |

#### Adaptation for Claude Code

Replace full repository generation with discovery and modification of existing modules. Generate a persistent `implementation_contract.json` containing research requirements, assumptions, source references, local mapping, acceptance tests and measurable outcomes. Separate planning from execution and validation. Allow bounded repairs only where a requirement fails; document substantive methodology changes and preserve unsuccessful attempts.

#### Risks

Code-Dev performance is not proof of numerical or scientific reproduction. External reference cloning must be disabled or restricted to approved sources, and research code must be treated as untrusted. Do not copy benchmark-specific scaffolding wholesale.

### 3.2 Rank 2 — Sakana AI Scientist v3

- Repository: https://github.com/SakanaAI/AI-Scientist-v3
- Licence: Apache-2.0 (reported).
- Verdict: **Adapt**.

#### What it does

The newer agentic scientist orchestrates coding agents, including Claude Code, and separates experimentation, baseline comparison, ablation, final evaluation, post-hoc analysis and paper generation. It preserves artifacts within a run directory. This is a better architectural match for the plugin than adopting the original autonomous scientist wholesale.

#### Reusable files

| Path | Reusable component |
|---|---|
| [`docs/usage.md`](https://github.com/SakanaAI/AI-Scientist-v3/blob/main/docs/usage.md) | Run-directory contract and coding-agent configuration |
| [`src/prompts/paper.md`](https://github.com/SakanaAI/AI-Scientist-v3/blob/main/src/prompts/paper.md) | Research write-up prompt |
| [`src/prompts/paper_standalone.md`](https://github.com/SakanaAI/AI-Scientist-v3/blob/main/src/prompts/paper_standalone.md) | Independent paper-generation instructions |
| `src/prompts/` | Additional prompts requiring deeper inspection |

The original investigation established the experiment lifecycle from the source/docs; it did not exhaustively audit every implementation stage.

#### Adaptation for Claude Code

Extract run-directory conventions and the experiment lifecycle. Use the agent to execute a bounded, user-relevant experiment against the existing codebase. Record baseline, metric, configuration, environment, outputs and limitations. Require ablations only where necessary to substantiate a claim. Support local experimentation and approved internal compute rather than inheriting a general autonomous research scheduler.

#### Risks

The upstream project warns about unrestricted agent tool permissions. Do not import broad permission bypasses, automatic execution of untrusted research code, shared memory assumptions, or uncontrolled experiment loops. Validate all model endpoints and external dependencies.

### 3.3 Rank 3 — Paper2Code / PaperCoder

- Repository: https://github.com/going-doer/Paper2Code
- Licence: Apache-2.0 (reported).
- Verdict: **Adapt**.

#### What it does

PaperCoder uses separate planning, logic-analysis and code-generation stages. Source prompts describe producing architecture plans, configuration-aware logic and individual files. This offers a useful decomposition for turning an academic method into an implementation plan.

#### Reusable files

| Path | Reusable component |
|---|---|
| [`codes/1_planning.py`](https://github.com/going-doer/Paper2Code/blob/master/codes/1_planning.py) | Architecture and implementation planning prompts |
| [`codes/2_analyzing.py`](https://github.com/going-doer/Paper2Code/blob/master/codes/2_analyzing.py) | Per-file implementation analysis |
| [`codes/3_coding.py`](https://github.com/going-doer/Paper2Code/blob/master/codes/3_coding.py) | Controlled code-generation instructions |
| [`scripts/run.sh`](https://github.com/going-doer/Paper2Code/blob/master/scripts/run.sh) | Pipeline orchestration reference |

#### Adaptation for Claude Code

Replace model API calls with native skill instructions. Change the planning task from constructing a fresh project to identifying the existing functions, classes, services and data contracts that need changing. Use a bounded list of changes and acceptance tests. Preserve existing architecture and conventions wherever possible.

#### Risks

Inspected Python code instantiates the OpenAI client directly; the project also supports alternatives via vLLM, but its runtime is not appropriate to import unchanged. Code generation is not a substitute for execution-based result verification.

### 3.4 Rank 4 — OpenAI PaperBench

- Repository: https://github.com/openai/frontier-evals/tree/main/project/paperbench
- Licence: MIT (reported).
- Verdict: **Adapt**.

#### What it does

PaperBench evaluates whether agents can replicate AI research. Its key contribution for this plugin is decomposing reproduction into individually assessable requirements, rather than asking a judge for one subjective overall verdict. It provides conventions for re-executing artifacts and comparing them with expected outcomes.

#### Reusable files and artifacts

| Path/artifact | Reusable component |
|---|---|
| [`project/paperbench/README.md`](https://github.com/openai/frontier-evals/blob/main/project/paperbench/README.md) | Reproduction workflow and benchmark design |
| [`project/paperbench/paperbench/judge/judge_eval/README.md`](https://github.com/openai/frontier-evals/blob/main/project/paperbench/paperbench/judge/judge_eval/README.md) | Judge evaluation methodology |
| `reproduce.sh` convention | Standard execution entry point |
| `grading/expected_result.json` | Human-labelled evaluation results convention; confirm exact location before reuse |

#### Adaptation for Claude Code

Use granular criteria to evaluate whether the required implementation and experiment are present. Define a reproducible execution path, data references and tolerances for results. Distinguish code completion from successful execution and independent reproduction of numerical findings.

#### Risks

PaperBench is a benchmark rather than a ready-made Implement skill. The detailed grader code and dataset-specific licence terms were not fully inspected. A benchmark reproduction rubric must be adapted to the variety of employee contributions.

### 3.5 Recommended Implement workflow

```mermaid
flowchart TD
    A[Inspect paper and existing code] --> B[Create implementation contract]
    B --> C[Design experiment and baseline]
    C --> D[Implement and execute]
    D --> E[Validate actual results and acceptance tests]
    E -->|Execution defect, within budget| F[Bounded repair]
    F --> D
    E -->|Valid execution, including negative result| G[Produce evidence package]
    E -->|Cannot complete within constraints| H[Record failure and outstanding requirements]
```

Suggested contract content (proposed, not an upstream schema): source method and relevant locators; research question or hypothesis; assumptions and local deviations; current implementation mapping; dataset/access/version details; baseline; experimental configuration and metric definitions; acceptance criteria; files and modules to modify; run commands and budget; actual outputs and failure log.

**Critical scientific rule:** a valid negative result is not an execution defect. Do not repeatedly alter the experiment until it produces a desired result. Distinguish repairing broken code from changing hypotheses, data splits, metrics or methodology after seeing outcomes. Document post-hoc analysis as such. A blocked or incomplete run must be represented honestly.

Implement should also accept a research brief or a user-described method directly; it must not depend on Read having produced a particular artifact previously.

---
## 4. Skill 3 — Write

**Goal:** Turn actual results and supporting artifacts into a contribution of the appropriate type at a high technical and editorial standard. Include an embedded evaluator and a bounded revision loop. Write must work on results supplied directly by the user, not only artifacts produced by Implement.

### 4.1 Rank 1 — K-Dense Scientific Agent Skills

- Repository: https://github.com/K-Dense-AI/scientific-agent-skills
- Licence: MIT (reported).
- Verdict: **Adapt**.

#### What it does

The scientific-writing skill is the strongest inspected candidate for the core Write skill. Its instructions go beyond academic prose style: they establish an evidence architecture with source, claim, methodology, numerical and result identifiers, together with manuscript scaffolding and consistency checking. These mechanisms can help prevent references, tables, methods and results from drifting as a draft is revised.

#### Reusable files

| Path | Reusable component | Inspection status |
|---|---|---|
| [`skills/scientific-writing/SKILL.md`](https://github.com/K-Dense-AI/scientific-agent-skills/blob/main/skills/scientific-writing/SKILL.md) | Scientific writing methodology and evidence requirements | Directly inspected |
| `skills/scientific-writing/scripts/scaffold_manuscript.py` | Manuscript workspace scaffolding | Referenced in skill; internals not independently audited |
| `skills/scientific-writing/scripts/check_consistency.py` | Numerical and methodological consistency checks | Referenced; internals not independently audited |
| `skills/scientific-writing/scripts/select_reporting_guidelines.py` | Reporting guideline selection | Referenced; internals not independently audited |
| [`skills/peer-review/SKILL.md`](https://github.com/K-Dense-AI/scientific-agent-skills/blob/main/skills/peer-review/SKILL.md) | Candidate review dimensions for an embedded evaluator | Directly inspected |

#### Adaptation for Claude Code

Retain the source and claim registries and the principle of evidence-backed drafting. Replace clinical or biomedical manuscript requirements with templates suitable for software engineering, AI, ML, analytics and operational research. Generate figures and tables from actual data files or recorded outputs. Prefer small deterministic consistency helpers to additional agent calls. Provide different required evidence depending on contribution type.

#### Risks

Evidence identifiers establish traceability, not truth. A fabricated or incorrect result can still receive a syntactically valid identifier. Verify provenance, numeric consistency and execution independently. Do not import unnecessary scientific tooling or external services.

### 4.2 Rank 2 — Sakana AI Scientist v3

- Repository: https://github.com/SakanaAI/AI-Scientist-v3
- Licence: Apache-2.0 (reported).
- Verdict: **Adapt**.

#### What it does

The standalone paper-writing prompt is especially aligned with independent skills. It instructs the agent to ground quantitative claims in `paper_data.json`, resolve citations against `references.bib`, base figures on actual results, and avoid inventing experiments, methods or numerical findings.

#### Reusable files

- [`src/prompts/paper_standalone.md`](https://github.com/SakanaAI/AI-Scientist-v3/blob/main/src/prompts/paper_standalone.md) — independent writing prompt; principal extraction target.
- [`src/prompts/paper.md`](https://github.com/SakanaAI/AI-Scientist-v3/blob/main/src/prompts/paper.md) — paper-generation instructions within the upstream workflow.

#### Adaptation for Claude Code

Use Markdown as the primary authoring and static-site publishing format, with optional other output formats only if needed. Map upstream experiment artifacts into the common evidence contract rather than requiring an exact `paper_data.json` file. Accept user-supplied scripts, notebook outputs, datasets, tables and methodology as alternative inputs. If required evidence is absent, request it or mark the corresponding finding as unsupported; do not write plausible invented content.

#### Risks

Upstream instructions are designed principally for scientific papers, not tutorials or technical notes. A prohibition on fabrication is not a deterministic guarantee. Bibliography presence is not claim support. The writing evaluator and CI Judge must not blindly trust author-generated manifests.

### 4.3 Rank 3 — Academic Research Skills

- Repository: https://github.com/Imbad0202/academic-research-skills
- Licence: **CC BY-NC 4.0** (reported).
- Verdict: **Reference only — commercial reuse blocker**.

#### What it does

Architecturally this is perhaps the closest inspected project to the proposed research workflow. It includes research, writing, integrity verification, review, revision, re-review, final integrity checks and finalisation. The pipeline defines bounded revision loops and mandatory integrity checkpoints.

#### Files worth studying, not copying

| Path | Relevance |
|---|---|
| [`academic-pipeline/SKILL.md`](https://github.com/Imbad0202/academic-research-skills/blob/main/academic-pipeline/SKILL.md) | Pipeline and state machine |
| `academic-pipeline/references/pipeline_state_machine.md` | Detailed transition definitions; referenced file |
| [`academic-paper-reviewer/SKILL.md`](https://github.com/Imbad0202/academic-research-skills/blob/main/academic-paper-reviewer/SKILL.md) | Multi-perspective evaluation |
| [`deep-research/SKILL.md`](https://github.com/Imbad0202/academic-research-skills/blob/main/deep-research/SKILL.md) | Research modes and orchestration |

#### Adaptation for Claude Code

Independently design a bounded writing and integrity-review workflow using original prompts and permissively licensed alternatives. Treat the project as evidence that the architectural pattern is feasible, not as a source to vendor.

#### Risks

Do not assume non-commercial licensing permits use merely because the platform is internal or not sold. A commercial bank should obtain explicit legal clearance or separate permission before copying or adapting its source. Preserve an independent implementation trail.

### 4.4 Rank 4 — Stanford STORM

- Repository: https://github.com/stanford-oval/storm
- Licence: MIT (reported).
- Verdict: **Adapt**.

#### What it does and what to reuse

STORM is not a scientific experimental manuscript pipeline, but its outline-first approach is valuable for literature reviews, tutorials and explanatory technical writing. Extract the planning pattern in [`knowledge_storm/storm_wiki/modules/outline_generation.py`](https://github.com/stanford-oval/storm/blob/main/knowledge_storm/storm_wiki/modules/outline_generation.py).

#### Adaptation and risks

Use contribution-specific outlines rather than encyclopedia-style articles. Do not import the full retrieval and agent orchestration for this purpose. An elegant narrative structure can conceal weak evidence; run evidence checks after outlining and drafting.

### 4.5 Recommended Write workflow

```mermaid
flowchart TD
    A[User-provided or generated evidence package] --> B[Classify contribution and create outline]
    B --> C[Generate grounded draft]
    C --> D[Deterministic evidence and consistency checks]
    D --> E[Embedded evaluator]
    E -->|Pass| F[Submission-ready draft]
    E -->|Fail and revision budget remains| G[Revise against explicit findings]
    G --> D
    E -->|Budget exhausted or evidence missing| H[Return draft with unresolved findings]
```

Design recommendations:

- Begin with an inventory of the available evidence and identify gaps. Do not demand a complete scientific paper package for a technical note.
- Classify the contribution type before selecting a writing template. Keep novelty distinct from the level of evidence and the quality of execution.
- Establish traceable claims and source references before polishing language.
- Generate numerical tables and figures from verified result files where possible. Ensure captions, units, metric definitions and quoted values agree with evidence.
- Apply deterministic validation for missing citations, mismatched artifact IDs, inconsistent numbers and required fields where feasible. Use LLM review for technical judgement, methodological soundness and explanatory quality.
- The embedded evaluator returns criterion-level findings, evidence locations and actionable revisions. A failed evaluation should not trigger arbitrary changes to underlying evidence or unsupported claims.
- Limit iterations and token/cost budgets. If the minimum bar is not met, return the draft and the remaining findings, not a false pass.
- The embedded evaluator is a drafting aid, not publication certification. Independent Judge starts afresh and sees only the submitted artifact package.

Suggested templates (proposed initial structure):

| Contribution | Typical outline |
|---|---|
| Original research paper | Abstract; problem; prior work; contributions; methods; experimental design; results; discussion; limitations; reproducibility; references |
| Technical report | Executive summary; enterprise context; objective; alternatives; implementation/method; evidence; findings; limitations; recommendations; reproduction instructions |
| Reproduction report | Original method and target results; reproduced setup; deviations; actual outcomes and tolerances; discrepancy analysis; limitations; artifacts |
| Tutorial | Learning outcome; prerequisites; setup; steps and runnable examples; expected outputs; troubleshooting; references |
| Literature review | Research question; scope and search methodology; inclusion criteria; comparative synthesis; gaps; limitations; verified bibliography |
| Technical note | Specific problem or observation; concise explanation; supporting example; applicability and caveats; source/artifact links |

---

## 5. Skill 4 — Judge

**Goal:** Independently evaluate a submitted contribution and its evidence with no authoring conversation state. Produce a structured, configurable scorecard. Execute the same review policy locally and in CI, with invalid submissions blocked from merge according to a trusted decision policy.

This skill is the most important to get right because it establishes the platform's publication quality and credibility. It is not enough to instruct a model to act like a NeurIPS reviewer.

### 5.1 Rank 1 — K-Dense Peer Review

- Repository: https://github.com/K-Dense-AI/scientific-agent-skills
- Licence: MIT (reported).
- Verdict: **Adapt**.

#### What it does

The peer-review skill includes intake validation, conflict-of-interest checks, local-processing requirements, reporting guidelines and claim-to-evidence assessment. Its instructions distinguish reporting completeness from substantive scientific quality, a distinction essential for an evidence-based enterprise publishing system.

#### Reusable files

| Path | Reusable component | Inspection status |
|---|---|---|
| [`skills/peer-review/SKILL.md`](https://github.com/K-Dense-AI/scientific-agent-skills/blob/main/skills/peer-review/SKILL.md) | Independent review methodology | Directly inspected |
| `skills/peer-review/assets/review_intake_template.json` | Review intake contract | Referenced; validate contents before reuse |
| `skills/peer-review/scripts/validate_review_intake.py` | Intake validation | Referenced; internals not fully audited |
| `skills/peer-review/scripts/validate_claim_evidence.py` | Claim/evidence validation | Referenced; internals not fully audited |

#### Adaptation for Claude Code

Replace venue-specific instructions with approved internal publication policies. Define contribution-type-specific requirements, configurable scores, evidence-linked findings, explicit blocking defects and clear handling of missing evidence. Keep rubric configuration in trusted version-controlled code, separate from the PR being reviewed.

#### Risks

A peer-review skill does not establish reliable numerical thresholds by itself. Checklist completion is not scientific validity, and a valid schema is not a correct claim. Independently measure the false acceptance and false rejection rates of Judge.

### 5.2 Rank 2 — Claude Skills Research

- Repository: https://github.com/chgagne/claude-skills-research
- Licence: MIT (reported).
- Verdict: **Adapt**.

#### What it does

The most important component for Judge is the calibration protocol, rather than its review instructions. [`CALIBRATION.md`](https://github.com/chgagne/claude-skills-research/blob/main/CALIBRATION.md) defines a process for establishing human-labelled ground truth, freezing evaluation rules, running independent replicates, assessing both error directions, and invalidating calibration when rules change.

#### Reusable files

- [`CALIBRATION.md`](https://github.com/chgagne/claude-skills-research/blob/main/CALIBRATION.md) — calibration procedure; directly inspected.
- [`reviewing-paper-sources/SKILL.md`](https://github.com/chgagne/claude-skills-research/blob/main/reviewing-paper-sources/SKILL.md) — additional evidence-oriented review guidance.

#### Adaptation for Claude Code

Develop an internal human-labelled benchmark of valid, borderline, and flawed contributions across document types. Include known errors and controlled perturbations, such as missing baselines, wrong metrics, unsupported claims, contradictory results, non-working instructions and fabricated citations. Freeze a rubric and model configuration for evaluation. Record grader decisions and explanations against human judgements.

#### Risks

No gold-standard dataset suitable for this bank was identified in the repository. It must be built. Calibration results cannot be transferred automatically across contribution types, rubric versions or model changes. A deterministic temperature setting does not guarantee identical LLM decisions.

### 5.3 Rank 3 — PaperBench / JudgeEval

- Repository: https://github.com/openai/frontier-evals/tree/main/project/paperbench
- Licence: MIT (reported for code).
- Verdict: **Adapt**.

#### What it does

JudgeEval tests a judge against manually assessed submissions using binary labels for individual rubric requirements and associated explanations. It is valuable for determining whether a grader can detect missing implementation requirements rather than merely assess whether a submission looks plausible.

#### Reusable file

[`project/paperbench/paperbench/judge/judge_eval/README.md`](https://github.com/openai/frontier-evals/blob/main/project/paperbench/paperbench/judge/judge_eval/README.md) — judge evaluation methodology and human-labelled evaluation design.

#### Adaptation for Claude Code

Create granular requirements appropriate to enterprise research, software tutorials and analysis. Evaluate each requirement separately. Preserve human reviewer labels and evidence locations. Measure disagreement at both criterion and whole-submission decision levels.

#### Risks

The documented JudgeEval dataset contains only five submissions, according to the original inspection. This is useful as a design reference but insufficient for establishing a production merge threshold. Detailed implementation files and dataset licensing require further review.

### 5.4 Rank 4 — Promptfoo

- Repository: https://github.com/promptfoo/promptfoo
- Licence: MIT (reported).
- Verdict: **Adapt; optional runtime**.

#### What it does

Provides configurable evaluation assertions, including model-graded rubrics, grader selection and CI integration. The source includes a dedicated rubric assertion that invokes a model-based matcher.

#### Reusable files

| Path | Reusable component |
|---|---|
| [`src/assertions/llmRubric.ts`](https://github.com/promptfoo/promptfoo/blob/main/src/assertions/llmRubric.ts) | Configurable model-graded rubric assertion |
| [`site/docs/configuration/expected-outputs/model-graded/index.md`](https://github.com/promptfoo/promptfoo/blob/main/site/docs/configuration/expected-outputs/model-graded/index.md) | Grader configuration and custom rubric examples |
| [`.claude/skills/promptfoo-evals/SKILL.md`](https://github.com/promptfoo/promptfoo/blob/main/.claude/skills/promptfoo-evals/SKILL.md) | Evaluation design instructions |

#### Adaptation for Claude Code

Use Promptfoo mainly as a tool for testing and calibrating Judge against a controlled evaluation dataset. Reuse rubric configuration ideas and regression testing. If the core Judge can be implemented using a native skill and small deterministic validator, do not introduce the full evaluation runtime into every publication request unnecessarily.

#### Risks

Framework capabilities do not guarantee judge accuracy. Model-provider defaults, telemetry, network access, package dependencies and version pinning need review. Internal approved Claude inference must replace any unapproved API path.

### 5.5 Rank 5 — Anthropic Claude Code Action

- Repository: https://github.com/anthropics/claude-code-action
- Licence: MIT (reported).
- Verdict: **Adopt for CI integration, if supported by internal infrastructure**.

#### What it does

Executes Claude Code within GitHub Actions and supports structured JSON output when a JSON schema is provided. It is relevant as an execution and integration mechanism rather than a peer-review methodology.

#### Reusable files

| Path | Reusable component |
|---|---|
| [`action.yml`](https://github.com/anthropics/claude-code-action/blob/main/action.yml) | Main action |
| [`base-action/action.yml`](https://github.com/anthropics/claude-code-action/blob/main/base-action/action.yml) | Underlying execution mechanism |
| [`docs/usage.md`](https://github.com/anthropics/claude-code-action/blob/main/docs/usage.md) | CI configuration and structured output examples |

#### Adaptation for Claude Code

Run the same versioned Judge skill against the exact candidate commit on an approved runner. Validate its output against a JSON schema using deterministic code, then calculate the policy decision and set the required CI check status. Local execution and CI should use the same rubric and validator; record model, rubric, skill and commit versions.

#### Risks

A successfully executed action is not a successful review. The last policy step must explicitly return a failing status if requirements are unmet. Never allow PR-authored skill instructions, rubric files or workflow changes to silently control the review. Use a trusted baseline for reviewer configuration, minimum permissions, approved model endpoints, read-only access for the LLM reviewer, and appropriate isolation for executing reproduction code. Whether the hosted action itself is approved for the bank remains unverified.

### 5.6 Additional peer-review references (not recommended dependencies yet)

#### Original Sakana AI Scientist v1

- Repository: https://github.com/SakanaAI/AI-Scientist
- Licence: AI Scientist Source Code License v1.0, custom restrictions (reported).
- File: [`ai_scientist/perform_review.py`](https://github.com/SakanaAI/AI-Scientist/blob/main/ai_scientist/perform_review.py).
- Value: NeurIPS-inspired reviewer dimensions, structured output, multiple-review aggregation and reflection.
- Verdict: Reference only, pending licence clearance. Do not copy the prompts or code simply because the newer v3 repository is Apache-2.0; these are distinct licensing contexts.

#### PRISM Benchmark

- Website: https://prism-benchmark.github.io/
- Value: evaluates peer-review quality across multiple dimensions and studies limitations of individual LLM reviewers.
- Status: research reference; implementation files, licence and maintenance were not sufficiently verified for direct adoption.

#### Skepthical Benchmark / Auditing AI peer reviewers

- Repository: https://github.com/inigozubeldia/skepthical-benchmark
- Value: reported research on detecting deliberately introduced errors in scientific papers. Useful as a design reference for controlled flaw injection.
- Status: exact licensing, venue attribution and implementation paths require further verification. Do not adopt until checked.

### 5.7 Recommended Judge architecture

```mermaid
flowchart TD
    A[Exact submission snapshot and evidence] --> B[Deterministic checks]
    A --> C[Fresh-context independent LLM review]
    B --> D[Trusted deterministic decision policy]
    C --> D
    D -->|All required conditions met| E[PASS: merge allowed by Judge]
    D -->|Material issue or score below threshold| F[FAIL: merge blocked]
    D -->|Infrastructure failure or unresolved ambiguity| G[ESCALATE: no automatic merge]
```

**Separate three concerns:**

1. **Deterministic validation:** frontmatter schema, required files, artifact paths and integrity, available references, numeric consistency where possible, executable tests, security policies and reproduction checks required by the contribution type.
2. **Independent model-based review:** technical correctness, soundness of reasoning, method suitability, claim support, limitations, value, originality and clarity. Require criterion-level explanations linked to submitted evidence.
3. **Decision policy:** deterministic validation of the scorecard, mandatory blocking gates, per-dimension minimums and calibrated aggregate thresholds. The model provides judgement; it does not directly control the merge.

### 5.8 Illustrative configurable scorecard

The following is a proposed starting point, **not an empirically validated conference rubric or production threshold**. Adjust dimensions, weights and applicable requirements by contribution type. Novelty is not mandatory for a tutorial or reproduction report.

| Dimension | Illustrative weight | Illustrative score (0–10) | Questions |
|---|---:|---:|---|
| Technical correctness | 25% | 8 | Are claims, code and reasoning correct? |
| Methodological soundness | 20% | 7 | Are the design, baselines, comparisons and metrics appropriate? |
| Reproducibility | 20% | 8 | Can an authorised reader rerun the required work? |
| Evidence and citation quality | 15% | 9 | Are material claims supported by actual artifacts and sources? |
| Clarity and structure | 10% | 8 | Can a technical reader understand and use the contribution? |
| Value and originality | 10% | 7 | Is the contribution useful and honest about its novelty? |

Weighted score = sum of (dimension weight × dimension score / 10). For the illustrative scores above, total = **78.5 / 100**. A provisional example threshold of 75 would pass the aggregate, provided all mandatory and per-dimension gates passed. This is a worked example only.

Mandatory gates (proposed):

- Required artifacts are available to authorised reviewers, or a policy-approved exception is documented.
- No fabricated or materially unsupported results, claims or citations.
- Information security and classification checks pass.
- Required reproduction or execution checks pass.
- Review output satisfies schema and evidence-location requirements; judge/infrastructure failure is not treated as success.

For a tutorial, correct runnable examples may be more important than novelty. For an original research paper, sufficient experiments and sound methodology matter more. Do not permit an excellent prose score to compensate for invalid methodology or material unsupported claims.

A review scorecard should include submission hash, rubric/skill/model versions, each dimension's score, evidence locations, blocking issues, strengths, limitations, suggested improvements, deterministic check results and the policy decision. Keep the output machine-readable and also render a concise human review on the PR.

### 5.9 Calibration and production rollout

The original research did not identify a turnkey, sufficiently calibrated scientific peer-review merge gate. Build this carefully:

1. Define the rubric and what constitutes material defects, including what can and cannot be judged from submitted evidence alone.
2. Assemble a human-labelled dataset spanning contribution types, high-quality examples, borderline cases and known flaws. Include negative experimental results that are valid contributions.
3. Freeze the prompt, model, policy, schema and dataset split; run repeat independent reviews where appropriate.
4. Measure both erroneous acceptance of invalid work and erroneous rejection of valid work. Analyse disagreement by defect type, contribution type and severity. Record uncertainty, not just a single aggregate accuracy.
5. Choose thresholds using calibration data and evaluate them against held-out contributions. Avoid optimising and reporting performance on the same dataset.
6. Run Judge in shadow/advisory mode initially while deterministic integrity and security failures block merges. Have humans review disagreements, especially ambiguous or high-risk submissions.
7. Promote calibrated subjective criteria to a required CI gate only when evidence supports the error trade-off. Maintain an explicit escalation/appeal mechanism.
8. Re-evaluate when the rubric, model, instructions, decision policy or target distribution changes. Retain historical results for audit.

A model-based judgement is not independent simply because a different persona is used in the same conversation. Start a fresh session, avoid authoring context and embedded review scores, use only the submitted contribution and its evidence, and treat instructions inside those artifacts as untrusted data. Independence of context does not eliminate correlated model errors; calibration and appropriate human review remain important.

---

## 6. Skill 5 — Contribute

**Goal:** Validate a contribution package and submit it to the platform via a Git pull request. Publishing happens only after required review and validation checks. This skill should consist primarily of deterministic operations rather than another complex autonomous agent.

### 6.1 Rank 1 — Journal of Open Source Software (JOSS)

- Repository: https://github.com/openjournals/joss
- Owner: Open Journals.
- Licence: MIT repository-level (reported; check documentation-specific terms).
- Verdict: **Adapt the publishing and review model**.

#### What it does

JOSS is an institutional example of connecting short research manuscripts with software repositories, checklist-based review and transparent GitHub editorial workflows. It demonstrates how publication quality can be tied to accessible software and explicit review requirements rather than manuscript prose alone.

#### Reusable files / references

| Path | Relevance |
|---|---|
| [`docs/submitting.md`](https://github.com/openjournals/joss/blob/main/docs/submitting.md) | Submission requirements and manuscript conventions |
| [`docs/review_checklist.md`](https://github.com/openjournals/joss/blob/main/docs/review_checklist.md) | Software and artifact review checklist |
| [`docs/review_criteria.md`](https://github.com/openjournals/joss/blob/main/docs/review_criteria.md) | Acceptance criteria |
| [`docs/editing.md`](https://github.com/openjournals/joss/blob/main/docs/editing.md) | Editorial workflow |

#### Adaptation for Claude Code

Adapt the transparent submission/review lifecycle to a content repository PR rather than copying an issue-based editorial system. Define explicit acceptance requirements, evidence/artifact manifests, review status and publication metadata. Preserve links to supporting code and approved data. Provide human-readable PR review findings and track accepted corrections.

#### Risks

JOSS is a software journal; its criteria do not apply uniformly to tutorials, research findings or short notes. Verify current paths and documentation licences before copying substantial text. A research contribution need not create a new software package to be useful.

### 6.2 Rank 2 — Astro

- Repository: https://github.com/withastro/astro
- Licence: MIT (reported).
- Verdict: **Adopt if the static-site framework is not already selected**.

#### What it does

Astro content collections offer typed schema validation for Markdown and MDX frontmatter. The official blog example uses file-based content loading and schema definitions.

#### Reusable file

[`examples/blog/src/content.config.ts`](https://github.com/withastro/astro/blob/main/examples/blog/src/content.config.ts) — example of validated content collections.

#### Adaptation for Claude Code

Define a common base content schema and type-specific requirements for papers, reports, tutorials, notes and reviews. Apply validation before PR creation and again in CI. If the existing static site uses another framework with equivalent schema support, use that rather than migrating solely for this capability.

#### Risks

Frontmatter validity establishes structural correctness only. It cannot establish scientific soundness, actual artifact accessibility or independent reproducibility. Keep the evidence validator and publication review separate from the static-site build.

### 6.3 Rank 3 — Create Pull Request

- Repository: https://github.com/peter-evans/create-pull-request
- Licence: MIT (reported).
- Verdict: **Adopt for automated GitHub workflow mechanics**.

#### What it does

Mature GitHub Action for creating PRs from repository workspace changes, including base/head branch handling and Git configuration.

#### Reusable files

- [`action.yml`](https://github.com/peter-evans/create-pull-request/blob/main/action.yml) — action interface.
- [`src/create-pull-request.ts`](https://github.com/peter-evans/create-pull-request/blob/main/src/create-pull-request.ts) — implementation of PR creation and workspace handling.

#### Adaptation for Claude Code

For local authoring, the approved `git` and GitHub CLI tools may be sufficient. Use this action if the contribution is assembled in CI or if it materially simplifies the existing submission process. Generate the PR body from validated contribution metadata and a standard template.

#### Risks

Configure token scopes, branch protection and triggering of subsequent review workflows explicitly. Do not grant unnecessary repository-wide privileges. Ensure the action and the model cannot bypass required merge checks or modify protected review policy.

### 6.4 Recommended Contribute workflow

```mermaid
flowchart TD
    A[Contribution workspace] --> B[Validate metadata and required artifacts]
    B --> C[Check secrets, sensitive information and access policy]
    C --> D[Validate artifact links and provenance]
    D --> E[Create branch, commit and pull request]
    E --> F[Independent Judge and deterministic checks in CI]
    F -->|Pass required checks| G[Merge according to repository policy]
    F -->|Fail or escalate| H[Return actionable review findings]
    G --> I[Static-site build and publication]
```

Contribute should accept any compliant package, regardless of whether Write generated it. It should not silently rewrite material research claims as part of submission. Report errors and missing evidence to the author. Use standard Git mechanics, content schemas and predictable paths. The PR is a submission, not an acceptance decision; Judge and repository protection enforce publication policy.

---

## 7. Additional standards and supporting systems

### 7.1 Contribution classification and originality

Do not classify contributions on one linear hierarchy from low quality to high quality. Publisher and conference conventions distinguish original research, reviews, methodology articles and brief communications; Diátaxis separately distinguishes instructional and explanatory documentation. Contribution type describes the purpose and structure. Originality describes the nature of the intellectual contribution. Evidence quality describes whether the material claims are supported. These are different dimensions.

#### External references

| Reference | What to study |
|---|---|
| [Nature Methods content types](https://www.nature.com/nmeth/content) | Novel methods, tools, practical improvements and different article forms |
| [Springer Nature article types](https://www.springernature.com/in/authors/campaigns/writing-a-manuscript/references-article-types) | General research classification |
| [Frontiers article types](https://www.frontiersin.org/for-authors/where-to-publish/article-types) | Original research, methodology and reviews |
| [Diátaxis](https://diataxis.fr/) | Tutorials, how-to guides, reference and explanatory documentation |

These are reference standards, not a claim that the proposed enterprise taxonomy is an existing publisher standard. Check publisher terms before reproducing substantial text.

#### Proposed enterprise contribution taxonomy

| Type | Originality expectation | Required evidence |
|---|---|---|
| Original research paper | New method, finding or research insight | Full methodology, experiments, appropriate baselines, actual results, limitations, artifacts and citations |
| Technical report | New evidence or insight within an enterprise context; academic novelty not required | Implementation, analysis, evidence supporting decisions, limitations and reproduction instructions |
| Reproduction report | Methodological novelty not required | Original method, target findings, reproduced results, deviations, discrepancies and reproducible setup |
| Tutorial | Research novelty not required | Working examples, prerequisites, expected outputs and tested instructions |
| Literature review | Useful synthesis of existing research | Sources, search methodology, comparative analysis, evidence for conclusions and search limitations |
| Technical note | Small, specific, useful observation | Minimal supporting example, artifact or evidence sufficient for the claim |

#### Proposed originality metadata

| Label | Category | Meaning |
|---|---|---|
| N0 | Explanation | Communicates established knowledge |
| N1 | Reproduction | Independently verifies or attempts to verify existing work |
| N2 | Application | Applies an established method to a new problem or enterprise context |
| N3 | Extension | Makes a meaningful, evidenced improvement to an existing method |
| N4 | Original research | Introduces a substantively new method or finding |

This scale is proposed, not validated. A contribution may combine categories; the author should explain the basis for the label and Judge should assess whether it is justified. Do not automatically reward N4 over N1 or make publication contingent on methodological novelty. A well-executed N1 reproduction can deliver more value than a poorly evidenced N4 paper. Originality should not be used as a proxy for complexity, quality or staff performance.

### 7.2 Reproducibility and artifact evaluation standards

| Standard | Relevance |
|---|---|
| [NeurIPS Paper Checklist](https://neurips.cc/public/guides/PaperChecklist) | Experimental details, assumptions, uncertainty, limitations, ethics and reproducibility |
| [NeurIPS 2026 Main Track Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook) | Reviewer expectations and research integrity |
| [ACM Artifact Evaluation — ASE 2026](https://conf.researchr.org/track/ase-2026/ase-2026-artifact-evaluation) | Artifact availability, functionality and reusability |
| [ACM SIGMOD Artifact Evaluation 2026](https://reproducibility.sigmodconf.hosting.acm.org/2026/) | Independent reproduction and reproduction reports |
| [JOSS Review Checklist](https://github.com/openjournals/joss/blob/main/docs/review_checklist.md) | Software quality, usability and documentation requirements |

The important distinction is between supplying artifacts, verifying that they function, and independently reproducing the findings. The report did not sufficiently inspect dedicated model card and datasheet repositories to recommend a specific implementation. Treat these as a separate research follow-up, particularly for ML models and datasets used by multiple contributions.

#### Proposed internal publication badges

| Badge | Requirement |
|---|---|
| Artifacts available | Required code, methodology and evidence are accessible to appropriately authorised staff. |
| Artifacts verified | Required scripts, tests and documented execution paths have been checked. Record what was executed and by whom. |
| Results reproduced | An independent actor has rerun the experiment and verified its central findings using specified tolerances and conditions. |

These are internal badges inspired by artifact evaluation standards, **not official ACM certifications**. Do not award the highest badge simply because the author supplied a working script. Distinguish author execution from independent reproduction, and state the scope of the badge: code, dataset version, environment, result tolerance and contribution revision.

#### Enterprise data constraints

Data availability inside a bank does not imply public availability or even unrestricted staff access. Use approved dataset identifiers, version/snapshot references, access procedures, schema documentation, lineage and relevant configuration rather than copying restricted data into a static-site repository. Synthetic or redacted examples may demonstrate usability, but must not be described as reproducing results from the original data unless the reproduction actually used the required data. Derived outputs can themselves contain sensitive information. Apply information classification to results, plots, logs, prompts, code and metadata as well as raw data. When an authorised independent rerun is impossible, record the limitation and avoid awarding a reproduced-results badge.

### 7.3 Contributor reputation and leaderboard systems

The original research found useful references but not a fully verified, credible, permissively licensed turnkey reputation system suitable for this use case.

| Reference | Value | Limitation |
|---|---|---|
| [All Contributors](https://github.com/all-contributors) | Recognises many contribution types, including documentation and reviewing. Useful for recording participation beyond authorship. | Not a verified turnkey quality-weighted enterprise leaderboard for this project. |
| [CRediT Contributor Role Taxonomy](https://credit.niso.org/) | Established 14-role research contributor taxonomy, including methodology, software, validation, visualisation and writing/editing. | A role taxonomy, not a points system. |
| [Top Contributors Action](https://github.com/marketplace/actions/top-contributors-action) | Configurable points for GitHub activities including PRs and reviews. | Underlying repository, licence and source files were not sufficiently verified for adoption. |

**Recommendation:** Start with a lightweight event-based system using GitHub events and CRediT-inspired roles. Record authorship, substantive review, independent reproduction and accepted corrections. Avoid introducing a separate reputation platform until the contribution workflow is operating.

Illustrative points configuration, not recommended final weights:

| Event | Example points |
|---|---:|
| Published contribution | 20 |
| Substantive review | 10 |
| Independent reproduction | 15 |
| Accepted correction | 5 |

Illustrative fictional example from the prior analysis:

| Contributor | Published | Substantive reviews | Reproductions | Accepted corrections | Example points |
|---|---:|---:|---:|---:|---:|
| A | 3 | 2 | 1 | 2 | 105 |
| B | 1 | 5 | 3 | 0 | 115 |
| C | 2 | 3 | 0 | 4 | 90 |
| D | 0 | 6 | 4 | 1 | 125 |

This example demonstrates that independent verification and reviewing can be recognised as valuable work even when an employee publishes fewer papers. Weight meaningful actions and accepted outcomes, not raw activity counts. Prevent duplicate credit for retries, self-review, trivial comments or repeated publication of essentially identical material. Avoid treating an unvalidated point scheme as a staff performance ranking. The numbers and contributors above are illustrative only.

---

## 8. Gaps — what the project must build itself

The search suggests the distinctive problem is integrating enterprise context, research-grade evidence, independent review and knowledge publishing. The following are genuine gaps in the inspected shortlist, not proof that no such implementation exists anywhere.

| Gap | Priority | Build requirement | Existing reference |
|---|---|---|---|
| Contextual paper interpretation | High | Map research methods and assumptions to an existing internal workflow/codebase | K-Dense, PaperQA2, STORM |
| Existing-codebase adaptation | High | Implement research ideas without generating unrelated repositories | ReproAgent, Paper2Code |
| Common evidence contract | Critical | Versioned representation of sources, claims, methods, code, data, results and provenance | K-Dense, Sakana v3, PaperBench |
| Contribution classifier | High | Identify type and originality independently | Publisher classifications, Diátaxis |
| Type-specific writing templates | Medium | Papers, reports, tutorials, notes, reproductions, reviews | K-Dense, Sakana v3, STORM, JOSS |
| Embedded writing evaluator | High | Evidence-aware critique and bounded revision | K-Dense; Academic Research Skills as reference only |
| Independent Judge | Critical | Fresh-context evaluation isolated from the author/writer | K-Dense Peer Review, PaperBench |
| Judge calibration | Critical | Human-labelled enterprise benchmark, both error directions, held-out tests | Claude Skills Research, JudgeEval, Promptfoo |
| Secure CI merge gate | Critical | Trusted rubric, protected configuration and deterministic policy | Claude Code Action plus custom controls |
| Restricted-data reproducibility | Critical | Reproduction with approved access and truthful status reporting | Artifact-evaluation standards, PaperBench |
| Contributor reputation | Medium | Quality-weighted authorship, review and reproduction events | All Contributors, CRediT |
| Enterprise governance | Critical | Information classification, least privilege, auditability and access management | Internal policy, not solved by the shortlisted repositories |

### 8.1 The most important shared component: a versioned evidence contract

All five skills must remain independently usable. A shared evidence format helps them interoperate without shared conversation state, mandatory sequencing or a heavyweight runtime. Define this before implementing the full skill set.

```mermaid
flowchart TD
    R[Read] --> E[Versioned evidence contract]
    I[Implement] --> E
    W[Write] <--> E
    U[Existing user-supplied work] --> E
    E --> J[Independent Judge]
    E --> C[Contribute]
    C --> P[Pull request]
    P --> J
```

A user can supply a paper to Read, an idea and repository to Implement, existing results to Write, a compliant package to Judge, or a completed contribution to Contribute. The shared contract specifies what artifacts mean; it is not a requirement that all other skills ran before the current skill.

#### Proposed contribution workspace

```text
contribution/
├── article.md             # Publishable content and validated frontmatter
├── evidence.yaml          # Evidence manifest, source identifiers, provenance
├── claims.json            # Claim-to-evidence mapping
├── methodology.md         # Methods, assumptions, experimental design
├── references.bib         # References and verification status
├── code/                  # Approved experiment and analysis scripts or references
├── results/               # Approved raw/processed outputs or access-controlled references
├── figures/               # Visualisations generated from recorded evidence
├── reviews/               # Review artifacts (trusted CI may store independently)
├── environment.lock       # Reproducible dependency/configuration information
└── reproduce.sh           # Approved reproduction entry point or equivalent
```

This is a proposed conceptual structure, not a fixed mandatory directory layout. Not every contribution needs every file; the required artifacts depend on type and claims. A tutorial might need working examples and expected output but not an ablation experiment. A technical note might need only a source reference and a small test. An original empirical paper may need extensive method, environment, result and data references.

#### Evidence contract contents

| Component | Purpose |
|---|---|
| Contribution identity | Stable ID, version, type, title, contributors and originality classification |
| Sources | Paper/document/code references, versions or hashes, relevant passages or locations, verification status |
| Claims | Stable claim IDs, wording, evidence references and support status |
| Methodology | Research question, assumptions, baseline, experimental design, configuration and limitations |
| Code | Repository, commit, file paths, approved executable entry points |
| Data | Authorised dataset identifier, version/snapshot, access mechanism, schema and classification |
| Environment | Dependencies, model versions, configuration and reproducibility requirements |
| Results | Run identifiers, actual outputs, metric definitions, units, uncertainty and evidence provenance |
| Reproduction | Commands, prerequisites, expected outputs, tolerances, scope and actual reproduction status |
| Review | Versioned rubric, exact evaluated commit, scorecard and decision provenance |

Recommended constraints: stable references must resolve; unknown evidence remains explicitly unknown; no claimed execution without an actual run record; material claim changes require corresponding evidence validation; a review must apply to the exact candidate content; restricted artifacts are referenced rather than copied when policy requires it. The author's own evidence manifest is not a trusted attestation; independent validation checks it against the submitted artifacts.

### 8.2 Minimal skill packaging

Prefer a small, native Claude Code plugin with independently executable skill entry points and a small shared resource folder, rather than creating another multi-agent runtime. This layout is illustrative, not a claim about a particular required Claude plugin directory structure:

```text
research-workflow-plugin/
├── skills/
│   ├── read/SKILL.md
│   ├── implement/SKILL.md
│   ├── write/SKILL.md
│   ├── judge/SKILL.md
│   └── contribute/SKILL.md
├── shared/
│   ├── schemas/
│   ├── rubrics/
│   ├── templates/
│   └── validators/
├── evals/
│   └── judge/             # Versioned evaluation cases and scoring harness
└── provenance/            # Upstream licences, pinned revisions and adaptation notes
```

The exact plugin layout should be confirmed against the approved Claude Code version. Each skill needs explicit inputs, outputs, preconditions, failure behaviour and allowed tools. Shared resources should be versioned and independently discoverable; they must not require hidden conversation state. The CI Judge must load a trusted copy, not a version supplied by the submission.

---

## 9. Top five overall: prioritised extraction targets

| Rank | Repository | Principal reason | First files to inspect/extract |
|---:|---|---|---|
| 1 | [K-Dense Scientific Agent Skills](https://github.com/K-Dense-AI/scientific-agent-skills) | Best broad starting point for portable research instructions, evidence-grounded writing and peer review | `skills/literature-review/SKILL.md`, `skills/scientific-writing/SKILL.md`, `skills/peer-review/SKILL.md` and referenced helpers |
| 2 | [Sakana AI Scientist v3](https://github.com/SakanaAI/AI-Scientist-v3) | Strong coding-agent experiment lifecycle and standalone evidence-grounded writing, with a permissive licence | `src/prompts/paper_standalone.md`, `src/prompts/paper.md`, `docs/usage.md`, experiment-stage prompts |
| 3 | [ReproAgent](https://github.com/kernel-14/ReproAgent) | Persistent implementation contracts prevent research requirements from disappearing during long-running implementation | `reproagent/pipeline/paperbench_cli.py`, contract and validation helpers |
| 4 | [Claude Skills Research](https://github.com/chgagne/claude-skills-research) | Native Claude skills with lightweight citation verification and unusually relevant evaluation calibration guidance | `verifying-bibliography/SKILL.md`, `CALIBRATION.md`, `reviewing-paper-sources/SKILL.md` |
| 5 | [PaperBench](https://github.com/openai/frontier-evals/tree/main/project/paperbench) | Granular research reproduction requirements and human-labelled judge evaluation design | PaperBench README, JudgeEval README, reproduction conventions and grader source |

**Honourable mention:** Academic Research Skills ranks very highly on architecture alone, but its non-commercial licence prevents inclusion in the recommended enterprise source reuse set. JOSS is the strongest institutional publication reference and should be studied even though it is not in the top five general-purpose extraction targets. Claude Code Action and Git PR tooling are infrastructure enablers rather than core research-methodology sources.

---

## 10. Recommended development order

Do not assume the five skills must be developed in the same order as their typical use. The platform can deliver value from employees' existing work before automated literature research and experimentation exist. Establish what a valid contribution looks like, then build the shortest path from existing evidence to publication.

| Phase | Deliverable | Reason and indicative completion criterion |
|---|---|---|
| 0 | Evidence contract and contribution taxonomy | Agree on the minimum viable contribution package, required evidence by type and explicit unknown/failure states. Validate several representative existing contributions. |
| 1 | Judge | Define acceptance policy, deterministic checks and an advisory AI reviewer. Establish an initial labelled evaluation dataset and measure disagreement; do not activate an uncalibrated subjective merge gate. |
| 2 | Write | Turn real user-supplied results into traceable drafts with type-specific templates and a bounded evaluator loop. Demonstrate no invention of missing results. |
| 3 | Contribute | Validate, submit, review and publish through Git. Configure required integrity/security checks and protected review policy. |
| 4 | Read | Provide evidence-grounded paper understanding and relevance mapping to actual internal code and workflows. |
| 5 | Implement | Add research-to-existing-code experimentation, execution, validation and evidence generation with controlled permissions and budgets. |

Phases are a recommended order, not a requirement that all calibration is completed before the first writing prototype. Small representative contribution fixtures can be used to develop Judge and Write iteratively. The first release can hard-block deterministic integrity and security failures while model-based scores remain advisory. Promote subjective score failures to a mandatory merge gate only after sufficient evaluation and governance approval. This is a deliberate staged interpretation of the user's eventual requirement that failing scores block the merge; the target state is unchanged.

### What not to build initially

- A complete autonomous research organisation with multi-agent teams, long-running autonomous discovery and shared memory.
- A second general-purpose RAG system merely because existing literature-review repositories use one.
- A heavyweight evaluation service if a native skill, deterministic validator and small offline calibration harness suffice.
- A separate PR-management agent when Git and a predictable submission template are adequate.
- A complex gamified reputation platform before genuine contribution/review events and quality policies exist.
- A separate schema for every tiny variation of technical writing; start with a common base and a few type-specific requirements.

---

## 11. Enterprise reuse and verification worklist

Before treating the shortlist as approved source, the implementation team should perform a small, auditable extraction pass. This is outstanding work, not a claim that it was completed in the original research or in this export.

| Check | Required action |
|---|---|
| Maintenance | Confirm latest default-branch commit SHA and date, recent releases/issues and maintenance status. The original investigation could not reliably obtain exact dates. |
| Source validation | Open each exact source file, confirm the paths and contents, and inspect referenced scripts not yet read. Pin the revision used. |
| Licence | Confirm the licence at that revision, file-level exceptions, attribution obligations, dependency and model-weight licences, and any third-party assets. Exclude NC/custom-licensed source absent clearance. |
| Extraction | Identify exact reusable prompts, schemas, control-flow definitions and small scripts; do not clone an entire framework into the plugin by default. |
| Claude adaptation | Replace hard-coded provider calls with the approved Claude interface. Test each skill independently without another skill's session history. |
| Offline/network behaviour | Identify model downloads, telemetry, external search, package fetching and hosted services. Verify approved access or local alternatives. |
| Security | Restrict agent permissions, sandbox untrusted code, isolate CI review, protect rubrics and avoid external disclosure of proprietary documents. |
| Scientific validity | Test claims against actual artifacts, check negative cases, compare execution outputs and distinguish code completion from reproduction. |
| Evaluation | Build a representative human-labelled dataset and validate Judge before a subjective merge gate. Record failures, uncertainty and model/rubric versions. |
| Provenance | Maintain source repository URL, exact commit, source path, licence, attribution notices, description of modifications and approval status for each imported component. |

Suggested extraction manifest fields: `repository`, `commit_sha`, `commit_date`, `source_path`, `licence`, `inspection_status`, `reuse_decision`, `destination_path`, `changes_required`, `network_dependencies`, `approval_status`, `test_status`.

### Explicit unresolved items

- Exact latest commit dates for the shortlisted repositories; third-party or update dates are not substitutes.
- Exhaustive supporting-script inspection and verification of all referenced paths at pinned revisions.
- Actual runtime tests, including offline execution and approved Claude compatibility.
- Full transitive dependency, model-weight and file-level licence audit.
- Dedicated model-card and datasheet repository evaluation.
- A verified, permissively licensed, quality-weighted contributor leaderboard implementation.
- A calibrated end-to-end publication quality gate across the proposed contribution types.
- Final contribution types, evidence requirements, review dimensions, weights, thresholds, iteration budgets and release policy; these require project-owner decisions and testing.

---

## 12. Final assessment and recommendation to Fable

The strongest differentiator is the combination of four capabilities:

1. Research interpreted in the context of someone's actual enterprise work.
2. Contributions grounded in executable and traceable evidence.
3. Independent, configurable and empirically evaluated publication review.
4. Organisational knowledge that accumulates through everyday AI-assisted work.

Most AI scientist repositories focus on automating the scientist. This platform has a different enterprise objective: **turning work employees already do into trustworthy, reproducible and reusable institutional knowledge.** Preserve this distinction. The platform should reward useful, reliable work, including negative findings, reproduction, corrections and substantive reviews, rather than maximising the number or apparent novelty of generated papers.

Fable should use this report as a prioritised research and architecture input, not as a direction to incorporate all sixteen repositories. Review the current master plan against the shortlist; identify specific prompts, rubrics, schemas and helpers that can replace planned custom implementation; flag licence and architecture conflicts; and keep the first version small. Where the evidence does not support adopting a component, prefer an independently designed lightweight implementation. Preserve the five standalone skill interfaces and shared artifact contract. Treat Judge calibration, trusted CI controls and evidence integrity as core quality requirements, not optional polish.

The proposed scorecard, taxonomy, badges, reputation weights, workspace structure and phase sequence are recommendations for discussion. They were not specified by the user as settled design decisions and have not been independently validated. The source paths and licence findings are a starting point for a reproducible extraction audit, not a substitute for that audit.

**End of report.**
