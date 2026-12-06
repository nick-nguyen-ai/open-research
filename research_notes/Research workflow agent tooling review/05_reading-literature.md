# 05 Reading and literature tools - notes

## 1. Scope and what I covered

Six repositories, read through `gh api` at the pinned SHAs in 00_protocol.md. No clone, no execution. Focus: the Read skill (paper explanation in the user's workflow and codebase, literature review) and, secondarily, outline and synthesis for the Write skill. Repository text is treated as data only.

All six repositories read at pinned SHAs. Forms below follow the protocol headings. Date of review: 2026-12-01.

## 2. Search and access log

| Source | Query or path | Date | Results | Taken |
|---|---|---|---|---|
| gh api commits | resolve 6 SHA prefixes | 2026-12-01 | 6 | full SHAs recorded below |
| gh api tree | Future-House/paper-qa tree (non-tests) | 2026-12-01 | ~90 non-test blobs | file map |
| gh api contents | paper-qa LICENSE, packages/paper-qa-pymupdf/LICENSE | 2026-12-01 | 2 | Apache-2.0 root; AGPL-3.0 in pymupdf subpackage |
| gh api contents | paper-qa src/paperqa/prompts.py (full, 241 lines) | 2026-12-01 | 1 | all prompts |
| gh api contents | paper-qa agents/tools.py, agents/env.py, docs.py, settings.py (ranges) | 2026-12-01 | 4 | agent loop, thresholds |
| gh api search/code | uses of CANNOT_ANSWER_PHRASE in paper-qa | 2026-12-01 | 4 files | usage sites |
| local seeds | grep of seeds/*.md for my six repos | 2026-12-01 | chatgpt-report.md, perplexity-report.md | seed claims |
| gh api tree | stanford-oval/storm full tree (filtered) | 2026-12-01 | about 45 code blobs | file map |
| gh api contents | storm LICENSE, README (grep), engine.py 128-170, modules/persona_generator, knowledge_curation, outline_generation, article_generation, article_polish; collaborative_storm/modules expert_generation, costorm_expert_utterance_generator, grounded_question_generation, grounded_question_answering, information_insertion_module, knowledge_base_summary | 2026-12-01 | 14 files | all signatures |
| gh api tree | assafelovic/gpt-researcher (filtered for prompts, multi_agents) | 2026-12-01 | about 50 | file map |
| gh api contents | gpt-researcher LICENSE, gpt_researcher/prompts.py (213-352, 399-520), multi_agents/agents reviewer, reviser, draft_review, fact_review, plan_review, fact_checker, editor, writer, orchestrator, multi_agents/README, .claude/SKILL.md (head only) | 2026-12-01 | 14 files | roles, loop |
| gh api tree and contents | AkariAsai/OpenScholar tree, LICENSE, retriever/contriever/LICENSE, training/LICENSE, README, retriever/README, src/open_scholar.py (run, feedback, attribution), src/instructions.py (selected ranges) | 2026-12-01 | 9 | pipeline, prompts, licences |
| gh api tree and contents | docling-project/docling tree (2047 paths, filtered), LICENSE, README (grep), docs/concepts/serialization.md, docling_document.md, docs/usage/advanced_options.md, enrichments.md, supported_formats.md, model_catalog.md (grep), docs/faq/index.md, docling/datamodel/layout_model_specs.py and pipeline_options.py (grep) | 2026-12-01 | about 14 | formats, offline, models |
| gh api tree and contents | MassEast/paper-agent tree, LICENSE, app/prompts.py (full), app/chat.py (grep), README (grep), AGENTS.md (headings) | 2026-12-01 | 6 | prompts |
| gh api commits and repos | head SHAs, commit counts via pagination Link header, open issue counts, for all six | 2026-12-01 | 6 | maintenance data |

## 3. Extraction forms

## Future-House/paper-qa

- Full SHA inspected: c692d0dfeac4a0296599f7fe21a253a58b7ac12a (2026-10-26)
- Licence (from LICENSE file, with path): Apache-2.0, `LICENSE` (root, 11341 bytes, Apache text confirmed) | other licence notices found: sub-packages `packages/paper-qa-docling`, `-nemotron`, `-pypdf` carry 11341-byte LICENSE files (same size as Apache text, content not individually opened); `packages/paper-qa-pymupdf/LICENSE` is GNU AGPL v3 (opened, first lines confirm). Avoid that subpackage.
- Owner credibility: FutureHouse (non-profit AI-for-science lab; GitHub org). Linked papers are in the README (PaperQA2, "Language agents achieve superhuman synthesis of scientific knowledge"); I did not open the README citation block, so venue/URL not verified here. `CITATION.cff` exists (1768 bytes, not opened).
- Maintenance: last commit 2026-10-26; about 939 commits (from GitHub pagination of the commits list); 166 open issues (includes PRs per GitHub count); created 2023-02-05; 9721 stars per protocol.
- What it is: A Python library and CLI for retrieval-augmented question answering over a corpus of scientific PDFs/text. It chunks documents, retrieves by embedding, has an LLM summarise each chunk against the question with a relevance score, and then writes a cited answer from the top summaries. An agent wrapper (tool-calling LLM) decides when to search, gather evidence, answer, reset or finish.
- Architecture: Four default tools (`paper_search`, `gather_evidence`, `gen_answer`, `complete`) plus optional `reset` and `clinical_trials_search`, in `src/paperqa/agents/tools.py`. Evidence = per-chunk "contexts" (summary + 0-10 score). Answer step uses only top-scored contexts (`answer_max_sources=5`, `evidence_k=10`, cutoff score >= 1).
- Runtime dependencies: LiteLLM (any provider), `lmi` embedding models, `aviary` environment framework, a vector store (numpy default), optional external metadata clients (Crossref, OpenAlex, Semantic Scholar, Unpaywall; `src/paperqa/clients/`). Default models are hosted-LLM names via settings (not verified which default). No GPU needed. Python only; not directly a "skill".

### Prompts in `src/paperqa/prompts.py` (read in full, 241 lines)

Licence is Apache-2.0 so short excerpts are allowed.

1. **Evidence summarisation + relevance scoring (plain text mode)** `summary_prompt` (lines 6-17). Inputs: citation, excerpt text, question, summary_length (default "about 100 words"). Instructs: summarise to give evidence, do not directly answer; keep specific numbers, equations, direct quotes in quotation marks; reply "Not applicable" if irrelevant; end with an integer 1-10 relevance score on a new line, no explanation (comment at line 14 says 1-10 not 0-10 because "Not applicable" covers zero).
2. **Evidence summarisation, JSON mode (the default, `use_json=True`)** `summary_json_system_prompt` (108-119) and the multimodal variant (120-136, adds a boolean `used_images`). Output `{"summary": "...", "relevance_score": 0-10}`; if the excerpt is irrelevant, summary empty and score 0. The system prompt tells the model its summary "combined with many others" feeds the answer model, so the summariser is writing for a downstream consumer. User message template `summary_json_prompt` (3-5): "Excerpt from {citation} --- {text} --- Question: {question}". A tolerant parser in `src/paperqa/core.py` repairs fractions ("8/10" becomes 8, "3/5" becomes 6), renamed score keys, and falls back to regex extraction.
3. **Table-aware excerpt** `text_with_tables_prompt_template` (19-23): appends markdown tables from the same citation, "If the markdown is poorly formatted, defer to the images."
4. **Answer generation with citation constraints** `qa_prompt` (52-69) plus `CITATION_KEY_CONSTRAINTS` (38-50). Key rules: answer only from the supplied context; cite with opaque keys at sentence ends; "Only cite from the context above and only use the citation keys from the context"; scientific-article style, concise; "This answer will be used directly, so do not add any extraneous information"; answer length default "about 200 words, but can be longer". Citation constraints give valid examples (`(pqac-d79ef6fa, pqac-0f650d59)`) and a list of invalid ones (using "and", semicolons, hyphenated, author-year, page prefixes). The keys are hash-like ids rather than author names, which prevents the model inventing author-year citations; they are later translated to MLA parentheticals in the formatted answer (`PromptSettings.EXAMPLE_CITATION`, settings.py ~line 397-399).
5. **Cannot-answer behaviour** Three layers. (a) Prompt: "If the context provides insufficient information reply "I cannot answer."" (`CANNOT_ANSWER_PHRASE`, line 28; used in qa_prompt lines 57-58). (b) Code short-circuit in `docs.py aquery` (about lines 650-652): if the serialised context is empty (length <= `EMPTY_CONTEXTS`), no LLM call is made and the answer is "I cannot answer this question due to having no papers / insufficient information." (c) Comment at prompts.py lines 25-27 states the sentinel should lead to the agent calling `complete` with `has_successful_answer=False`; the actual linkage is via the agent LLM reading the answer text, not a string match in code (I only found the phrase used in prompts.py and docs.py plus tests; mechanism beyond the comment not verified).
6. **Iterating on a prior answer** `answer_iteration_prompt_template` (30-36): new answer may only use context keys present in the new context, not keys from the prior answer.
7. **Paper selection** `select_paper_prompt` (71-81): pick keys of relevant, reputable, timely papers, "None" allowed.
8. **Citation formatting** `citation_prompt` (MLA, "Do not fabricate a DOI") and `structured_citation_prompt` (extract title/authors/doi JSON, null when absent) lines 83-99.
9. **System prompt** `default_system_prompt` (101-105): direct concise tone, expert audience, define ambiguous acronyms first.
10. **Agent system/reset prompt** `env_reset_prompt` (142-150): "Use the tools to answer the question: {question}. When the answer looks sufficient, terminate by calling complete. If not sufficient and you have tried several times with different evidence, terminate by calling complete. Current status: {status}".
11. **Multimodal enrichment prompts** `individual_media_enrichment_prompt_template` and `full_page_enrichment_prompt_template` (171-241): describe a figure/table/formula/page image for later QA, preserving figure numbers, legends, colours, and label output as `RELEVANT:` or `IRRELEVANT:` (logos, decoration, garbled scans flagged). Good model of how to triage figures.
12. **Eval prompts** (153-162) for LitQA multiple choice grading.
13. **Context serialisation** `CONTEXT_OUTER_PROMPT` "{context_str}\n\nValid Keys: {valid_keys}" and inner `"{name}: {text}\nFrom {citation}"` (164-167): the model is shown the list of valid keys, a cheap guard against invented citations.

### How the agent loop decides to search more versus answer

There is no hard-coded policy in Python; the decision is the tool-calling LLM's, steered by tool docstrings and a status string.
- Status string after every tool: `Status: Paper Count=.. | Relevant Papers=.. | Current Evidence=.. | Current Cost=$..` (`tools.py` lines 27-34). Relevant means summary score above 0.
- `paper_search` docstring: "invoke this tool when just beginning or when unsatisfied with the current evidence"; repeat same query max twice to page deeper.
- `gather_evidence` docstring: use right after paper count rises; useless if paper count is zero (raises `EmptyDocsError`). It runs retrieval for a sub-question, summarises chunks, and shows only the top `agent_evidence_n` (default 1) contexts to the agent.
- `gen_answer` docstring: "Aim for at least five pieces of evidence from multiple sources before invoking this tool", "may fail, indicating that better or different evidence should be found".
- `reset`: clear all evidence when repeated failures suggest the evidence is unsuitable.
- `complete(has_successful_answer)`: terminate; True only if the answer addresses all parts of the task, otherwise False to flag unsureness.
- Hard stops in `env.py step()` (about lines 295-340): done when `complete` is called, or when `max_answer_attempts` (default None, i.e. no cap) is exceeded, in which case success is recorded as None. Wall-clock `agent.timeout` default 500 s.
So: search when evidence count/quality is low; answer when about 5 relevant contexts from multiple papers exist; finish when the answer covers all parts; reset or re-search if repeated answers say "I cannot answer".

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| src/paperqa/prompts.py | 3-17, 108-119 | Evidence summary with 0-10 relevance score, JSON and plain variants | Read (literature review, QA over a paper) | adapt |
| src/paperqa/prompts.py | 28, 38-69, 164-167 | Citation-constrained answer prompt, opaque keys, valid/invalid citation examples, "I cannot answer" abstention | Read, Write (evidence-backed claims), Judge (citation check idea) | adapt |
| src/paperqa/prompts.py | 142-150 and agents/tools.py 109-440 | Agent tool docstrings and status string that steer search-vs-answer | Read (literature review loop) | adapt as plain instructions |
| src/paperqa/prompts.py | 171-241 | Figure/table/page enrichment with RELEVANT/IRRELEVANT label | Read (single-paper deep reading) | adapt |
| src/paperqa/settings.py | 98-140 | Defaults: evidence_k=10, score cutoff 1, answer_max_sources=5, summary ~100 words, answer ~200 words | Read | idea only (numbers) |
| src/paperqa/core.py | 19-120 | Tolerant JSON parsing of LLM relevance score | Any scripted pipeline | idea only |

Example excerpt (Apache-2.0, `src/paperqa/prompts.py` 56-61):
```
"Write an answer based on the context. "
"If the context provides insufficient information reply "
f'"{CANNOT_ANSWER_PHRASE}." '
"For each part of your answer, indicate which sources most support "
"it via citation keys at the end of sentences, like {example_citation}. "
"Only cite from the context above and only use the citation keys from the context."
```

### Fit to the five skills
Read: strong for citation-grounded answering and literature-review evidence gathering; no codebase or workflow mapping (see cross-cutting).
Implement: none.
Write: weak - the answer prompt style and citation-key discipline are reusable for evidence-backed claims.
Judge: weak - could inspire a "every claim cites a valid key" check; no rubric.
Contribute: none.

### What must change to use it in a coding-agent skill
Strip the library: keep the prompt text and the status-and-tools loop as plain instructions. The coding agent reads the PDFs itself, so "contexts" become a notes file with one entry per excerpt (key, quote, 0-10 score, page). Replace opaque keys with stable local ids (for example `[P3-s2]`) and tell the agent to run a final script that confirms every cited id exists. Add a rule that "I cannot answer" becomes an explicit "evidence insufficient" result in the write-up.

### Risks and unknowns
- The pymupdf sub-package is AGPL-3.0; do not vendor it. Root package is Apache-2.0.
- Per-chunk summarisation scored by an LLM is costly and noisy; scores are self-reported by the model.
- The abstention path depends on the agent LLM noticing the sentinel; no code enforces it (not fully verified).
- README and CITATION.cff not opened, so paper venue is not verified.

### Seed claims checked
- chatgpt-report: "PaperQA2 evidence-grounded answering; extract context-grounded answering, citation constraints and insufficient-evidence handling from prompts.py" - confirmed; the file exists and contains all three.
- Seed license "Apache-2.0, unverified" - confirmed from LICENSE file (root); sub-package pymupdf is AGPL, which the seed did not mention.

### Verdict: adapt - best source for citation-grounded answering with abstention; take the prompts and loop design as plain instructions, not the library.

## stanford-oval/storm

- Full SHA inspected: fb951af7744dab086e34962e9bc6fe878e145f83 (2025-09-30)
- Licence (from LICENSE file, with path): MIT, `LICENSE` ("Copyright (c) 2024 Stanford Open Virtual Assistant Lab") | other licence notices found: none seen in the tree (no per-directory LICENSE files; no weights or data shipped).
- Owner credibility: Stanford OVAL lab. STORM paper https://arxiv.org/abs/2402.14207 (README says presented at NAACL 2024); Co-STORM paper https://www.arxiv.org/abs/2408.15232 (README says accepted to EMNLP 2024 main). Venue statements are from the README, not independently checked.
- Maintenance: head commit 2025-09-30 (about 14 months before review date); about 238 commits; 126 open issues. Effectively slow or dormant.
- What it is: A Python pipeline that writes a Wikipedia-style, cited long-form article on a topic from scratch. Stage 1 simulates conversations between a question-asking "writer" with a perspective and a retrieval-grounded "expert"; stage 2 drafts then refines an outline from those conversations; stage 3 writes each section with inline citations; stage 4 writes a lead and optionally de-duplicates. Co-STORM adds a human-in-the-loop roundtable with a moderator and a mind-map knowledge base.
- Architecture: `knowledge_storm/storm_wiki/engine.py` runner chains four DSPy modules (knowledge curation, outline generation, article generation, polish). Defaults (engine.py 128-170): `max_conv_turn=3`, `max_perspective=3`, `max_search_queries_per_turn=3`, `search_top_k=3`, `retrieve_top_k=3`, `max_thread_num=10`.
- Runtime dependencies: DSPy (prompts are `dspy.Signature` docstrings), LiteLLM since v1.1.0, a retriever (You.com, Bing, Serper, Brave, SearXNG, DuckDuckGo, Tavily, Google, Azure AI Search, or `VectorRM` for user documents, per README lines 19 and 98), Streamlit demo optional. No GPU. The persona stage fetches live Wikipedia pages with `requests`.

### Prompt signatures read (under `knowledge_storm/storm_wiki/modules/` unless noted)

Persona generation (`persona_generator.py`):
- `FindRelatedTopic` (48-53): given a topic, list URLs of Wikipedia pages on closely related subjects, to learn typical aspects and structure.
- `GenPersona` (56-65): given the topic plus the title and table of contents of those related pages, "select a group of Wikipedia editors who will work together", each representing a different perspective, role or affiliation, with a description of focus; numbered format "1. short summary of editor 1: description".
- `StormPersonaGenerator.generate_persona` (134-160) prepends a fixed default persona "Basic fact writer ... broadly covering the basic facts" and keeps at most `max_num_persona` (3) generated personas, so 4 perspectives by default.

Question asking (`knowledge_curation.py`):
- `AskQuestionWithPersona` (139-151): "experienced Wikipedia writer" with a "specific focus", chatting with an expert; ask one question at a time, never repeat a prior question, stay on topic, and end with the exact phrase "Thank you so much for your help!" when nothing is left to ask. Inputs: topic, persona, conversation history. `AskQuestion` (128-136) is the same without a persona (used when perspectives are disabled).
- History handling (`WikiWriter.forward`, 95-125): only the last 4 turns include the expert's answer (citations stripped); older turns keep the question and replace the answer with "Omit the answer here due to space limit."; history capped at 2500 words. This makes the asker build on recent answers while remembering what was already asked.
- `QuestionToQuery` (154-164): turn the question into search-box queries as a "- query" list (max 3 per turn).
- `AnswerQuestion` (167-178): expert answers using gathered snippets, "every sentence is supported by the gathered information", gives the most relevant answer if snippets are off-topic, and if none fits replies with an explicit cannot-answer sentence plus the limitations. Code fallbacks: no results gives "Sorry, I cannot find information for this question" (line 240); uncompleted cited sentences are trimmed.
- `ConvSimulator.forward` (47-81): loop up to `max_turn`; stop on an empty question or the closing phrase. Each persona gets its own loop, run in parallel threads (`_run_conversation`, 286-330).

Outline (`outline_generation.py`):
- `WritePageOutline` (draft from the topic alone, parametric knowledge only) then `WritePageOutlineFromConv` (improve the draft "based on the information learned from an information-seeking conversation"); both use "#", "##", "###" headers, no other text, and do not repeat the topic name. Conversation capped at 5000 words with citations removed; meta turns containing "topic you" are dropped.

Article (`article_generation.py`):
- `WriteSection` (162-176): write one section from the collected information with [1], [2] inline citations, starts with "# section title", no references list. Section-specific retrieval uses the section title and subsection titles as queries over the stored information table (`retrieve_top_k`).

Polish (`article_polish.py`):
- `WriteLeadSection` (56-65): lead stands alone, at most four paragraphs, cited. `PolishPage` (68-72): remove repeated information only, keep citations and header structure (optional; `remove_duplicate=False` by default in `run`).

Co-STORM (`knowledge_storm/collaborative_storm/modules/`):
- `GenerateExpertGeneral` and `GenerateExpertWithFocus` (`expert_generation.py` 6-40): roundtable experts with role plus description; the focused variant asks to consider speakers with opposite stands and different interest parties.
- `GenExpertActionPlanning` (`costorm_expert_utterance_generator.py` 17-39): each expert picks a contribution type: Original Question, Further Details, Information Request, Potential Answer, with a one-sentence note.
- `GroundedQuestionGeneration` (`grounded_question_generation.py` 55-71): choose the next discussion focus from history summary plus available information; must bring a new angle, avoid repetition, push the boundary, flow from the last utterance, and cite [1][2] inline.
- `AnswerQuestion` for Co-STORM (`grounded_question_answering.py` 32-47): same grounding rules, formal style.
- `InsertInformation` and `InsertInformationCandidateChoice` (`information_insertion_module.py` 16-50): walk a topic tree and output `insert`, `step: child`, or `create: new child` to file each piece of evidence in a mind map; `ExpandSection` (316-330) splits an overgrown node into subsections.
- `KnowledgeBaseSummmary` (`knowledge_base_summary.py`): brief summary of the tree so far.
- Moderator override: after N consecutive expert answering turns (`moderator_override_N_consecutive_answering_turn`, engine.py ~245) the moderator speaks and generates a new grounded question (engine.py 408-420, 461-490; read via grep, not line by line).

### Perspective-guided questioning, restated as plain instructions (my own words)

1. Given the topic, look at 3 to 5 neighbouring topics or comparable existing write-ups and note what aspects and section headings they cover.
2. From that, define about three perspectives (role plus one-line focus) that would research the topic differently, and always add a fixed generalist "basic facts" perspective.
3. For each perspective, run a short interview of about 3 rounds: as that perspective, ask one new question informed by the latest answers; never repeat a question; stop early if nothing is left.
4. Turn each question into 1 to 3 search queries, retrieve top 3 results each, answer using only those snippets with each sentence supported; if the evidence does not support an answer, say so and state the gap.
5. Keep all question and answer pairs and the retrieved snippets in a table keyed by source.
6. Draft an outline from topic knowledge alone, then revise it using the interview transcripts. Write each section from the snippets retrieved by that section's heading, with inline numbered citations.
7. Write the lead last. Optionally remove duplicate content without dropping citations.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| knowledge_storm/storm_wiki/modules/persona_generator.py | 48-65, 134-160 | Perspective discovery from related-topic outlines, fixed generalist persona | Read (literature review lenses), Write (outline) | adapt |
| knowledge_storm/storm_wiki/modules/knowledge_curation.py | 95-178 | Perspective question-asker, rolling-history trick, question-to-query, expert answer with abstention | Read (literature review), Write | adapt |
| knowledge_storm/storm_wiki/modules/outline_generation.py | 85-160 | Two-step outline: draft from topic then refine from evidence | Write (outline), Read | adapt |
| knowledge_storm/storm_wiki/modules/article_generation.py | 162-176 | Section writer with inline numbered citations from section-specific retrieval | Write (synthesis) | adapt |
| knowledge_storm/storm_wiki/modules/article_polish.py | 56-72 | Lead section and faithful de-duplication prompt | Write | adapt |
| knowledge_storm/collaborative_storm/modules/expert_generation.py | 24-40 | Roundtable experts including opposing stands | Read, Judge (adversarial lens idea) | idea only |
| knowledge_storm/collaborative_storm/modules/information_insertion_module.py | 16-50, 316-330 | Evidence filing into a topic tree, section expansion | Read (organising notes) | idea only |

Short excerpt (MIT, `knowledge_curation.py` 142-143):
```
When you have no more question to ask, say "Thank you so much for your help!" to end the conversation.
Please only ask a question at a time and don't ask what you have asked before.
```

### Fit to the five skills
Read: moderate - the best multi-lens literature-review pattern I found; it is topic-centred, not paper-centred, and has no mapping to the user's codebase (adding the user's own context as a perspective would be my suggestion, not in the repo).
Implement: none.
Write: moderate - outline-from-evidence and section-by-section cited drafting suit tutorials and reviews.
Judge: none (no rubric in the repo; evaluation lives in the paper).
Contribute: none.

### What must change to use it in a coding-agent skill
Drop DSPy and Wikipedia framing ("Wikipedia writer", related Wikipedia page ToC). Replace the retriever with the agent's own search or a local folder of papers. Perspectives become technical lenses (researcher, implementer, statistician, maintainer). Add a final step that maps findings to the user's repo. Keep the rules: one question at a time, no repeats, last-4-turn memory, evidence-only answers with explicit abstention.

### Risks and unknowns
- Wikipedia-specific content and style baked into every signature.
- Interview answers use only the top snippet per search result (comment at knowledge_curation.py 218), so evidence per answer is thin.
- No built-in verification that citations are faithful.
- Quiet since 2025-09.

### Seed claims checked
- Seed (chatgpt-report ~lines 181-182): `knowledge_curation.py` and `outline_generation.py` exist and hold perspective-conditioned questions and outline generation - confirmed.
- Seed advice "avoid introducing DSPy and the full STORM orchestration" - consistent with what I found; the prompts are portable as text.
- Seed licence MIT, unverified - confirmed from LICENSE.

### Verdict: adapt - take the perspective-interview-then-outline pattern as plain instructions for literature review and outline; do not vendor the code.

## assafelovic/gpt-researcher

- Full SHA inspected: 38bfe6814ef48dd9b8787b5f851a3c18236848ef (2026-11-28)
- Licence (from LICENSE file, with path): Apache-2.0, `LICENSE` (11357 bytes, Apache header confirmed) | other licence notices found: none seen in the tree listing for the paths I opened.
- Owner credibility: individual maintainer account (assafelovic); large community project (31015 stars). No academic paper linked from the files I read; not verified whether one exists.
- Maintenance: head commit 2026-11-28; about 3500 commits (GitHub pagination); 43 open issues. Very active.
- What it is: An autonomous web and local-document research agent that turns a query into a long cited report. A single-agent mode (`gpt_researcher/`) plans sub-queries, scrapes, curates and writes. A LangGraph multi-agent mode (`multi_agents/`) adds an editor-planner, parallel per-section researchers, a reviewer and reviser loop, a fact-checker loop, a human plan check and a publisher.
- Architecture (multi-agent flow, from `multi_agents/agents/orchestrator.py` and `editor.py`): `browser` (initial research) -> `planner` (editor plans section headers) -> `human` (optional plan review, bounded) -> `researcher` (for each section, in parallel, a sub-graph: researcher -> reviewer -> reviser -> reviewer ...) -> `writer` (intro, conclusion, sources) -> `fact_checker` (loop back to writer) -> `visualizer` -> `publisher`.
- Runtime dependencies: LangGraph and LangChain, a configured LLM (default names in `gpt_researcher/config/variables/default.py`, not read), search retrievers (Tavily, Bing, etc. via `gpt_researcher/retrievers/`, not opened), web scraping, optional MCP tools. No GPU. Python.

### Where the prompts are

- Single-agent prompt library: `gpt_researcher/prompts.py` (40858 bytes; class `PromptFamily`, with Granite model-family subclasses). Functions: `generate_search_queries_prompt` (213), `generate_report_prompt` (262), `curate_sources` (319), `generate_resource_report_prompt` (353), `generate_outline_report_prompt` (399), `generate_deep_research_prompt` (418), `auto_agent_instructions` (490), summary prompts (518, 532), `generate_subtopics_prompt` (573), `generate_subtopic_report_prompt` (596), draft titles (673), introduction (707), conclusion (720), MCP tool selection (40), image prompts (122, 178).
- Multi-agent prompts are inline strings inside each agent class under `multi_agents/agents/` (`editor.py`, `reviewer.py`, `reviser.py`, `writer.py`, `fact_checker.py`), not in a separate prompts file.
- The repo also ships `.claude/SKILL.md` (7327 bytes, frontmatter name `gpt-researcher`) and `.claude/references/prompts.md`. `SKILL.md` is a developer aid for working on this repo (quick start, key file locations, adding a retriever); it is not a research skill. I describe it only and did not follow it.

### The roles, as implemented

- Planner (`EditorAgent.plan_research`, editor.py ~lines 25-60 and 85-115): system role "research editor"; from an initial research summary produce a JSON with a title and at most `max_sections` section headers; focus only on topic sections, no introduction, conclusion or references; optionally incorporates human feedback.
- Researcher (`run_depth_research` of `ResearchAgent`, multi_agents/agents/researcher.py, opened by size only; the editor wires it as the first node of each section sub-graph): runs gpt-researcher on one section with the list of sibling sections passed in so each section writer "leaves their ground alone" (comment, editor.py end of file).
- Reviewer (`reviewer.py`, 87 lines, read in full): system role "expert research article reviewer"; reviews a draft only against task guidelines; "accept the draft if it is good enough to publish, or send it for revision, along with your notes"; if all guideline criteria are met return None. On later rounds it is told the reviser already acted on its previous notes and to give additional feedback "ONLY if critical", otherwise None. Review runs only if `follow_guidelines` is set. Each non-None review increments `draft_revision_count`.
- Reviser (`reviser.py`, 74 lines, read in full): system role "expert writer"; given draft and reviewer notes, if it decides to follow them, write a new draft addressing every point and keep everything else the same; returns JSON `{draft, revision_notes}` where revision notes are a message back to the reviewer.
- Writer (`writer.py`): writes introduction, conclusion, table of contents and source list as JSON from the research data, with markdown hyperlinks; if fact-check notes exist, "You MUST revise the introduction and conclusion to address these issues".
- Fact checker (`fact_checker.py`, 3005 bytes, read in full): reviews the assembled draft for factual errors, hallucinations and inconsistencies against the provided research context; reply exactly "None" to accept, otherwise return a list of critical errors.

### The review and revise loop and its bounds

- Per-section loop: edges `researcher -> reviewer`, `reviser -> reviewer`, and a conditional edge from `reviewer` to `END` (accept) or `reviser` (revise) (editor.py `_create_workflow`).
- Routing (`draft_review.py`): accept if `review is None`; revise otherwise; once `draft_revision_count > max_draft_revisions` (default 3) the edge force-accepts (editor.py `_route_draft_review` catches the exception) so the graph does not hit the LangGraph recursion limit. Setting the max to None disables the cap.
- Same pattern for the fact-check loop (`fact_review.py`, default 3, writer revises) and for the human plan loop (`plan_review.py`, default 3, planner revises).
- The accept signal is the literal "None" string (`utils/none_sentinels.py is_none_accept_response`, not opened).

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| multi_agents/agents/reviewer.py | 4-6, 34-41, 28-32 | Reviewer prompt: accept-or-send-back against guidelines, "None" sentinel, narrowing feedback to critical-only on later rounds | Write (bounded revise loop), Judge (idea) | adapt |
| multi_agents/agents/reviser.py | 30-45 | Reviser prompt: address every point, keep everything else, return draft plus a revision note to the reviewer | Write | adapt |
| multi_agents/agents/draft_review.py, fact_review.py, plan_review.py | whole files (about 30 lines each) | Bounded loop routing with a hard ceiling that force-accepts | Write (bounded loop) | idea only (trivial to reimplement) |
| multi_agents/agents/fact_checker.py | 18-31 | Draft-versus-context fact check prompt with "None" acceptance | Write, Judge | adapt |
| multi_agents/agents/editor.py | 40-110 | Plan outline as JSON with max sections; sibling-section awareness | Write (outline) | adapt |
| gpt_researcher/prompts.py | 213-260 | Search-query generation as a plain list, no search operators | Read (literature review) | adapt |
| gpt_researcher/prompts.py | 262-317 | Report prompt with per-claim in-text citation rule and "do not cite sources not in the provided information" | Write | adapt |
| gpt_researcher/prompts.py | 319-351 | Source curation prompt (relevance, credibility, currency, objectivity, quantitative value) | Read (literature review) | adapt |
| gpt_researcher/prompts.py | 418-489 | Deep-research report prompt over hierarchical learnings | Read, Write (synthesis) | idea only |

Short excerpt (Apache-2.0, `multi_agents/agents/reviewer.py` 30-31):
```
Please provide additional feedback ONLY if critical since the reviser has already made changes based on your previous feedback.
If you think the article is sufficient or that non critical revisions are required, please aim to return None.
```

### Fit to the five skills
Read: weak to moderate - good query generation and source-curation prompts for web-style literature review, but nothing paper-specific; the corpus is web pages, not papers or the user's code.
Implement: none.
Write: moderate - the bounded reviewer-reviser loop with a force-accept ceiling and fact-check pass is a clean, small pattern; the writer prompts are generic report prose.
Judge: weak - the reviewer is guideline-driven but shares the writer's context and is not independent; no scorecard.
Contribute: none.

### What must change to use it in a coding-agent skill
Rewrite the three loops as plain instructions with an explicit counter and ceiling, and make the accept signal a short fixed token. For Judge purposes, the reviewer must run in a separate clean context and return a structured score, not a free-text note. Replace web-search assumptions with local papers. Do not take the LangGraph machinery.

### Risks and unknowns
- Reviewer sees the same model family and is only run when `follow_guidelines` is set; reviewer quality is entirely a function of the guidelines string.
- The "ONLY if critical" convergence instruction biases toward early acceptance.
- Prompt style pushes length ("at least N words", "as long as you can"), which conflicts with concise top-venue writing.
- I did not open `gpt_researcher/skills/researcher.py`, `writer.py`, retrievers, or `.claude/references/prompts.md`.

### Seed claims checked
The seed reports (chatgpt-report.md, perplexity-report.md) contain no claim about gpt-researcher (grep for the name returned no lines). Could not check; this repo is additional to the seeds.

### Verdict: reference only for Read; adapt for Write - take the reviewer, reviser, fact-checker prompts and bounded loop as the pattern for the Write skill's revise loop, nothing for Read beyond query and curation prompts.

## AkariAsai/OpenScholar

- Full SHA inspected: 0e9b8fb912273d3dae39e593da86e4f6d3bf8de1 (2025-08-13)
- Licence (from LICENSE file, with path): Apache-2.0, `LICENSE` (11357 bytes, Apache header confirmed) | other licence notices found: `retriever/contriever/LICENSE` is Creative Commons Attribution-NonCommercial 4.0 (vendored Contriever code, non-commercial); `training/LICENSE` is BSD 3-Clause, "Copyright 2024 Meta" (modified torchtune). Licences of the Hugging Face model checkpoints (OpenScholar-8B, reranker, datastores) were not verified - they are not in this repo. The peS2o corpus terms were not checked.
- Owner credibility: Akari Asai (individual researcher account) with Allen Institute for AI and University of Washington co-authors; paper "OpenScholar: Synthesizing Scientific Literature with Retrieval-Augmented Language Models", https://arxiv.org/abs/2411.14199 (README links it; the README's own citation block says Arxiv 2024; any later venue not verified). README also links a demo, ScholarQABench, and model checkpoints on Hugging Face.
- Maintenance: head commit 2025-08-13; about 27 commits; 11 open issues. Research release, little ongoing maintenance.
- What it is: Reference code for a retrieval-augmented system that answers research questions over the literature with citations, then improves the draft with an LM self-feedback loop and a post-hoc citation-insertion pass. Also includes single-paper QA and "related work from an abstract" modes, a retriever stack over a 45-million-paper index, and training code for an 8B model.
- Architecture (`src/open_scholar.py` class `OpenScholar`, `run()` at 606-715): (1) take retrieved passages for the query (offline from the peS2o datastore plus Semantic Scholar API plus optional web search, `src/use_search_apis.py`); (2) optional cross-encoder rerank and per-paper cap (`max_per_paper`); (3) generate an answer with numbered citations from the top-N passages (default 10 for multi-paper); (4) optional self-feedback: the LM lists up to 3 prioritised feedback items, each optionally with a search question; (5) for each feedback item, edit the answer (no new retrieval) or, when a question exists, retrieve new papers via Semantic Scholar keyword search, rerank, and edit using the new passages; (6) optional post-hoc attribution pass over every line of the final answer.
- Runtime dependencies: vLLM or OpenAI-compatible API for generation; a BGE-style cross-encoder reranker; Semantic Scholar API key; optional You.com key; the datastore needs 200+ million embeddings (README says large CPU memory). GPU needed for the 8B model, reranker and datastore embedding; hosted APIs can replace the generator.

### Retrieval, generation, self-feedback, citation verification

Prompts are in `src/instructions.py` (88829 bytes; mostly few-shot demonstrations, which is why it is large). Apache-2.0 so short excerpts are allowed.
- Keyword extraction (`keyword_extraction_prompt`, line 365): turn a question into short comma-separated Semantic Scholar search queries, two worked examples, answer between `[Response_Start]` and `[Response_End]`.
- Reranking prompt (`prompts_reranking`, 107-115): 1 to 5 relevance scale with descriptions (1 irrelevant, 3 could improve non-essential parts, 5 several sentences directly citable). The shipped path actually uses a trained cross-encoder (`rerank_paragraphs_bge`, open_scholar.py 40); the prompt is the prompt-only alternative.
- Generation prompt, multi-paper (`prompts_w_references` 80-93, zero-shot 97-105): answer in more than one paragraph; base it on multiple references; organise by similarities and differences between papers instead of summarising one by one; cite citation numbers at the end of each citation-worthy sentence; cite only references that support the sentence; one citation suffices; no reference list; answer wrapped in `[Response_Start]` and `[Response_End]`.
- Single-paper QA prompt (`prompts_w_references_single_paper`, 323-336; zero-shot at 333): answer from provided paragraphs of one paper, every citation-worthy statement supported by a cited paragraph, references formatted [0], [1], ... , cite one paragraph per statement. A no-context variant exists at 339-347.
- Related-work synthesis (`promts_w_references_summarization`, 350-363): given an abstract and passages, write a related-work section using only related passages with citation numbers.
- Feedback prompt (`instruction_feedback`, 174-186): list feedback in priority order, most critical first; content feedback (more results, other tasks, details of crucial methods, other popular methods) and style feedback; for each content item that needs information not in the passages write a self-contained search question; style-only items get no question; format "Feedback: ... Question: ...". Parsed by regex in `process_feedback` (open_scholar.py 257).
- Edit prompt (`editing_feedback`, 194-217): improve the answer by incorporating the feedback, change only what feedback names, keep other sentences, do not drop crucial content, avoid duplicate ideas, use existing references by number. `editing_feedback_with_retrieval` (303-318) does the same with newly retrieved passages and says to summarise new passages instead of copying them.
- Post-hoc attribution (`posthoc_attributions_paragraph_all`, 239-259; driver `insert_attributions_posthoc_paragraph_all`, open_scholar.py 527-604): for each non-trivial line of the final answer, find the citation-worthy statements that lack citations and insert citation numbers of passages that fully support them. Important detail: the prompt says if no passage supports a statement, leave it as is "but do your best to insert citation". Code keeps the original line if the model response cannot be parsed. So this step adds missing citations; it does not delete or flag unsupported claims. It is a citation-insertion step, not a verifier.
- Guard rails in `run()`: an edit is accepted only if the edited answer is more than 90 percent of the original length (otherwise "skipping as edited answers got too short"); at most 3 feedback items are used (single round, not a loop until quality passes).

### What needs trained models or the datastore versus prompt-only

- Needs the trained or hosted components: the 200+ million passage peS2o embedding datastore and its retriever (continued-pretrained Contriever; CC-BY-NC code in `retriever/contriever/`), the OpenScholar reranker (BGE reranker fine-tune), the OpenScholar-8B generator (instruction-tuned on 13k examples per README). These are for scale and benchmark numbers.
- Prompt-only and portable: keyword extraction, generation prompts (multi-paper, single-paper, related-work), feedback prompt, edit prompts (with and without new retrieval), post-hoc citation insertion, the 1-5 rerank rubric, the "accept edit only if not shortened by more than 10 percent" guard, the per-paper passage cap. Any strong chat model plus the agent's own search can replace the retriever, reranker and generator (README itself shows `--api openai`).

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| src/instructions.py | 80-93, 97-105 | Multi-paper synthesis prompt: organise by similarities and differences, cite per sentence | Read (literature review), Write (synthesis) | adapt |
| src/instructions.py | 323-336, 339-347 | Single-paper QA prompts with paragraph-level citations, with and without passages | Read (single-paper reading) | adapt |
| src/instructions.py | 350-363 | Related-work section from abstract plus passages | Write (review sections), Read | adapt |
| src/instructions.py | 174-186, 194-217, 303-318 | Self-feedback prompt (prioritised, with search questions) and feedback-driven edit prompts | Write (revise loop), Judge (idea) | adapt |
| src/instructions.py | 107-115 | 1-5 passage relevance rubric | Read | adapt |
| src/instructions.py | 239-259 | Post-hoc citation insertion | Write | idea only (weak verifier) |
| src/open_scholar.py | 606-715 | Control flow: rerank, cap per paper, generate, up to 3 feedback edits, shortened-edit guard, post-hoc attribution | Read, Write | idea only |
| src/instructions.py | 365-376 | Question to search-query prompt | Read | adapt |

Short excerpt (Apache-2.0, `src/instructions.py` 83 and 87-88 condensed from the generation prompt):
```
Rather than simply summarizing multiple papers one by one, try to organize your answers based on similarities and differences between papers.
Not all references may be relevant, so only cite those that directly support the statement.
```

### Fit to the five skills
Read: strong for multi-paper synthesis and single-paper QA prompts, with a feedback-then-retrieve refinement pattern; nothing maps a paper to the user's codebase.
Implement: none.
Write: moderate - feedback prompt and edit-with-guard are a compact revise step; related-work generator is useful for review-type pieces.
Judge: weak - self-feedback is generator-side and shares context; post-hoc attribution does not reject unsupported claims.
Contribute: none.

### What must change to use it in a coding-agent skill
Drop vLLM, datastore, reranker and training. Keep the prompt texts, convert the `[Response_Start]` wrappers to plain headings, number passages as [P1]... and let the coding agent do its own search for the feedback questions. Add the check OpenScholar lacks: after attribution, list every statement that still has no supporting passage and either cut it or flag it.

### Risks and unknowns
- Research code, tuned to computer-science and biomedical benchmarks; prompts embed domain few-shot examples (retrieval-augmented LMs) that would leak into outputs if copied verbatim.
- Vendored Contriever is CC-BY-NC; do not copy `retriever/contriever/`.
- Model, reranker and datastore licences are not in the repo and were not checked.
- `use_feedback` loop is single pass with at most 3 items, not iterate-until-good.

### Seed claims checked
The seed reports contain no claim about OpenScholar (grep on the name returned nothing). Could not check.

### Verdict: reference only (as software); adapt its prompts - the multi-paper synthesis, single-paper QA, and feedback-then-edit prompts are reusable as plain text, the datastore, models and retriever are not.

## docling-project/docling

(Lighter treatment: parsing utility.)

- Full SHA inspected: d7d3c58a854a84ba8689605f035d496f1477c29d (2026-12-01)
- Licence (from LICENSE file, with path): MIT, `LICENSE` ("Copyright The Docling Contributors") | other licence notices found: README lines 152-155 say the codebase is MIT and "For individual model usage, please refer to the model licenses found in the original packages". `docs/usage/model_catalog.md` line 499 says one optional full-page OCR/VLM preset (Surya OCR 2.5) uses a modified OpenRAIL-M licence, free for research, personal use and organisations under USD 5M funding or revenue. Licences of the default Hugging Face model repos (layout, TableFormer, formula) are not stated in this repo and were not verified (model cards are outside the GitHub API scope of this protocol). `.agents/skills/dignified-python/LICENSE` is a per-skill licence for a developer-aid skill, not used at runtime.
- Owner credibility: docling-project organisation (Linux Foundation AI and Data hosted per the seed report, not verified from files I read); originated at IBM Research per the seed. Technical report arXiv 2408.09869 is not cited in the files I opened; the DocTags paper link https://arxiv.org/pdf/2503.11576 appears in `docs/usage/supported_formats.md`.
- Maintenance: head commit 2026-12-01; about 2047 commits; 1148 open issues (very large, active project).
- What it is: A document conversion library and CLI that parses PDF, Office formats, HTML, LaTeX, images, audio and more into one structured object, `DoclingDocument`, and exports it to Markdown, HTML, JSON and other formats. For PDFs it runs local layout detection, table structure recognition and optional OCR.
- Architecture: input backends (`docling/backend/`) feed a pipeline (layout model, TableFormer table structure, OCR, optional enrichment stages for code, formula, picture classification and description) that builds a `DoclingDocument` (typed `texts`, `tables`, `pictures`, `key_value_items`, `body` and `furniture` trees, per-item provenance). Serializers then render it. Defaults from `pipeline_options.py` ~2410-2460: `do_table_structure=True`, `do_ocr=True`, `do_code_enrichment=False`, `do_formula_enrichment=False`. Default layout model is `DOCLING_LAYOUT_HERON` (repo id `docling-project/docling-layout-heron`).
- Runtime dependencies: PyTorch-class stack with Hugging Face models, runs on CPU, optional CUDA/MPS/XPU; OCR engines (RapidOCR default prefetch, EasyOCR, Tesseract) optional; LibreOffice needed for legacy Office formats; no external API unless `enable_remote_services=True`.

### Output formats and what each preserves (from `docs/usage/supported_formats.md`, `docs/concepts/serialization.md`)

- JSON: lossless serialisation of the full `DoclingDocument`, including table span metadata (`row_span`, `col_span`, offsets), bounding boxes and provenance. Best for programmatic use.
- Markdown: readable, but table cell spans are flattened (cell text only at the origin, other spanned positions empty). Furniture (headers, footers) omitted by default.
- HTML: keeps native `rowspan`/`colspan`; formulas are shown as MathML when formula enrichment ran (enrichments.md line 51); images embedded or referenced.
- DocTags and DocLang XML: table structure kept through OTSL tokens; DocLang archive (`.dclx`) bundles page images.
- Plain text, WebVTT, LaTeX (spans flattened, images as placeholders), chunks as JSONL (for retrieval pipelines).
- Equations: only extracted as LaTeX when `do_formula_enrichment=True` (off by default), using the CodeFormula model (`docs/usage/enrichments.md` 48-91). LaTeX and PowerPoint (OMML) inputs convert equations to formula items natively. For PDF without enrichment, formulas come out as OCR or text-layer text, which I expect to be unreliable (inference; not tested).
- Page provenance: `DoclingDocument` lists "Layout information (i.e. bounding boxes) for all items, if available" and "Provenance information" (`docs/concepts/docling_document.md` 5-9); `ProvenanceItem` and `PageItem` are listed as exported types in `docs/reference/docling_document.md`. The prose section called Provenance in the concepts page is a placeholder ("TBD", line 67-68), so the exact fields (page number plus bounding box per item) are from the type names and are not verified from the docling-core source, which is a separate repository.

### Runtime model downloads, licences, and offline use

- By default, models download automatically on first use (`docs/usage/advanced_options.md` line 3). The FAQ (`docs/faq/index.md` 136-141) says PDF processing needs weights from the Hugging Face repo `ds4sd/docling-models`; code reads `docling-project/docling-models` (table_structure_model.py 156) and layout repos under `docling-project/docling-layout-*` (layout_model_specs.py 76-107). OCR engines may add their own artifacts. Non-PDF formats (docx, pptx, etc.) need no model weights (FAQ line 139).
- Prefetch with `docling-tools models download` (layout, tableformer, picture classifier, code-formula, RapidOCR models are prefetched, into `$HOME/.cache/docling/models`; ASR models need `--asr`). Then point the runtime at the folder with `artifacts_path` in `PdfPipelineOptions` or the `DOCLING_ARTIFACTS_PATH` environment variable (advanced_options.md 21-40).
- Fully offline: yes after prefetch. The FAQ says Docling "is not using any remote service" and can run in air-gapped environments, and remote services require an explicit `enable_remote_services=True`, otherwise `OperationNotAllowed()` is raised (advanced_options.md 44-66). I did not run it, so this is documentation, not observed behaviour.
- Licences at runtime: code MIT; model weights have their own licences (not verified for the defaults). The one licence I could read that is restrictive is the optional Surya preset above.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| docs/usage/supported_formats.md | 87-100 | Table of output formats | Read (choosing a parse format) | idea only |
| docs/concepts/serialization.md | 40-60 | Per-format table of span handling; advice to use JSON or HTML for accurate tables | Read | idea only |
| docs/usage/advanced_options.md | 1-66 | Offline prefetch and artifacts path recipe | Read (optional helper script) | adapt |
| docs/usage/enrichments.md | 48-91 | Formula to LaTeX enrichment switch and caveats | Read | idea only |
| docs/usage/agent_skills.md | 1-30 | Docling ships a usage skill for coding agents, installable with a separate CLI (`library-skills`); described only, not followed | Read (reference for how a tool ships a skill) | idea only |

### Fit to the five skills
Read: moderate as an optional helper - gives structured text with tables, formulas and page boxes so the agent can quote and cite page locations; heavy dependency, PDFs that are born-digital often read fine without it.
Implement: none.
Write: none.
Judge: weak - could help verify quoted evidence against page text, but only through our own script.
Contribute: none.

### What must change to use it in a coding-agent skill
Treat it as an optional pre-step: a small script `docling file.pdf --to json --to md` with enrichment for formulas on request, output saved next to the notes. The skill must work without it (fall back to the agent's native PDF reading) so installation size and model downloads are not a requirement.

### Risks and unknowns
- Several hundred megabytes to gigabytes of model downloads, GPU helps; first-run downloads need network access unless prefetched.
- Default model licences unverified; check model cards before any commercial redistribution of weights.
- Formula extraction is off by default and I have no evidence of its accuracy.
- 1148 open issues signals a large surface area.

### Seed claims checked
- chatgpt-report ~line 70 "Docling, IBM Research / LF AI & Data, MIT, Adopt": MIT confirmed from LICENSE; governance claim not checked; "Adopt" is too strong for a skill that must stand alone, since model weights and their licences are runtime dependencies.
- Seed cites `docling/document_converter.py` as the `DocumentConverter` implementation: path not opened (not in my filtered listing); could not check.

### Verdict: reference only (optional helper) - useful for faithful PDF structure but model downloads and unverified weight licences keep it out of the core skill.

## MassEast/paper-agent

(Lighter treatment: 3 stars.)

- Full SHA inspected: 909bf776e562b443756cad50d8e4f28771626a10 (2026-11-27)
- Licence (from LICENSE file, with path): MIT, `LICENSE` ("Copyright (c) 2026" plus an individual's name) | other licence notices found: none seen in the tree.
- Owner credibility: individual maintainer (user account, 3 stars, created 2026-06-02). README says the author runs it for a university lab with a self-hosted model and names a related project; no peer-reviewed paper is linked from the files I read. Low external validation.
- Maintenance: head commit 2026-11-27; about 111 commits (GitHub pagination, so the seed's "44 commits" is out of date or wrong); 0 open issues. Young but active.
- What it is: A self-hosted Flask web app that tracks research projects, crawls arXiv and Semantic Scholar nightly, screens candidates with an LLM against a free-text "research interest", writes per-paper summaries and a one-sentence "why this matters to you", and offers a per-paper chat that has read the whole paper in light of the user's project.
- Architecture: crawl pipeline (`app/crawl.py`, 209541 bytes, not read in full) with stages: keyword extraction, candidate search, quick relevance on title and abstract, deep relevance on full text with a reason, summary and main contributions, figure 1, institution and resource extraction. All LLM prompts are centralised in `app/prompts.py` (270 lines, read in full). Chat in `app/chat.py`; LLM layer in `app/llm.py` (not read).
- Runtime dependencies: any OpenAI-style chat-completions endpoint (README says vLLM, Ollama or llama.cpp servers work); SQLite or similar via `app/models.py` (not checked), Docker and Kubernetes examples, optional email. No GPU requirement for the app itself.

### Prompts in `app/prompts.py` (all 270 lines read; MIT, short excerpts allowed)

1. `KEYWORD_EXTRACTION` (6-18): 3-6 arXiv keyword phrases, 1-4 words each, prefer specific technical terms, JSON array only; takes the research interest plus titles and abstracts of the user's collection as vocabulary.
2. `RELEVANCE_QUICK` (20-32): title and abstract versus research interest, JSON `{"relevant": true|false}` only.
3. `RELEVANCE_DEEP` (34-54): same with key sections (intro, methods, conclusion); if relevant adds a reason of at most 30 words addressed to the reader as "you", naming the concrete problem, method or finding that connects to their interest, "No praise, no restating the title".
4. `SUMMARY_WITH_FULL_CONTENT` (59-75): deliberately project-independent (comment says one stored summary is shared by all projects); returns a 3-sentence key-contribution summary plus booleans: introduces dataset, architecture, method, is survey, is benchmark.
5. `RELEVANCE_REASON` (77-93): one-sentence "why this paper is on your list", and if the connection is weak the sentence must start with "Loosely related:" and name the real overlap instead of stretching it.
6. `MAIN_CONTRIBUTIONS` (95-106): 2-4 bullets in the authors' own phrasing, taken from introduction and conclusion, plus a 1-sentence primary contribution.
7. `RESEARCH_INTEREST_FROM_COLLECTION` (108-123) and `RESEARCH_INTEREST_IMPROVE` (196-213): derive or refine a 300-word description of the user's interests, with strong anti-hallucination rules: only methods present in the papers or description, no invented techniques, no generic filler, keep concrete examples.
8. `FEATURED_PAPER_SELECTION` (125-137): pick one paper; not relevant to us.
9. `PAPER_RESOURCES` (139-183): extract the paper's own code URL, project page, corresponding authors with emails and venue, choosing only from candidate URLs and emails supplied in the prompt and returning null or an empty list instead of guessing. Careful treatment of "equal contribution" marks. Useful template for metadata extraction.
10. `INSTITUTION_EXTRACTION` (185-194): affiliations as a JSON array.
11. `PAPER_CHAT_SYSTEM` (217-235): the most relevant prompt for us. System message for an "ask about this paper" chat: help a researcher understand one paper in light of their own project (given as free text, plus saved keywords, their notes on the paper and why the paper was flagged); read their terms and abbreviations in the sense of that project; assume they know the basics of the field; relate answers to the project where that helps; address them as "you"; answer from the paper text; say so when the text does not cover something and mark anything added from outside the paper as the model's own background knowledge; refer to sections, figures, tables and equations by name or number; be concise.
12. `PAPER_CHAT_NOTES_LINE` (238-243): if the researcher has notes on the paper, answer their question first, then, only if a note looks wrong or unsupported by the paper, add a short note naming each such point and why; omit if the notes are fine and do not repeat later.
13. `PAPER_CHAT_SOURCE_NOTES` (245-252): tells the model what text it has: arXiv HTML (figures missing, tables and math may be garbled), PDF text (layout, tables, math may be garbled), or abstract only ("say so plainly instead of guessing").
14. `VERSION_CHANGES` (255-270): given a diff between arXiv versions, 1-4 bullets on what matters to a reader (new or dropped experiments, changed results, corrected errors, venue), skip rewording; one bullet saying nothing substantial changed if so.

Chat assembly (`app/chat.py` 169-182): research interest, keywords, notes, relevance reason are formatted into the system prompt; paper text capped near 100k tokens with references left out (line 45).

### Is anything here better than paper-qa?

Different job, so "better" depends on the task.
- Better for explaining one paper in the user's context: `PAPER_CHAT_SYSTEM` plus `PAPER_CHAT_NOTES_LINE` plus `PAPER_CHAT_SOURCE_NOTES` capture project-relative explanation, the abstention-style honesty about what the paper text covers, labelling of outside knowledge, and a check of the user's own notes. paper-qa has nothing equivalent; its prompts assume a corpus of chunks and a neutral expert answer.
- Better for screening and "why does this matter to me": `RELEVANCE_DEEP` and `RELEVANCE_REASON` (30-word, second-person, concrete, "Loosely related:" honesty marker).
- Better for structured metadata extraction with candidate-only copying (`PAPER_RESOURCES`).
- Not better for citation-grounded answering with abstention: it has no citation-key scheme, no per-claim citation constraints, no relevance-scored evidence step, no agent loop. paper-qa stays the best source for that.
- Limits: the "project" is a free-text research interest, not a codebase; the chat never sees code, a repo, or a workflow. It relates to the project by text only.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| app/prompts.py | 217-252 | Paper chat system prompt, notes check, source-quality notes | Read (single-paper explanation in context) | adapt |
| app/prompts.py | 34-54, 77-93 | Deep relevance and "why this matters to you" with weak-link honesty marker | Read (literature review triage) | adapt |
| app/prompts.py | 59-75, 95-106 | Neutral summary with paper-type booleans; main contributions in authors' phrasing | Read, Contribute (metadata) | adapt |
| app/prompts.py | 108-123, 196-213 | Derive or refine a research-interest profile without inventing methods | Read (build the "user context" block) | adapt |
| app/prompts.py | 139-183 | Candidate-only extraction of code URL, project page, corresponding authors, venue | Contribute (metadata), Read | adapt |
| app/prompts.py | 255-270 | Version-diff change summary | Read (tracking revisions) | idea only |

Short excerpt (MIT, `app/prompts.py` 218-224, condensed first lines):
```
You are helping a researcher understand one paper in light of their own project, described below.
Answer from the paper text below. Say so when the text does not cover something,
and mark anything you add from outside the paper as your own background knowledge.
```

### Fit to the five skills
Read: moderate to strong for single-paper explanation in context and for triage; the single best prompt I found for "explain this paper for my project", but it stops at text-level context (no code).
Implement: none.
Write: none.
Judge: none.
Contribute: weak - the metadata extraction prompt could pre-fill citation, venue and code link fields.

### What must change to use it in a coding-agent skill
Replace "research interest" with a context block built from the user's repository and workflow (README, key modules, current experiment config), which the coding agent can read directly; add an explicit "mapping" section to the answer (which modules, data and metrics the paper's idea touches, what would change). Keep the honesty rules: say what the paper does not cover, mark outside knowledge, point to sections, figures and equations by number.

### Risks and unknowns
- Single maintainer, 3 stars, young repo; `AGENTS.md` (58177 bytes) is an agent-instruction file for the repo itself, treated as data and only skimmed by heading.
- Prompts return strict JSON for a downstream app; they need light rewriting for free-form agent use.
- `app/crawl.py` is large and not read.
- Quality evidence: none beyond the README; no benchmark.

### Seed claims checked
- Seed (chatgpt-report line ~1141): MIT, "clean, model-agnostic prompt library for retrieval, screening, and paper Q&A", "Adopt" - licence confirmed; prompt library claim confirmed (one file, 270 lines); model-agnostic claim confirmed by README (any chat-completions endpoint). Seed says "44 commits total": contradicted, I count about 111 via API pagination. Seed rank ("cleanest adoptable prompt library for Read", line ~1416) is overstated: the chat prompt is the valuable part, the rest is crawler plumbing.
- Seed also describes path `app/prompts.py` implicitly via the brief; exists.

### Verdict: adapt - lift the paper-chat system prompt, notes check and deep-relevance reason as the core of the Read skill's single-paper explanation; do not use the app.

## 4. Cross-cutting observations

### Does any repository map a paper onto the user's own codebase and workflow?

No. Confirmed across all six, with the nearest miss named.
- paper-agent is the closest: `PAPER_CHAT_SYSTEM` (`app/prompts.py` 217-235) explains a paper "in light of their own project", but the project is a free-text research-interest paragraph plus keywords and notes. It never receives code, a repo layout or a workflow description. It is context-aware at the text level only.
- paper-qa, OpenScholar, STORM and gpt-researcher answer questions about the literature or write reports about a topic; none of the prompts I read takes the user's code or experiment setup as input. gpt-researcher ships a `.claude/SKILL.md`, but it teaches an agent to develop gpt-researcher itself, not to map a paper to a user repo.
- docling is a parser and has no analysis prompts.
Caveat: I read all of paper-qa `prompts.py`, the full STORM and Co-STORM signatures, the gpt-researcher multi-agent prompts and `prompts.py` function list, OpenScholar `instructions.py` headings and key prompts, and all of paper-agent `prompts.py`; I did not read every file in each repo (for example paper-agent `app/crawl.py`, gpt-researcher `skills/researcher.py`). So "none" is for the prompt layers I read.
Gap: the Read skill's central feature, "map this paper onto my codebase and workflow", has no open-source prompt to adapt. It must be written new. Closest seeds to build on: paper-agent's chat framing and notes check, plus a repo-context block.

### Best single source per need

- (a) Single-paper deep reading: paper-agent `app/prompts.py` 217-252 (project-relative explanation, honesty about what the text covers, outside knowledge labelled, notes sanity check, source-quality note). Add OpenScholar single-paper QA (`src/instructions.py` 323-336, paragraph-level citations) for evidence anchoring and paper-qa media enrichment (`src/paperqa/prompts.py` 171-241) for triaging figures and tables.
- (b) Multi-paper literature review: OpenScholar `src/instructions.py` 80-93 (organise by similarities and differences, cite per sentence) with its feedback-then-edit prompts (174-217, 303-318); use STORM's perspective-guided questioning (`knowledge_curation.py` 139-178 and `persona_generator.py` 48-65) to decide what to ask. If only one, OpenScholar, because it is a synthesis prompt rather than a topic-article generator.
- (c) Citation-grounded answering with abstention: paper-qa `src/paperqa/prompts.py` 28, 38-69, 164-167 (opaque keys, valid and invalid citation examples, valid-keys list, "I cannot answer" sentinel, empty-context short circuit in `docs.py`) and the search-or-answer steering in `agents/tools.py` docstrings.
- Bonus for Write (revise loop): gpt-researcher reviewer and reviser prompts plus the capped loop (`multi_agents/agents/reviewer.py`, `reviser.py`, `draft_review.py`).

### Patterns shared across repositories

- Citation discipline is enforced by prompt text plus a small amount of code: paper-qa shows valid keys and rejects invented ones, STORM numbers snippets and trims uncompleted cited sentences, OpenScholar numbers passages and inserts missing citations afterwards, gpt-researcher says "Do NOT cite sources that do not appear in the provided information". None of them mechanically verifies claim-to-source support. OpenScholar's post-hoc step explicitly tells the model to "do your best to insert citation" even if no passage supports a sentence, so it can hide unsupported claims rather than flag them.
- Evidence is scored then filtered: paper-qa 0-10 per excerpt with cutoff 1, OpenScholar 1-5 rubric or cross-encoder, gpt-researcher curation prompt. Scores are model self-reports.
- Abstention appears in four forms: paper-qa "I cannot answer" plus empty-context short circuit; STORM expert "I cannot answer this question based on the available information" plus fixed fallbacks; OpenScholar none explicit (it generates regardless); paper-agent "say so when the text does not cover something".
- Loops are small and bounded: gpt-researcher caps each revise loop at 3 and force-accepts; OpenScholar uses at most 3 feedback items in one pass and rejects an edit that shortens the answer by more than 10 percent; paper-qa has optional `max_answer_attempts` and a wall-clock timeout.
- Prompts are almost all portable as text. The runtime machinery (DSPy, LangGraph, aviary, vLLM, datastores) is the part not worth taking.

### Gaps where nothing good exists

- Mapping a paper to the user's code, data and workflow (Read) - nothing found.
- A faithful claim-to-source verifier that flags unsupported claims - paper-qa and OpenScholar are partial at best.
- An independent, clean-context judge with a scorecard - gpt-researcher's reviewer shares context with the writer and is guideline-only.
- A paper-specific (not web) literature-review loop with checked citations that runs inside a coding agent - the pieces exist across paper-qa, OpenScholar and STORM but are not combined anywhere I read.

## 5. Excluded or dead-end items

- `packages/paper-qa-pymupdf` (AGPL-3.0) in paper-qa: not for reuse.
- `retriever/contriever/` in OpenScholar (CC-BY-NC 4.0) and the `training/` torchtune fork: excluded, and the datastore and trained models are not needed for the prompt-only parts.
- STORM web retrievers and the Streamlit demo: infrastructure only.
- gpt-researcher `.claude/SKILL.md` and `.claude/references/prompts.md`: developer aids for the repo itself; described, not followed.
- docling model licences: not verifiable inside the GitHub API scope; left as "not verified".
- paper-agent `app/crawl.py` (209 KB) and `AGENTS.md` (58 KB): not read in full; AGENTS.md is repo-agent instructions and was only skimmed by heading.
- OpenScholar and gpt-researcher are not mentioned in either seed report; STORM, paper-qa, docling, paper-agent are.
