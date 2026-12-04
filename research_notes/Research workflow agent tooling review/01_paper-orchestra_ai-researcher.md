# Researcher 01 - google-research/paper-orchestra and HKUDS/AI-Researcher

Status: COMPLETE (2026-12-02).

## 1. Scope and what was covered

- google-research/paper-orchestra at d9bae997e793a015ed38bb1605be9eb58c00284f (commit date 2026-11-15T18:08:07Z). Read in full: every agent, every prompt, all autoraters, orchestration, CLI, utils, both templates' guidelines and template.tex. Skimmed: frontend/app.py (function list only), .sty headers for licence notices.
- HKUDS/AI-Researcher at 6183315df2d475fbfd123ea7a0756cc54a632d57 (commit date 2026-11-23T09:44:54Z). See its form for coverage.
- Both linked arXiv papers, read through a helper agent (see note under the log).

## 2. Search and access log

| # | Source | Query or path | Date | Results | Taken |
|---|---|---|---|---|---|
| 1 | GitHub API | repos/google-research/paper-orchestra/commits/d9bae997e793 | 2026-12-01 | 1 | full SHA |
| 2 | GitHub API | repos/HKUDS/AI-Researcher/commits/6183315df2d4 | 2026-12-01 | 1 | full SHA |
| 3 | GitHub API | paper-orchestra git/trees recursive | 2026-12-01 | 66 entries | file list, 38 text files fetched raw |
| 4 | GitHub API | paper-orchestra: README, LICENSE, CONTRIBUTING, all methods/*, methods/agents/*, methods/prompts/*, autoraters/*, utils/*, templates/*/guidelines.md + template.tex, paper_writing_cli.py/.sh | 2026-12-01 | 38 files | full read of agents, prompts, autoraters, orchestration |
| 5 | GitHub API | paper-orchestra templates/*.sty headers, frontend/app.py (grep) | 2026-12-01 | 5 files | LPPL notices on natbib.sty and fancyhdr.sty; frontend uses smtplib |
| 6 | GitHub API | AI-Researcher git/trees recursive | 2026-12-01 | 1464 blobs | file list; no LICENSE file anywhere in tree |
| 7 | GitHub API | AI-Researcher README.md, pyproject.toml, setup.cfg, .env.template, main_ai_researcher.py, global_state.py, research_agent/constant.py, docker/* | 2026-12-01 | 11 files | licence metadata, entry points, arXiv ID |
| 8 | arXiv via helper agent (WebFetch) | https://arxiv.org/html/2604.05018 (v1), /abs/2604.05018 | 2026-12-01 | 1 paper | PaperOrchestra evaluation, human study, judge correlations, limitations. PDF over the 10 MB fetch limit, not read |
| 10 | GitHub API | AI-Researcher: all 7 files in `research_agent/inno/agents/inno_agent/`, `run_infer_plan.py`, `run_infer_idea.py` (grep), run scripts, `inno/core.py` (grep), `inno/tools/terminal_tools.py`, `inno/tools/inno_tools/planning_tools.py`, `inno/environment/docker_env.py`, all `paper_agent/*.py`, `benchmark/final/vq/rotation_vq.json`, `benchmark_collection/readme.md` and 4 prompts, `docker/Dockerfile` | 2026-12-01 | 36 files | agents, prompts, loops, evidence checks, writing inputs, bench schema |
| 11 | GitHub API | AI-Researcher licence headers: `inno/environment/mdconvert.py`, `markdown_browser/mdconvert.py`, `inno/core.py`, `inno/fn_call_converter.py`; `paper_agent/.env` (key names only); `paper_agent/vq/writing_templates` listing | 2026-12-01 | 6 | no per-file licences; OpenHands-derived comments; committed empty key template; paper-derived templates |
| 12 | GitHub API | commits?per_page=1 (Link header) and repo metadata for both repos | 2026-12-01 | 2 | 8 and 36 commits; 64 and 53 open issues |
| 13 | Local file | `seeds/chatgpt-report.md`, `seeds/perplexity-report.md` (grep for both repos) | 2026-12-01 | 2 files | seed claims checked in each form |
| 9 | arXiv via helper agent (WebFetch) | https://arxiv.org/html/2505.18705 (v1), /abs/2505.18705 | 2026-12-01 | 1 paper | AI-Researcher architecture, Scientist-Bench, rubric, judge validation, limitations |

Note on paper numbers: both papers were read by a helper agent (model opus) through WebFetch, which passes pages through a summarising model. Numbers attributed to the papers are second-hand extractions and are marked "(paper, via helper)". All code facts were read first-hand at the pinned SHA.

## 3. Extraction forms

## google-research/paper-orchestra

- Full SHA inspected: d9bae997e793a015ed38bb1605be9eb58c00284f
- Licence (from LICENSE file, with path): Apache License 2.0, `LICENSE` (standard text, 201 lines). Every .py file carries a "Copyright 2026 Google LLC, Apache-2.0" header. | other licence notices found: `templates/iclr2025/natbib.sty` and `templates/iclr2025/fancyhdr.sty` are under the LaTeX Project Public License (LPPL). `templates/cvpr2025/cvpr.sty` and `templates/iclr2025/iclr2025_conference.sty` carry no licence notice (third-party venue files, terms unclear). CONTRIBUTING.md requires a contributor licence agreement. README says it is not an officially supported product of the company. The benchmark dataset is not in the repo (README: "will be released separately at a later date"), so there are no data terms yet. The paper is CC BY 4.0 (paper, via helper).
- Owner credibility: google-research organisation; README lists four authors in a corporate cloud AI research group. Paper: "PaperOrchestra: A Multi-Agent Framework for Automated AI Research Paper Writing", arXiv 2604.05018 v1, 6 Apr 2026, no venue stated - https://arxiv.org/abs/2604.05018
- Maintenance: head commit 2026-11-15, about seven months after the paper; 8 commits on the default branch (API pagination); 64 open issues (API `open_issues_count`, includes PRs). Small code base (66 tree entries).
- What it is: A multi-agent pipeline that turns pre-writing materials (an idea markdown file and an experimental-log markdown file, plus a LaTeX template and a venue guidelines markdown file) into a compiled LaTeX paper. It plans an outline, finds and verifies literature, writes intro and related work against a verified citation pool, writes the rest with tables taken from the log, optionally generates plots and diagrams, then runs a reviewer-scored refinement loop. It also ships the autoraters used in its paper (citation F1, literature-review quality, side-by-side comparisons, an AgentReview-style reviewer).
- Architecture (orchestration in `methods/paper_writer_with_plotting.py` L36-265; `methods/paper_writer.py` is the same without plotting and copies user figures from `raw_materials/figures/`):
  1. OutlineAgent (`methods/agents/outline_agent.py`, one call) produces `outline.json` with three keys: `plotting_plan`; `intro_related_work_plan` (intro "macro" strategy with hook and gap hypotheses and 3-5 search directions; related work as 2-4 methodology clusters, each with a SOTA mission, limitation hypothesis, limitation search queries and a "bridge to our method"); and `section_plan` (sections, subsections, content bullets, exhaustive `citation_hints`).
  2. In parallel (2 threads): HybridLiteratureAgent and PlottingAgent.
     - HybridLiteratureAgent (`methods/agents/literature_review_agent.py`). Phase 1a turns every search direction, limitation query and citation hint into a task. Each task is one call to a fast Gemini model with the Google Search grounding tool (10 parallel workers). Exploration tasks ask for 10-15 candidates at temperature 0.4; targeted tasks ask for exactly 1 at temperature 0.1. Output is JSON {title, year, reason}. Phase 1b verifies candidates one by one against Semantic Scholar (1 s sleep between calls). Phase 2 generates BibTeX and a citation map (key, title, authors, venue, year, abstract) and writes `citation_candidates` back into the outline. Phase 3 writes Intro and Related Work into the template and must cite at least 90% of the pool (`int(len(papers) * 0.9)`, L494).
     - PlottingAgent (`methods/agents/plotting_agent.py`, with a port of PaperBanana in `utils/paper_banana_utils.py`). Per figure: retriever (top 10 few-shot examples from an external PaperBanana reference set) -> planner -> stylist -> visualiser (plots: the model writes matplotlib code that is run with `exec()`; diagrams: an image model) -> critic loop up to `max_critic_rounds` (default 3), which stops early when the critic returns exactly "No changes needed." -> caption.
  3. SectionWritingAgent (`methods/agents/section_writing_agent.py`, one multimodal call, temperature 0.7) fills the remaining sections, builds booktabs tables from the log and includes every figure; raster figures are passed as images.
  4. ContentRefinementAgent (`methods/agents/content_refinement_agent.py`, `max_reflections=3`): compile -> review -> revise -> recompile -> re-review, with accept or revert rules (component 1 below), then one formatting pass driven by a vision critic on page images.
  5. The whole pipeline retries up to 3 times on any exception.
- Runtime dependencies: Gemini through google-genai (Vertex AI or API key) is hard-coded in most agents (`call_gemini_with_contents`). `utils/llm_backend_utils.py` routes to OpenAI only when the model name contains "gpt", "o1" or "o3", and only for the calls that use that router (section writing, autoraters). Defaults: gemini-3.1-pro-preview (writer, reviewer, plotting), gemini-3-flash-preview (literature discovery, title extraction), gemini-3-pro-image-preview (diagrams). Google Search grounding is a Gemini-only tool. Semantic Scholar API (key optional). Local TeX (pdflatex, bibtex). PyMuPDF and pymupdf4llm. An external PaperBanana checkout at `../../PaperBanana` for few-shot references and style guides (silently skipped if absent). No GPU, no Docker. The Streamlit demo (`frontend/app.py`) can email results over SMTP.

### Reusable components

| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| `methods/prompts/outline_agent.py` | 17-199 | Outline prompt: plotting plan with fixed enums, intro macro vs related-work micro search strategy, section plan with exhaustive citation hints and an anti-hallucination hint format, full JSON example | Write, Read (lit-review planning) | adapt |
| `utils/prompt_utils.py` | 15-43 | `UNIVERSAL_NO_LEAKAGE_PROMPT`: write only from the supplied materials, no training-data recall, anonymity | Write | copy |
| `methods/agents/literature_review_agent.py` | 211-608 | Search-task collection from the outline, candidate discovery prompts, verification, cutoff filter, dedup, BibTeX and citation-map generation | Read, Write | adapt (swap the search tool) |
| `utils/scholar_utils.py` | 34-100 | Semantic Scholar title search: limit 3, fuzzy ratio over 70, +10 for year match, date cutoff | Read, Write, Judge, Contribute | copy |
| `methods/prompts/literature_review_agent.py` | 17-47 | Intro and related-work writer prompt: cite only collected papers, cite at least N, timeline rule, no SOTA claim unless compared in the log | Write | copy |
| `methods/prompts/section_writing_agent.py` | 17-80 | Section writer prompt: tables only from log values, describe figures faithfully, cite only citation-map keys, compile-safety notes | Write | copy |
| `methods/prompts/content_refinement_agent.py` | 17-85 | Revise-from-review prompt with JSON worklog; ignore requests for new experiments | Write | adapt (remove "Never explicitly state a limitation", L84) |
| `methods/agents/content_refinement_agent.py` | 201-444 | Score-gated accept or revert loop with per-axis deltas and worklog | Write | adapt |
| `methods/agents/content_refinement_agent.py` | 111-177, 457-576 | Vision formatting critic on page images (per figure and table issue plus fix, as JSON) and a formatting-only fixer prompt | Write | adapt |
| `methods/prompts/format_agent.py` | 17-90 | Page-limit and layout "gatekeeper" prompt (condensing strategies, table overflow fixes, table values checked against the log). Defined but never imported anywhere | Write | adapt |
| `autoraters/agent_review.py` | 23-211 | Reviewer persona switches, NeurIPS-style review JSON, 3-review ensemble at temperature 0.75 plus an area-chair meta-review, scores averaged and rounded | Judge, Write | adapt |
| `autoraters/prompts/lit_review_quality_prompts.py` | 15-207 | Absolute literature-review rubric: 6 axes 0-100 with weights, anchors, hard caps, penalties, strict JSON | Judge | adapt |
| `autoraters/lit_review_quality.py` | 57-93, 236-320 | Runs that rubric on a PDF at temperature 0; batch stats | Judge | idea only |
| `autoraters/prompts/sxs_quality_prompts.py` | 15-85 | Side-by-side rubrics: literature review (5 criteria) and whole paper (6 criteria, including formatting) | Judge | copy |
| `autoraters/sxs_paper_quality.py` | 151-235 | Both-orders position-bias control and 5-point / 3-point aggregation | Judge | copy (logic) |
| `autoraters/citation_f1.py` | 43-362 | Reference-list extraction, P0 (must-have) / P1 (good-to-have) priority prompt, Semantic Scholar ID resolution, precision, recall, F1 against a ground-truth paper | Judge (only with a reference paper) | idea only |
| `utils/content_parsing_utils.py` | 17-43 | Prompt to extract a clean title from a messy citation string | Judge, Contribute | copy |
| `utils/paper_banana_utils.py` | 39-284 | Plot and diagram planner, stylist and critic prompts with data-fidelity checks and a "No changes needed." stop token | Write | adapt |
| `utils/pdf_utils.py` | 169-293 | `compile_latex` (pdflatex, bibtex, pdflatex twice, timeout), PDF to page images | Write, Contribute | adapt |
| `templates/iclr2025/guidelines.md`, `templates/cvpr2025/guidelines.md` | full | Venue guidelines as markdown for the model (page limits, anonymity, citation commands) | Write | adapt |

#### Component 1 - refinement loop and its stop rule (`methods/agents/content_refinement_agent.py` L201-444)
The first draft is compiled and reviewed (v0). For up to 3 rounds the model receives the last good PDF as bytes, the previous worklog, the current review and score, the guidelines, the experimental log, the citation map and the LaTeX source, and returns a JSON worklog plus the full LaTeX. The new draft is compiled; a failed compile skips to the next round without changing state. It is reviewed again and compared:
- Overall up: accept and continue.
- Overall down: log REJECTED_SCORE_DECREASE, keep the previous version, stop.
- Overall equal: sum the positive and negative changes over the 7 sub-axes (Overall and Confidence excluded); stop and revert if drops exceed gains, else accept and continue.

There is no minimum-quality threshold; the loop optimises for improvement, not for passing a bar. One formatting round follows (vision critic finds issues -> formatting-only fix -> kept if it compiles). The in-loop reviewer uses the same model as the writer (`reflection_model_name`, both default to the same Gemini model), so this is self-review. Excerpt (Apache-2.0), abridged:

```python
# methods/agents/content_refinement_agent.py L376-L421 (abridged)
if new_metrics["Overall"] > old_metrics["Overall"]:
    current_log_entry["outcome"] = "ACCEPTED_SCORE_INCREASE"
elif new_metrics["Overall"] < old_metrics["Overall"]:
    current_log_entry["outcome"] = "REJECTED_SCORE_DECREASE"; break
else:
    if total_drop > total_gain:
        current_log_entry["outcome"] = "REJECTED_DEGRADATION"; break
```

The refinement prompt correctly tells the model to ignore reviewer requests for experiments not in the log, but it also ends with the instruction "Never explicitly state a limitation." (`methods/prompts/content_refinement_agent.py` L84). That conflicts with an evidence-backed write-up and must be removed.

#### Component 2 - citation grounding and reference verification (`literature_review_agent.py` L326-424; `utils/scholar_utils.py` L34-100)
Candidates come from a search-grounded model, but nothing enters the bibliography unless Semantic Scholar title search (limit 3) returns a match with fuzzy ratio over 70 (+10 if the year matches), a non-empty abstract and a publication date before the cutoff. BibTeX is built from Semantic Scholar metadata, never from model output, so authors, venue and year are real. Writers get a citation map with abstracts and are told to use only those keys and to read the abstracts so that sentences about cited work are accurate. Gaps: no post-hoc check that every `\cite{}` key in the final LaTeX is in the bib file (it relies on the prompt and bibtex warnings), and no check that the sentence citing a paper agrees with its abstract. Numerical claims are grounded only by prompt instructions ("Do not hallucinate numbers. Use the exact values provided in the log."); there is no automatic number-to-log check. The Semantic Scholar key is printed to stdout at import (`scholar_utils.py` L28, `citation_f1.py` L41).

#### Component 3 - reviewer and score aggregation (`autoraters/agent_review.py`)
The system prompt is built from three persona switches taken from AgentReview (knowledgeable, responsible, benign; all true by default) plus an overall-score rubric with anchors at 10, 8, 6, 5, 3 and 1. The instruction asks for a THOUGHT section and then JSON with Summary, Strengths, Weaknesses, Originality, Quality, Clarity, Significance (1-4 each), Questions, Limitations, Ethical Concerns, Soundness, Presentation, Contribution (1-4 each), Overall (1-10), Confidence (1-5) and Decision (Accept or Reject only). Three reviews at temperature 0.75 go to an "area chair" meta-review in the same format. The meta-review's numeric fields are then overwritten with the rounded mean of the in-range individual scores:

```python
# autoraters/agent_review.py L149-170 (abridged)
for score, limits in [("Originality", (1, 4)), ..., ("Overall", (1, 10)), ("Confidence", (1, 5))]:
    ...
    if scores:
        review[score] = int(round(np.mean(scores)))
```

The paper's text and its reviewer were both run on Gemini; there is no calibration of this reviewer in the repo.

#### Component 4 - absolute literature-review rubric (`autoraters/prompts/lit_review_quality_prompts.py` L15-207)
A skeptical reviewer persona; expected default 45-70; anchors from 0-20 "Unacceptable" to 93-100 "Exceptional (extremely rare)"; six axes with weights (coverage 20%, relevance 15%, critical analysis 25%, positioning 25%, organisation 10%, citation rigor 5%); hard caps (for example, critical analysis at most 60 if the review is mostly descriptive; positioning at most 60 if novelty is vague); penalties of 5-15 points; a rare +3 to +7 adjustment; a citation-count baseline relative to the venue average (default 58); strict JSON with a 2-5 sentence justification per axis and a 25-word quoting limit. This is the clearest "anti-inflation" rubric pattern I found. Caveat: in the paper this kind of judge correlated with human literature-review preferences at only about 0.07 (Gemini) to 0.23-0.28 (GPT-5) (paper, via helper), so it should not gate a merge without calibration. Also, `autoraters/lit_review_quality.py` L32-48 defines a `PaperReview` schema with different fields that is never used.

#### Component 5 - side-by-side judge with position-bias control (`autoraters/sxs_paper_quality.py` L151-235)
Each pair is judged twice with the order swapped; the second run's winner is mapped back; each run scores +1, -1 or 0; a total of 2 is a win, 1 leaning win, 0 tie, -1 leaning loss, -2 loss, with a 3-point collapse. Temperature 0. Gemini receives both PDFs; OpenAI models receive extracted text plus up to 15 page images per paper. This is directly reusable for "is revision B better than revision A" checks in the Write loop or in CI.

#### Component 6 - input contract and outline prompt
Enforced by asserts (`paper_writer_with_plotting.py` L84-95): `raw_materials/<idea file>` (CLI default `idea_sparse.md`, function default `idea_dense.md`), `raw_materials/experimental_log.md`, and a template directory with `template.tex` and `guidelines.md`. Optional `raw_materials/figures/` with `.pdf/.png/.jpg` (used as-is when plotting is off; the CLI warns compilation may fail if missing). The paper describes sparse (~590 words) and dense (~1,060-1,080 words with equations) idea files and logs of about 1.5k-2.4k words (paper, via helper). The outline prompt's directives (fixed enums for figures; macro vs micro literature tiers; "limitation hypothesis" and "bridge to our method" per cluster; citation hints in either "Author (Exact Paper Title)" form or "research paper or technical report introducing 'X'" form when the author is not known) are a strong planning template for any Write skill.

### Evaluation in the paper (arXiv 2604.05018, via helper)
- Benchmark PaperWritingBench: 200 accepted papers (100 CVPR 2025, 100 ICLR 2025). Raw materials (idea, log) were reverse-engineered from the PDFs by an LLM and anonymised. Not in the repo.
- Baselines: a single-call agent and AI Scientist-v2, all on the same Gemini backbone with the anti-leakage prompt.
- Metrics: citation precision, recall and F1 against the original paper via Semantic Scholar IDs with P0/P1 priority; the absolute literature-review score; two reviewer harnesses (the AI Scientist-v2 reviewer and ScholarPeer); side-by-side raters judged in both orders.
- Human study: 11 AI researchers, 40 papers, blind pairwise Win/Tie/Loss on literature review and overall quality; inter-rater agreement not reported; the paper reports 180 paired evaluations although the design implies 120 pairs (unexplained).
- Judge calibration: none described. Correlation with human judgements: overall quality about 0.57 (Gemini) to 0.65 (GPT-5); literature review about 0.07 (Gemini) to 0.28 (GPT-5). Judge-to-judge 0.56-0.75. The unit and n of these correlations are not stated.
- Headline results: refinement wins 79-81% of side-by-side comparisons with 0% losses and raises AgentReview acceptance by 19 (CVPR) and 22 (ICLR) points; Gemini literature-review score 78.3 vs 71.1 for the human paper on CVPR (the judge rates generated reviews above human ones, consistent with its low human correlation); AI Scientist-v2-reviewer acceptance 48% vs 71% for the human paper (CVPR) and 22% vs 63% (ICLR). About 60-70 LLM calls and about 40 minutes per paper; dollar cost not stated.
- Stated limitations: figure hallucination control limited by PaperBanana; no human-in-the-loop steering; possible pretraining contamination; a quality gap to human papers remains; LLM judges over-reward structure and under-reward narrative and factuality. Ethics: positioned as an assistive tool, humans keep accountability.

### Fit to the five skills
Read: moderate - macro/micro literature planning plus Semantic Scholar-verified retrieval is a good literature-review engine, but nothing explains a paper against a user's own code.
Implement: none - it assumes experiments are finished and summarised in a log.
Write: strong - complete, cleanly separated prompts for outline, grounded intro and related work, section writing from logs, figure planning and critique, LaTeX compile, and a score-gated revise loop.
Judge: moderate - strong rubric and protocol patterns (anti-inflation absolute rubric, both-orders side-by-side, ensemble plus meta-review), but uncalibrated, no per-contribution-type thresholds, and the paper's own human correlations are weak for literature review.
Contribute: weak - only the compile check and citation-key hygiene are relevant.

### What must change to use it in a coding-agent skill
- Replace `call_gemini_with_contents`, `call_gemini_with_images` and the Gemini Google Search grounding tool with the host agent's own model and web search. The prompts are provider-neutral text and can be lifted into markdown.
- Replace JSON-in-code-fence parsing with the agent writing files directly; keep the outline JSON schema as the contract.
- Keep Semantic Scholar verification as a small helper script. Add the two missing checks: every `\cite` key resolves to the bib, and every number in the text appears in the experimental log.
- Make the revise loop target a minimum score with an iteration cap, and review in a clean context (or a different model) instead of self-review. Delete "Never explicitly state a limitation".
- Generalise beyond LaTeX conference papers (tutorial, note, review) by swapping `template.tex` and `guidelines.md`.
- Drop the PaperBanana dependency or vendor a style guide; never `exec()` model-written plotting code outside a sandbox.

### Risks and unknowns
- Self-review loop: writer and reviewer share a model, and the paper's biggest gains are measured on that same kind of reviewer, so part of the gain may be reward hacking.
- The literature-review judge has near-zero agreement with humans (paper, via helper).
- `exec()` of model-generated plotting code in-process (`utils/paper_banana_utils.py` L292-322).
- API key printed to logs at import.
- Dataset not released.
- Venue style files have LPPL or unclear terms.
- Paper numbers here come from a summarising fetch, not a first-hand read; the HTML did not render affiliations.

### Seed claims checked
- Perplexity seed, Apache-2.0: confirmed from `LICENSE` (with LPPL/unclear exceptions for template style files the seed did not mention).
- Perplexity seed, "8 commits total": confirmed.
- Perplexity seed, "Google Cloud AI Research" owner: consistent with README; the paper HTML did not render affiliations.
- Perplexity seed, agents cover outline, literature review, section writing, content refinement, plotting; `autoraters/` for evaluation: confirmed.
- Perplexity seed, "`autoraters/` ... can be repurposed to check whether an implementation produced the evidence needed" (Implement section): contradicted - every autorater judges a finished PDF (or reference list against a ground-truth paper); none inspects code, logs or experiment outputs.
- Perplexity seed, "adopt" verdict in one section and "adapt" in others: I side with adapt, because of Gemini-only plumbing (Google Search grounding), self-review, and the "Never explicitly state a limitation" instruction.
- Perplexity seed, `templates/` as an extension pattern: confirmed (template.tex plus guidelines.md per folder), but style files carry LPPL or unclear terms.
- ChatGPT seed lists it only as a quality benchmark; nothing to check.

### Verdict: adapt - the Apache-2.0 prompts for outline, grounded literature writing, section writing and score-gated refinement, plus the judge rubrics and both-orders side-by-side protocol, are the strongest Write and Judge material in scope, once the Gemini plumbing is replaced and the self-review and "no limitations" issues are fixed.

## HKUDS/AI-Researcher

- Full SHA inspected: 6183315df2d475fbfd123ea7a0756cc54a632d57 (head commit 2026-11-23)
- Licence (from LICENSE file, with path): NO LICENSE FILE. The recursive tree at the pinned SHA (1464 blobs) contains no LICENSE, LICENCE, COPYING or NOTICE file at any depth. README.md (1076 lines) contains no licence statement or badge. The only licence signal is package metadata: `setup.cfg` line `license = MIT`. `pyproject.toml` has only a build-system block. GitHub's API detects no licence, which matches. | other licence notices found: none in the files I opened. `research_agent/inno/fn_call_converter.py` contains comments tying it to the OpenHands CodeAct tool interface (OpenHands is a separate project; no attribution or licence header in the file). `research_agent/inno/environment/mdconvert.py` and `.../markdown_browser/mdconvert.py` have no header although the name matches a widely copied markdown-conversion module; provenance not verified. `paper_agent/*/writing_templates/` hold about 550 text files named after published papers (for example a template per section derived from a well-known few-shot language-model paper), which look like section extracts or paraphrases of third-party papers; their copyright status is unclear. `benchmark/final/*.json` embed paper abstracts and author lists. Plain reading: a `license = MIT` string in setup.cfg is a metadata claim without the licence text or copyright line that MIT requires to be reproduced; I treat the licence as unclear and apply the restricted-source rule (designs described in my own words, no prompt text copied beyond short phrases).
- Owner credibility: HKUDS, a university data-science lab (paper affiliation: The University of Hong Kong, via helper). Paper: "AI-Researcher: Autonomous Scientific Innovation", arXiv 2505.18705 v1, 24 May 2025 - https://arxiv.org/abs/2505.18705. README (L73) claims acceptance as a NeurIPS 2025 Spotlight; the arXiv record does not state a venue (via helper), so the venue is not verified.
- Maintenance: head commit 2026-11-23; 36 commits on the default branch (API pagination); 53 open issues (API `open_issues_count`, includes PRs).
- What it is: An end-to-end "AI scientist" for ML research. Given a benchmark instance (target paper anonymised into reference papers plus either an explicit idea, Level 1, or no idea, Level 2), agents pick GitHub repos and arXiv sources, survey math-to-code mappings, plan, implement and run code inside a GPU Docker container, have a judge agent check the implementation, analyse results and run more experiments, then a separate paper agent writes an ICLR-format LaTeX paper from the agent logs and project code. It also ships Scientist-Bench instance files and the scripts used to build them, plus a Gradio web UI.
- Architecture (first-hand, `research_agent/run_infer_plan.py` L104-480 for Level 1; `run_infer_idea.py` for Level 2):
  1. Prepare Agent (`inno_agent/prepare_agent.py`, cheap model): choose at least 5 reference repos from a GitHub search, list reference papers; arXiv LaTeX sources downloaded by a tool.
  2. Level 2 only: Idea Agent (`inno_agent/idea_agent.py`) is called 5 times to generate ideas from the papers (`IDEA_NUM = 5`, `run_infer_idea.py` L180), then once more to pick and enhance the most novel one, scoring on novelty, feasibility and completeness. No external novelty check.
  3. Survey Agent (`inno_agent/survey_agent.py`): a three-agent hand-off loop. The survey agent splits the idea into "atomic" academic concepts; a paper-survey agent extracts the math formula for each from the downloaded papers; a code-survey agent finds the matching code in the repos; notes accumulate as {definition, formula, papers, code, codebases} and are merged at the end.
  4. Plan Agent (`inno_agent/plan_agent.py` with `tools/inno_tools/planning_tools.py`): structured plan through four tool calls - dataset (location, task, loading, preprocessing, dataloader), model (inputs, outputs, components), training (pipeline, loss, optimiser, config, logging), testing (metric, data, code). Candidate datasets, baselines and metrics come from a per-category `metaprompt` module under `benchmark/process/dataset_candidate/`.
  5. Machine Learning Agent (`inno_agent/ml_agent.py`, main model): writes a self-contained project (fixed layout data/, model/, training/, testing/, data_processing/, `run_training_testing.py`), may not import from reference repos, must use the real dataset, and must run exactly 2 epochs of train plus test (prompt in `run_infer_plan.py` L205-320). Tools: file ops, `run_python`, `execute_command` in Docker.
  6. Judge Agent plus Code Review Agent (`inno_agent/judge_agent.py`): the judge hands specific atomic ideas to a code reviewer (read-only tools: read file, tree, terminal paging) that checks the project is not a toy implementation; the judge ends with `case_resolved(fully_correct, suggestion{atomic idea: fix})`.
  7. Fix loop: up to `max_iter_times` rounds of ML agent then judge, breaking when the judge's last message contains the literal string `"fully_correct": true` (L353-407). The default is 0 everywhere (`run_infer_plan.py` argparse, `main_ai_researcher.py` L30, `.env.template` `MAX_ITER_TIMES=0`), so out of the box the judge's feedback is produced once and never acted on.
  8. Submit: the ML agent reruns `run_training_testing.py` with more epochs, allowed to change only the epoch count, and must end with `case_not_resolved` if the code is not runnable (L414-431).
  9. Experiment Analysis Agent (`inno_agent/exp_analyser.py`) then ML agent, 2 fixed rounds (`EXP_ITER_TIMES = 2`): analyse results against reference papers (with a vision tool for plots), propose ablations and further experiments, ML agent runs them.
  10. Paper agent (`paper_agent/writing.py`): methodology -> related work -> experiments -> introduction -> conclusion -> abstract, each by a section composer (default gpt-4o-mini) that iterates a LaTeX structure 3 times (`structure_iterations=3`), detailises each subsection with a randomly chosen "writing template" from `paper_agent/<field>/writing_templates/<section>/`, fuses subsections and applies a final "writing checklist" revision; then bib extraction and pdflatex/bibtex compile (`paper_agent/tex_writer.py`).
- Runtime dependencies: LiteLLM (`research_agent/inno/core.py`) so any provider can be configured; defaults gpt-4o-2024-08-06 and gpt-4o-mini (`research_agent/constant.py`), `.env.template` defaults to a Gemini 2.5 model via OpenRouter; paper agent uses its own OpenAI-style `GPTClient`. Docker is mandatory (prebuilt image `tjbtech1/airesearcher:v1`, PyTorch with CUDA; `--gpus` passed when `GPUS` is set). GPUs effectively required (prompts demand training "on the GPU device"). Playwright/browsergym browser environment, GitHub token for repo search, arXiv. Heavy dependency list in setup.cfg (about 55 packages including docling, chromadb, sentence_transformers, faster_whisper, moviepy). A committed `paper_agent/.env` lists eight provider key names with empty values (155 bytes; values not recorded).

### Reusable components
(Licence unclear: every row is "idea only" or "adapt as own-words re-implementation"; no text copied.)

| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| `research_agent/inno/agents/inno_agent/survey_agent.py` | 237-350 (hand-off functions), 144-160 (note merge) | Atomic-concept decomposition: concept -> formula from paper -> code from repo, accumulated as structured notes | Read, Implement | idea only |
| `research_agent/run_infer_plan.py` | 205-320 | Implementation brief: fixed project layout, no imports from reference code, real dataset, 2-epoch smoke run, no placeholder code, verification checklist | Implement | idea only |
| `research_agent/run_infer_plan.py` | 353-431 | Implement -> judge -> fix loop with structured verdict, then "submit" stage where only epochs may change | Implement | idea only |
| `research_agent/inno/agents/inno_agent/judge_agent.py` | 25-132 | Judge plus read-only code reviewer; verdict schema {fully_correct: bool, suggestion: {atomic idea: fix}} | Implement, Judge (code evidence) | idea only |
| `research_agent/inno/tools/inno_tools/planning_tools.py` | 8-125 | Plan schema as four tool signatures (dataset, model, training, testing) | Implement | idea only |
| `research_agent/inno/agents/inno_agent/exp_analyser.py` | 20-106 | Results analysis that returns {analysis_report, further_plan{experiment: description}} | Implement, Write | idea only |
| `research_agent/inno/agents/inno_agent/idea_agent.py` | 28-127 | Idea proposal outline (challenges, existing methods, motivation, method, technical details, expected outcomes) and generate-5-then-select pattern | Read | idea only |
| `paper_agent/experiments_composing.py` | 118-163, 226-267, 269-367 | Fill-results-from-logs prompt ("only include results clearly present") and section composition from agent logs plus project code | Write | idea only |
| `paper_agent/section_composer.py` | 28-166 | Generic structure -> subsections -> fuse -> checklist composer with checkpoints | Write | idea only |
| `benchmark/final/*/*.json` (e.g. `benchmark/final/vq/rotation_vq.json`) | full | Benchmark instance schema: target paper metadata, ranked `source_papers` with type and justification, `task1` (explicit idea) and `task2` (open) instructions | Judge, Implement (test fixtures) | idea only |
| `benchmark_collection/prompts/*.md` | full (4-18 lines each) | Prompts to anonymise a target paper and turn it into Level 1 / Level 2 tasks | Judge (building eval sets) | idea only |

#### Component 1 - how "the code ran and the results are real" is checked
Entirely by agents and prompts; there is no programmatic check. Evidence:
- The ML agent is told to train 2 epochs on the real dataset and test in one script, and that it cannot stop until that is done (`run_infer_plan.py` L217, L374). Nothing verifies that a log file, metric file or checkpoint exists.
- The judge and code reviewer read the code (read-only tools) and judge it against the atomic ideas and "not a toy implementation" (`judge_agent.py` L52-61, L91-99). They do not re-run anything.
- The loop exit is a substring match on the judge's message (L406), and with the default `MAX_ITER_TIMES=0` it never runs.
- In the submit stage the agent itself runs the script and reports results through `case_resolved`; failure is self-declared via `case_not_resolved` (L426-427).
- The paper agent then reads results from the agents' cached conversation JSON (`experiment_analysis_agent_iter_refine_*.json`, `machine_learning_agent_iter_refine_*.json`) and the project source (`experiments_composing.py` L284-313), not from raw output files. Its final checklist asks for "statistical significance tests" and "detailed ablation studies" (L248-256) whether or not they were run, which pushes toward invented content despite the earlier "do not generate or assume results" instruction (L152-156).
The paper (via helper) defines completeness and correctness as LLM-agent judgements (code-review agent and a 1-5 judge score) with no independent re-execution or numbers-to-log check, matching the code.

#### Component 2 - paper-writing stage input contract
Inputs (first-hand): research field and instance id (`paper_agent/writing.py`), the benchmark JSON for the target (via `load_benchmark_data`), the cached agent transcripts from the research run, the generated project directory (`workplace/project/`, whole files concatenated into the prompt), and a pool of per-field, per-section writing templates picked at random. Output: per-section .tex files assembled into `iclr2025_conference.tex` and compiled. Citations: the related-work prompt asks the model to cite 4-10 papers per subsection, not to cite non-existent papers, and to list BibTeX at the end (`related_work_composing_using_template.py` L111-143); `writing_fix.py` L35-70 cuts everything after the first `@` line into the .bib file. There is no lookup of any reference against arXiv or Semantic Scholar, so hallucinated references are possible and undetected. This is a clear contrast with PaperOrchestra.

#### Component 3 - Scientist-Bench and its rubric
First-hand: 27 instance files under `benchmark/final/` (diffu_flow 4, gnn 9, reasoning 2, recommendation 6, vq 6); the paper reports 22 papers in four domains, so the repo has more instances and an extra reasoning category. Each instance carries the anonymisation-ready target paper metadata, 15-20 ranked source papers with type labels and justifications, and two task texts (`task1` with the method spelled out, `task2` open-ended). The construction pipeline (`benchmark_collection/0_crawl_paper.py`, `1_create_inno_graph.py`, prompts) crawls papers, builds an "innovation graph" and generates the tasks.
The paper-quality rubric is NOT in the repository: I found no file implementing the pairwise -3..+3 comparison against the original paper, the "comparable" rate, or the multi-judge setup (no evaluator, reviewer or rubric file in the tree outside generated example projects). From the paper (via helper): pairwise generated vs original paper in random order, integer -3 to +3 with justification on ICLR-style criteria (novelty, rigour, empirical validation, impact), 16 assessments per paper at temperature 1.0 across five judge models, reported as mean and "% at or above -1". Implementation is scored as completeness (runnable, non-toy, judged by the code-review agent) and correctness (1-5 judge score). Judge validation used 32 accepted vs rejected ICLR paper pairs (65.6-90.6% agreement with the accept decision depending on model); no human rating of the generated papers and no agreement statistics.

#### Component 4 - atomic concept to formula to code survey (`survey_agent.py`)
The most transferable design idea in the repo for the Implement and Read skills: before coding, enumerate atomic concepts of the method, and for each record the exact formula from the paper and the matching code location in a reference implementation; the implementer is then held to "every atomic concept implemented" and the judge checks concept by concept. In a coding-agent skill this becomes a concept table (concept, formula, paper location, reference code location, our code location, test) that doubles as Judge evidence.

#### Component 5 - plan schema (`planning_tools.py`)
Four structured sections (dataset, model, training, testing) with explicit fields such as dataset location, read and preprocessing steps, key components, loss, optimiser, monitoring and logging, test metric and test code. A good skeleton for an experiment manifest in Implement.

### Evaluation in the paper (arXiv 2505.18705, via helper)
- Scientist-Bench: 22 target papers (2022-2024) across diffusion, vector quantisation, GNNs and recommender systems; Level 1 has 22 tasks, Level 2 is reported as 6 in Table 1 but "5" in Section 4.1 (internal inconsistency). The repo's `benchmark/final/` also contains a `reasoning` category not in that table.
- Results: 93.8% implementation completeness with Claude backbones; mean correctness 2.65 of 5; Level 1 paper ratings against the original paper mean -0.53 (GPT-4o judge) to -1.70 (Claude-3.7 judge), "comparable" 13.6-81.8% depending on judge, i.e. strongly judge-dependent; prose ranges in Section 4.3 do not match Table 2.
- Only baseline is the original human paper; no other AI-scientist system compared.
- Limitations reported: architecture substitutions (a claimed diffusion transformer built as a ViT), recurring tensor-shape and NaN errors, missed advanced techniques, no external memory, LLM reviewers may overvalue presentation, single-task case study. No cost, time or ethics statement.

### Fit to the five skills
Read: weak - the idea agent and survey agent read papers, but only inside the full Docker pipeline; the atomic concept-formula-code note format is the useful idea.
Implement: moderate - the best end-to-end design in scope for paper-to-code (survey, plan schema, fixed project layout, smoke run, concept-by-concept judge, analysis-driven extra experiments), but evidence checking is prompt-only and the code is tightly bound to Docker, GPUs and LiteLLM.
Write: weak - section composers write from agent chat logs, pick random templates derived from third-party papers, have no citation verification and a checklist that invites unsupported claims.
Judge: weak - the paper-quality judge is not in the repo; the implementation judge is a single-agent verdict; the bench instance format is a useful idea for test fixtures.
Contribute: none.

### What must change to use it in a coding-agent skill
- Licence first: without a LICENSE file (only a setup.cfg string) nothing can be copied; re-implement the designs in our own words, or ask the maintainers to add a licence file.
- Replace the Docker, browser and LiteLLM runtime with the host coding agent's own shell and file tools; the agent roles become steps in one skill (survey -> plan -> implement -> smoke run -> concept review -> full run -> analysis).
- Add programmatic evidence checks the repo lacks: run command, exit code, wall time, seed and environment captured to a manifest; metrics read from files the script writes; every number in the write-up traced to that file.
- Make the judge-fix loop actually iterate (non-zero cap) with a structured verdict parsed as JSON, not a substring match.
- Feed the Write stage raw result files and the manifest, not agent transcripts; drop the "statistical significance" checklist item unless tests were run; add reference verification (as in PaperOrchestra).
- Drop GPU assumptions so it works on a user's existing data and CPU workflows.

### Risks and unknowns
- Licence unclear (no LICENSE file); third-party paper-derived writing templates and embedded abstracts.
- Results can be reported without any machine-checked link to real outputs; the default configuration skips the fix loop.
- Writing stage can hallucinate references and statistics.
- Evaluation code for the headline paper-quality numbers is absent, so results cannot be reproduced from the repo.
- Venue (NeurIPS 2025 Spotlight) claimed in README only, not verified.
- Paper numbers here come from a summarising fetch and the paper itself has several table/prose inconsistencies.
- Broad attack surface if run: browser automation, GitHub token, `--userns=host` Docker.

### Seed claims checked
- Perplexity seed, licence "Not verified": now resolved - no LICENSE file; only `license = MIT` in setup.cfg; README silent. Treat as unclear.
- Perplexity seed, "36 commits total": confirmed (36 pages of 1 commit at the pinned SHA).
- Perplexity seed, "heavy Docker/GPU/API assumptions": confirmed (mandatory Docker image, CUDA base, GPU prompts, GitHub token, browser).
- Perplexity seed, "`benchmark/` and `benchmark_collection/` - task definitions and evaluation structures": partly contradicted - task definitions and construction scripts exist, but the paper-evaluation rubric and judge code are not in the repo.
- Perplexity seed, "`examples/` - detailed prompt-style examples of translating a paper idea into implementation steps": contradicted in substance - `examples/*` hold generated project code, paper PDFs, GIFs and videos plus PDF-to-video scripts; the idea-to-implementation texts are in the README and benchmark JSON, not prompt examples.
- Perplexity seed, verdict "reference only": agreed.
- ChatGPT seed lists this repository only as a quality benchmark excluded from its recommendations; nothing to check.

### Verdict: reference only - the atomic concept-formula-code survey, the plan schema and the implement-judge-fix-analyse loop are the best Implement design ideas in scope, but the repository has no licence file, verifies results only by agent opinion, ships no evaluation code for its paper-quality rubric, and is bound to Docker, GPUs and LiteLLM.

## 4. Cross-cutting observations

Shared patterns
- Both pipelines separate planning (outline or plan schema) from writing or coding, and both keep a structured intermediate artefact (PaperOrchestra `outline.json`; AI-Researcher survey notes and plan tool calls). For standalone skills, these intermediate artefacts are the natural hand-off contracts between Read, Implement and Write.
- Both rely on LLM judges inside their own loops, using the same or a related model as the generator, and neither calibrates the judge against human reviewers. PaperOrchestra at least measures it in the paper (moderate for overall quality, about 0.57-0.65; near zero for literature review, about 0.07-0.28; via helper). AI-Researcher only checks accept-vs-reject agreement on 32 real ICLR pairs.
- Neither has a hard evidence check linking numbers in the text to machine-written result files. PaperOrchestra relies on prompts plus the experimental log as "ground truth"; AI-Researcher writes from agent transcripts.
- Only PaperOrchestra verifies that references exist (Semantic Scholar with a fuzzy-title threshold, BibTeX built from metadata).

Best single component per skill (from these two repositories)
- Read: PaperOrchestra outline literature plan plus Semantic Scholar verification (`methods/prompts/outline_agent.py` L40-61, `utils/scholar_utils.py` L34-100); for code-aware reading, the AI-Researcher atomic concept-formula-code note idea (`survey_agent.py`, idea only).
- Implement: AI-Researcher's survey -> plan schema -> implement -> concept-by-concept judge -> analysis loop (`run_infer_plan.py` L104-480, idea only; licence unclear).
- Write: PaperOrchestra's prompt set (`methods/prompts/*.py`, `utils/prompt_utils.py`) with the score-gated loop (`content_refinement_agent.py` L201-444), after removing "Never explicitly state a limitation".
- Judge: PaperOrchestra's anti-inflation absolute rubric (`autoraters/prompts/lit_review_quality_prompts.py`) as a template for per-axis scorecards, plus the both-orders side-by-side protocol (`autoraters/sxs_paper_quality.py` L151-235) for revision comparisons; the AgentReview-style reviewer JSON (`autoraters/agent_review.py`) as a general paper scorecard.
- Contribute: nothing substantive; only PaperOrchestra's `compile_latex` build check (`utils/pdf_utils.py` L169-293).

Gaps where nothing good exists in these two
- A judge validated against humans with per-contribution-type thresholds (tutorial, note, review, technical report); both target conference papers only.
- Numeric claim verification (every number in the text traced to a result file) and an evidence manifest.
- A minimum-quality stop rule; PaperOrchestra stops on non-improvement only, AI-Researcher has no score at all.
- Reading a paper against the user's own codebase; both read papers only to write or to implement from scratch.
- Anything for Contribute (schema validation, PR workflow).

## 5. Excluded or dead-end items

- PaperOrchestra `frontend/` (Streamlit demo with SMTP email): demo only, not relevant to the skills; only skimmed.
- PaperOrchestra `methods/prompts/format_agent.py`: defined but unused in the pipeline (listed as a component anyway because the prompt is useful).
- PaperOrchestra dataset (PaperWritingBench): not in the repo; README says it will be released later.
- PaperOrchestra PaperBanana dependency: external repo at `../../PaperBanana`, not part of this repository; not reviewed.
- PaperOrchestra paper PDF: over the 10 MB fetch limit; the HTML version was read instead (affiliations did not render).
- AI-Researcher `web_ai_researcher.py` (Gradio UI), `research_agent/inno/environment/*` (browser and Docker plumbing), `research_agent/inno/memory/*`, `examples/*` (generated projects, PDFs, GIFs, videos, PDF-to-video scripts), `benchmark/process/dataset_candidate/*` (520 dataset files): infrastructure or generated output; not read in depth.
- AI-Researcher paper-quality evaluation code: searched the tree for evaluator, review, judge, rubric and score files; none outside generated example projects. Dead end.
- AI-Researcher `paper_agent/*/writing_templates/` (about 550 files): not read individually; filenames indicate per-section texts derived from published papers, so excluded on copyright grounds.
