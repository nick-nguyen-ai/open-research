# Structure of influential AI technical reports and engineering write-ups (for the "Technical report" contribution type)

Scope: 10 exemplars, 4 landmark model reports (Kind A) and 6 engineering / applied-system write-ups (Kind B). Goal is a template and reviewer checklist for a platform contribution that describes a non-trivial workflow or system built from existing tools, with measured results but no new method.

Method notes and caveats:
- Section length shares for web posts and for Mistral 7B are approximate estimates made by a summarising fetch tool, not hand counts. Treat them as rough proportions.
- GPT-4 report: pages 1-14 (the whole main body) were read directly from the PDF, so its shares are page counts.
- Llama 3 and DeepSeek-V3 HTML versions were truncated at about 100k characters by the fetch tool. Their figure and table counts are "at least N in the portion read", and page shares could not be computed (see Gaps).
- Derived material (skeleton, template, checklist) sits under Inferences and each item is tagged as OBSERVED (with an "n of 10" count) or PRESCRIBED (added because the exemplars mostly lack it).

## Q1. Kind A - how landmark model technical reports are structured

### Takeaway
Landmark model reports put the headline result in the abstract and on the first page or two (a benchmark chart or summary table), then walk the build pipeline in order (data, architecture, infrastructure, training, post-training), then results against named baselines, then limitations and safety. They are long, table-heavy, and disclose configs and compute, except where a lab explicitly withholds them, in which case the best example says so in a dedicated scope section.

### Why each was chosen
- GPT-4 Technical Report (2023) - the archetypal "technical report" label, notable for an explicit scope-and-withholding section and for prediction-before-result evidence.
- The Llama 3 Herd of Models (2024) - the most exhaustive open-weights report, with unusually candid infrastructure and failure disclosure.
- DeepSeek-V3 Technical Report (2024) - strongest cost disclosure (GPU hours and dollars in the introduction) and a "suggestions to hardware vendors" section, i.e. lessons aimed at practitioners.
- Mistral 7B (2023) - the short-form extreme (a few pages), shows how little structure a credible report needs.

### Cited Findings

GPT-4 Technical Report
- Main body is 14 pages of a document listed at about 100 pages; the remainder is appendices plus a long system card - [GPT-4 Technical Report, arXiv 2303.08774](https://arxiv.org/abs/2303.08774)
- Main-body sections in order: 1 Introduction (~1.3 pages), 2 Scope and Limitations of this Technical Report (~0.4), 3 Predictable Scaling (~2, with 3 figures), 4 Capabilities incl. 4.1 Visual Inputs (~5.5), 5 Limitations (~2), 6 Risks and mitigations (~3), 7 Conclusion (~0.3) - [GPT-4 PDF, pp.1-14](https://arxiv.org/pdf/2303.08774)
- The abstract states the headline result (a simulated bar exam score around the top 10% of test takers) and the predictable-scaling claim (performance predicted from runs using no more than 1/1,000th of the compute) - [GPT-4 PDF, p.1](https://arxiv.org/pdf/2303.08774)
- Section 2 explicitly withholds architecture, model size, hardware, training compute, dataset construction and training method, citing competition and safety - [GPT-4 PDF, p.2](https://arxiv.org/pdf/2303.08774)
- Main body has 9 figures and 7 tables: scaling-law prediction plots (Figs 1-2), an inverse-scaling plot (Fig 3), exam results table and bar chart (Table 1, Fig 4), academic benchmark table vs GPT-3.5 and SOTA with shot counts per row (Table 2), multilingual bar chart (Fig 5), a visual-input example (Table 3), factuality and TruthfulQA bar charts with error bars (Figs 6-7), calibration curves before and after post-training (Fig 8), side-by-side early vs final model outputs on red-team and refusal prompts (Tables 4-7), and an incorrect-behaviour-rate chart (Fig 9) - [GPT-4 PDF, pp.3-14](https://arxiv.org/pdf/2303.08774)
- Evaluation setup disclosure in the body: contamination checks with a variant excluding seen questions and the lower score reported, held-out test exams, shot counts per benchmark, human-preference eval on 5,214 prompts with blinded labellers described in a footnote - [GPT-4 PDF, pp.4-7](https://arxiv.org/pdf/2303.08774)
- Limitations section shows the model's own failure modes, including an incorrect TruthfulQA answer and a calibration regression after post-training - [GPT-4 PDF, pp.10-11](https://arxiv.org/pdf/2303.08774)
- Predictions for HumanEval were registered before training finished, then compared with the final run (a before-the-fact evidence pattern) - [GPT-4 PDF, p.4](https://arxiv.org/pdf/2303.08774)

The Llama 3 Herd of Models
- Top-level structure: Introduction, General Overview, Pre-Training (data, architecture/scaling laws, infrastructure and reliability, training recipe), Post-Training (modeling, data, capabilities), Results (pre-trained, post-trained, human evals, safety incl. a Limitations subsection), Inference, Vision Experiments, Speech Experiments, Related Work, Conclusion - [arXiv 2407.21783 HTML](https://arxiv.org/html/2407.21783)
- Key results appear early: a model overview table (Table 1) and a flagship benchmark comparison (Table 2) sit in the introduction - [arXiv 2407.21783 HTML](https://arxiv.org/html/2407.21783)
- In the portion read: at least 9 figures (overview/architecture, scaling-law plots, parallelism diagrams, code examples) and at least 7 tables (model overview, benchmarks, hyperparameters, MFU/infrastructure, root causes of job interruptions, post-training data statistics) - [arXiv 2407.21783 HTML](https://arxiv.org/html/2407.21783)
- Reproducibility disclosure includes optimiser and learning-rate schedules, approximate data-mix proportions (about half general knowledge, a quarter math/reasoning, 17% code, 8% multilingual), FLOPs budget, GPU counts, and MFU of 38-43% - [arXiv 2407.21783 HTML](https://arxiv.org/html/2407.21783)
- Operational failure disclosure: 466 job interruptions over a 54-day window (419 unexpected) with a root-cause table - [arXiv 2407.21783 HTML](https://arxiv.org/html/2407.21783)
- No standalone limitations or lessons section in the portion read; limitations sit under Safety and reliability lessons sit inside the infrastructure section - [arXiv 2407.21783 HTML](https://arxiv.org/html/2407.21783)

DeepSeek-V3 Technical Report
- Structure: 1 Introduction, 2 Architecture, 3 Infrastructures (clusters, training framework, FP8 training, inference and deployment, 3.5 Suggestions on Hardware Design), 4 Pre-Training (data, hyperparameters, long context, evaluations, discussion), 5 Post-Training (SFT, RL, evaluations, discussion), 6 Conclusion, Limitations, and Future Directions, then appendices (contributions, low-precision ablations, expert specialisation) - [arXiv 2412.19437 HTML](https://arxiv.org/html/2412.19437)
- The abstract gives headline numbers (parameters, tokens, 2.788M H800 GPU hours) and a benchmark bar chart follows the abstract on page 1 - [arXiv 2412.19437 HTML](https://arxiv.org/html/2412.19437)
- Table 1 in the introduction gives training cost by stage in GPU hours and dollars (about $5.576M at an assumed $2 per GPU hour) and states that prior research and ablation costs are excluded - [arXiv 2412.19437 HTML](https://arxiv.org/html/2412.19437)
- Each of the pre-training and post-training sections ends with its own "Discussion" subsection (ablations and lessons placed next to the results they explain) - [arXiv 2412.19437 HTML](https://arxiv.org/html/2412.19437)
- In the portion read: at least 8 figures (benchmark chart, architecture diagrams, pipeline scheduling diagrams, FP8 framework, long-context test) and at least 4 tables (cost, pipeline bubble/memory comparison, base-model benchmark comparison, ablation) - [arXiv 2412.19437 HTML](https://arxiv.org/html/2412.19437)

Mistral 7B
- Sections and rough shares: Abstract (~6%), Introduction (~10%), Architectural details (~17%), Results (~22%), Instruction Finetuning (~12%), Adding guardrails (~15%), Conclusion (~3%), Acknowledgements, References - [arXiv 2310.06825 HTML](https://arxiv.org/html/2310.06825)
- Headline result in the abstract's second sentence (beats the best open 13B model) - [arXiv 2310.06825 HTML](https://arxiv.org/html/2310.06825)
- 6 figures (3 mechanism diagrams, benchmark bar chart, results-by-size chart, human-eval example) and 5 tables (architecture parameters, benchmark comparison, chat-model scores, system-prompt effect, side-by-side answers) - [arXiv 2310.06825 HTML](https://arxiv.org/html/2310.06825)
- All baselines were re-run through the authors' own evaluation pipeline, with protocol differences from the baseline paper stated explicitly - [arXiv 2310.06825 HTML](https://arxiv.org/html/2310.06825)
- No dedicated limitations section; no training compute or data details - [arXiv 2310.06825 HTML](https://arxiv.org/html/2310.06825)

### Inferences
- All 4 Kind A reports put a quantitative headline in the abstract and a results table or chart within the first one or two pages (4 of 4).
- Section order follows the build pipeline (data then model then infrastructure then training then results), which maps naturally onto "workflow stages" for an applied report.
- The best evidence habits worth borrowing: same-harness re-runs of baselines (Mistral), shot counts and protocol per row (GPT-4 Table 2), contamination statement (GPT-4, Llama 3), cost table by stage (DeepSeek), failure root-cause table (Llama 3), explicit statement of what is withheld (GPT-4 Section 2).

### Gaps
- Page shares for Llama 3 and DeepSeek-V3 could not be computed (HTML has no page numbers and was truncated); the contents of DeepSeek-V3 Section 6 and later Llama 3 sections (safety charts, vision, speech, conclusion) were not read.
- Qwen and Gemini reports were not analysed, to stay within the tool budget.

## Q2. Kind B - how engineering and applied-system write-ups are structured

### Takeaway
The applied write-ups are short (roughly 3k-6k words), diagram-led, and organised as "what we built, how it works, how we evaluated it, what was hard, what we recommend". Only 3 of the 6 report measurements of a system the authors themselves built (multi-agent research system, Contextual Retrieval, the job-search assistant post); the other 3 are experience or opinion pieces. Even the measured ones rarely disclose eval-set size, judge model, run counts or variance.

### Why each was chosen
- "How we built our multi-agent research system" (AI lab engineering blog, 2025) - closest to the target type: a production system assembled from models and tools, with measured gains, token cost multiples and failure modes.
- "Building effective agents" (AI lab, Dec 2024) - very widely cited patterns piece; shows the diagram-per-component style, but it is an experience piece without measurements (useful as a contrast).
- "Introducing Contextual Retrieval" (AI lab, 2024) - a workflow built from existing components (embeddings, BM25, reranker, prompt caching) with before/after metrics, configs, cost per million tokens and the prompt shown. The best single model for the template.
- "What We Learned from a Year of Building with LLMs" (multi-author practitioner essay, 2024) - the canonical lessons-learned piece; shows sentence-headline style.
- "Your AI Product Needs Evals" (independent practitioner, 2024) - a case-study evaluation write-up showing prompts, test code and tooling screenshots.
- "Musings on building a Generative AI product" (large-tech engineering blog, 2024) - a production RAG/agent system post with a "what came easy / where we struggled" structure and latency numbers.

### Cited Findings

Multi-agent research system
- Sections (approx share): untitled intro (~4%), Benefits of a multi-agent system (~16%), Architecture overview (~9%), Prompt engineering and evaluations (~24%), Effective evaluation of agents (~16%), Production reliability and engineering challenges (~13%), Conclusion (~6%), Appendix of tips (~10%) - [Engineering blog post](https://www.anthropic.com/engineering/multi-agent-research-system)
- Opens with what the feature does and that the post covers lessons from prototype to production; the first headline number (90.2% improvement over a single-agent setup on an internal eval) arrives roughly 500 words in - [Engineering blog post](https://www.anthropic.com/engineering/multi-agent-research-system)
- Figures: an orchestrator-worker architecture diagram, a process/sequence diagram of the full workflow, and a usage-category plot; no tables - [Engineering blog post](https://www.anthropic.com/engineering/multi-agent-research-system)
- Measurements: token usage explains 80% of BrowseComp variance (three factors explain 95%), agents use about 4x chat tokens and multi-agent about 15x, parallelism cuts research time up to 90%, a tool-description rewrite cut task time 40% - [Engineering blog post](https://www.anthropic.com/engineering/multi-agent-research-system)
- Eval disclosure is partial: LLM-judge rubric criteria are named and an early eval set of about 20 queries is mentioned, but the judge model, full eval size, run counts and confidence intervals are not given - [Engineering blog post](https://www.anthropic.com/engineering/multi-agent-research-system)
- Lists concrete failure modes (over-spawning subagents, endless searching, duplicated work, preferring SEO content) and states where the approach fits poorly (tasks needing shared context such as most coding) - [Engineering blog post](https://www.anthropic.com/engineering/multi-agent-research-system)
- Style: numbered sections, bold lead-in principle sentences followed by short explanation, first-person plural - [Engineering blog post](https://www.anthropic.com/engineering/multi-agent-research-system)

Building effective agents
- About half the piece is a catalogue of patterns, each with one schematic diagram (8 diagrams total) and a bold "when to use this" label - [Engineering blog post](https://www.anthropic.com/engineering/building-effective-agents)
- Opens with the main finding drawn from working with many teams (simple composable patterns beat complex frameworks), i.e. conclusion first - [Engineering blog post](https://www.anthropic.com/engineering/building-effective-agents)
- No benchmark numbers or controlled comparisons; evidence is experience-based - [Engineering blog post](https://www.anthropic.com/engineering/building-effective-agents)
- Appendices carry practical material (applications in practice; tool-design advice) - [Engineering blog post](https://www.anthropic.com/engineering/building-effective-agents)

Contextual Retrieval
- Sections (approx): problem framing (~15%), primer on the existing pipeline (~20%), the change and its implementation, cost, method and results (~25%), reranking extension with latency/cost trade-off (~15%), conclusion as a numbered list of findings (~8%), appendix pointing to full results - [Blog post](https://www.anthropic.com/news/contextual-retrieval)
- Headline numbers (49% and 67% fewer retrieval failures) appear in the third paragraph - [Blog post](https://www.anthropic.com/news/contextual-retrieval)
- Figures: two pipeline diagrams (baseline hybrid RAG; contextual preprocessing), two before/after bar charts, a reranking pipeline diagram, a full-results chart; plus a before/after chunk example and the full context-generation prompt as code blocks - [Blog post](https://www.anthropic.com/news/contextual-retrieval)
- Metric defined explicitly (1 minus recall@20); baselines are embeddings-only and embeddings plus BM25; results averaged over several domains (code, fiction, papers); configs given (top-k values tried, reranking 150 down to 20, embedding models compared) - [Blog post](https://www.anthropic.com/news/contextual-retrieval)
- One-time preprocessing cost stated as about $1.02 per million document tokens under stated chunk and document size assumptions; reranking latency/cost trade-off discussed - [Blog post](https://www.anthropic.com/news/contextual-retrieval)
- A "considerations" subsection lists conditions affecting results (chunking choices, embedding model, number of chunks) and tells readers to run their own evals - [Blog post](https://www.anthropic.com/news/contextual-retrieval)
- Per-domain numbers and dataset sizes are not in the body (deferred to an appendix) - [Blog post](https://www.anthropic.com/news/contextual-retrieval)

What We Learned from a Year of Building with LLMs
- Organised into Tactical (~50%), Operational (~20%) and Strategic (~20%) parts, each split into many short subsections - [applied-llms.org](https://applied-llms.org/)
- Subsection headings are complete declarative sentences that state the lesson, so the table of contents alone reads as a summary - [applied-llms.org](https://applied-llms.org/)
- Evidence is mostly practitioner experience plus cited third-party numbers (for example judge agreement rising from 68% to 94%); few authors' own controlled measurements - [applied-llms.org](https://applied-llms.org/)
- About 5 images (chart, screenshot, workflow diagram, cost trend) and no tables - [applied-llms.org](https://applied-llms.org/)

Your AI Product Needs Evals
- Sections: motivation (~5%), iteration speed (~5%), a real-product case study (~10%), three levels of evaluation (~50%), reuse of eval infrastructure for fine-tuning and debugging (~12%), conclusion of bulleted takeaways (~8%) - [hamel.dev](https://hamel.dev/blog/posts/evals/)
- Shows full prompts for test generation and synthetic data, example assertion code, and screenshots of trace-viewing and labelling tools - [hamel.dev](https://hamel.dev/blog/posts/evals/)
- Evidence is a qualitative case study; the only before/after artefact is a dashboard screenshot with no numbers stated in the text - [hamel.dev](https://hamel.dev/blog/posts/evals/)

Musings on building a Generative AI product
- Sections: intro (~5%), overview walking one user scenario through a three-step pipeline (~15%), "What came easy" (~20%), "Where we struggled" (~50%, covering evaluation, internal API calls, consistent quality, capacity and latency), takeaways (~5%) - [Engineering blog post](https://www.linkedin.com/blog/engineering/generative-ai/musings-on-building-a-generative-ai-product)
- 3 figures: a pipeline diagram (routing, retrieval, generation), an evaluation-process diagram, and a diagram of wrapping internal APIs as skills; no tables - [Engineering blog post](https://www.linkedin.com/blog/engineering/generative-ai/musings-on-building-a-generative-ai-product)
- Numbers: about six months to build, months spent pushing quality the last stretch, parser error rate cut from about 10% to about 0.01%, up to 500 conversations evaluated daily, a worked latency arithmetic example - [Engineering blog post](https://www.linkedin.com/blog/engineering/generative-ai/musings-on-building-a-generative-ai-product)
- Each subsection ends with a "what worked for us" or "what we are working on" bullet list - [Engineering blog post](https://www.linkedin.com/blog/engineering/generative-ai/musings-on-building-a-generative-ai-product)

### Inferences
- Applied write-ups lead with the problem and the system, and only Contextual Retrieval surfaces its headline number within the first few paragraphs; the others bury it or have none. For busy readers this is the main weakness to correct in the template.
- Every Kind B piece has at least one pipeline or architecture diagram, usually as the second or third visual element (6 of 6 have a diagram of a pipeline or process).
- The most reusable structural device is the paired "what worked / what was hard" (LinkedIn) or "failure modes / limitations" (multi-agent) section, which is where the practical value for other teams sits.
- Sentence headlines (applied-llms) and bold lead-in sentences (multi-agent) let a skimmer get the argument from headings alone.

### Gaps
- No Kind B source reported confidence intervals, run-to-run variance or number of repeated runs.
- OpenAI or Google applied engineering reports were not analysed; the Kind B set leans on one lab's engineering blog (3 of 6).

## Q3. The common skeleton for an applied technical report

### Takeaway
Across both kinds the shared skeleton is: headline summary with the key number; problem and context; system overview with one diagram; component and configuration details; evaluation setup; results against a baseline; cost/latency; failure cases and limitations; lessons and recommendations; reproducibility appendix.

### Cited Findings
- Headline quantitative result in abstract or first screen: GPT-4, Llama 3, DeepSeek-V3, Mistral 7B, Contextual Retrieval (5 of 10) - [GPT-4](https://arxiv.org/pdf/2303.08774); [Llama 3](https://arxiv.org/html/2407.21783); [DeepSeek-V3](https://arxiv.org/html/2412.19437); [Mistral 7B](https://arxiv.org/html/2310.06825); [Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval)
- Architecture, pipeline or process diagram: all except GPT-4, which withholds architecture (9 of 10) - [GPT-4 Section 2](https://arxiv.org/pdf/2303.08774); [Multi-agent](https://www.anthropic.com/engineering/multi-agent-research-system); [LinkedIn](https://www.linkedin.com/blog/engineering/generative-ai/musings-on-building-a-generative-ai-product)
- Own measured comparison against a named baseline: GPT-4, Llama 3, DeepSeek-V3, Mistral 7B, multi-agent, Contextual Retrieval clearly; LinkedIn partially (one before/after error rate) (6 of 10, plus 1 partial) - sources as above
- Cost, compute or latency disclosure in numbers: Llama 3, DeepSeek-V3, multi-agent, Contextual Retrieval, LinkedIn (5 of 10) - [DeepSeek-V3](https://arxiv.org/html/2412.19437); [Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval)
- Dedicated limitations, failure or struggles section or subsection: GPT-4, Llama 3 (subsection), DeepSeek-V3, multi-agent, Contextual Retrieval (considerations), LinkedIn (6 of 10) - sources as above
- Prompts or code shown or linked: Contextual Retrieval, Hamel, multi-agent (linked), applied-llms (one block), Mistral (code link) (5 of 10) - sources as above

### Inferences
Common skeleton (optional sections marked):
1. Summary box: problem, what was built, headline result with baseline, cost (OBSERVED in 5 of 10 as abstract/first-screen headline; PRESCRIBED as a structured box).
2. Problem and prior workflow (OBSERVED in all Kind B).
3. System overview with one diagram (OBSERVED 9 of 10).
4. Components and configuration (OBSERVED in Kind A and Contextual Retrieval).
5. Evaluation setup (OBSERVED partially; full disclosure PRESCRIBED).
6. Results vs baseline (OBSERVED 6 of 10).
7. Cost and latency (OBSERVED 5 of 10).
8. Failure cases and limitations (OBSERVED 6 of 10).
9. Lessons and recommendations (OBSERVED in all 6 Kind B, and DeepSeek hardware suggestions).
10. Optional: ablations or "what we tried that did not work" (DeepSeek discussion subsections, multi-agent prompt iterations); scope and what is withheld (GPT-4); deployment/operations notes (Llama 3 reliability, multi-agent production section); appendix with prompts, configs, versions.

### Gaps
- None beyond those already listed.

## Q4. Concrete "Technical report" template

### Takeaway
A target length of about 2,500-5,000 words plus appendix, matching the Kind B exemplars, with Kind A's evidence discipline (same-harness baselines, protocol disclosure, cost tables) imported.

### Cited Findings
- Kind B exemplars run roughly 4,000 words (multi-agent body estimated at ~4,000) - [Multi-agent](https://www.anthropic.com/engineering/multi-agent-research-system)
- Kind A main bodies can be short even when the document is long (GPT-4: 14-page body, appendices and system card after) - [GPT-4](https://arxiv.org/pdf/2303.08774)

### Inferences
Template (share of main body; required visual in brackets):
1. TL;DR box (~5%, 100-150 words) - one sentence each: problem, what was built from which tools, headline result vs prior workflow with the number, cost/latency, main caveat. [none; numbers inline]. Motivated by GPT-4, DeepSeek, Mistral abstracts; PRESCRIBED as a fixed box.
2. Problem and prior workflow (~10%) - who has the problem, what the old workflow was, why it was insufficient, success criteria defined up front. [optional: before-state diagram]. OBSERVED in Kind B intros; success criteria PRESCRIBED.
3. System overview (~10-15%) - the workflow end to end, one paragraph per stage. [REQUIRED: system/pipeline diagram showing every component, data flow, models/tools named]. OBSERVED 9 of 10.
4. Components and configuration (~15%) - each tool and model with version, key parameters, prompts summarised (full in appendix), why chosen over alternatives. [REQUIRED: configuration table: component, tool/model, version, key settings]. Motivated by Mistral Table 1, Llama 3 hyperparameter table, Contextual Retrieval configs.
5. Evaluation setup (~10%) - data (source, size, how sampled, held-out from tuning), metrics with definitions, baseline(s) run on the same data and harness, judge model and its agreement with humans if an LLM judge is used, number of runs. [REQUIRED: eval setup table]. Same-harness baselines OBSERVED (Mistral, GPT-4 protocol per row); eval size, judge model, run counts PRESCRIBED because most exemplars omit them.
6. Results (~15-20%) - headline comparison first, then breakdowns. [REQUIRED: results table vs baseline with variance or n; recommended: before/after chart]. OBSERVED 6 of 10.
7. Cost, latency and operations (~5-10%) - per-unit cost, total cost, latency (p50/p95), human time saved or spent. [REQUIRED: cost/latency table]. OBSERVED 5 of 10 (DeepSeek cost table is the model).
8. Failure cases and limitations (~10%) - concrete failure examples, where the workflow should not be used, threats to validity. [REQUIRED: failure examples table or annotated examples]. OBSERVED 6 of 10 (GPT-4 side-by-side examples, Llama 3 root-cause table, multi-agent failure list).
9. Lessons and recommendations (~10%) - sentence-headline lessons, what to do differently, what did not work. [none]. OBSERVED in all Kind B.
10. Reproducibility appendix (outside length budget) - full prompts, configs, versions, code/repo link, data access, date of runs. OBSERVED partially (Contextual Retrieval prompt, Hamel prompts, Mistral code link).

Style rules: sentence headlines or bold lead-in sentences (applied-llms, multi-agent); short paragraphs; bullets for lists of lessons and failure modes; first-person plural; no hype adjectives; numbers with units and baselines.

### Gaps
- Target word counts are derived from a small sample and are a judgement, not an empirical norm.

## Q5. Reviewer checklist (binary checks)

### Takeaway
Fourteen yes/no checks, about half reflecting habits the exemplars already show and half filling gaps the exemplars leave open (variance, eval size, judge disclosure, same-data baselines).

### Cited Findings
- Same-harness baseline re-runs with protocol differences stated - [Mistral 7B](https://arxiv.org/html/2310.06825)
- Contamination / held-out checks stated - [GPT-4](https://arxiv.org/pdf/2303.08774)
- Explicit scope of what is withheld - [GPT-4](https://arxiv.org/pdf/2303.08774)
- Cost by stage with assumptions and exclusions stated - [DeepSeek-V3](https://arxiv.org/html/2412.19437)
- Failure modes enumerated - [Multi-agent](https://www.anthropic.com/engineering/multi-agent-research-system)
- Full prompt shown - [Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval)

### Inferences
1. The summary states the headline result as a number next to the prior-workflow baseline within the first 150 words. (OBSERVED 5 of 10)
2. A system diagram shows every component, the data flow between them, and names each tool or model. (OBSERVED 9 of 10)
3. Every tool and model is listed with a version or date and its key settings. (OBSERVED partially: Kind A tables, Contextual Retrieval)
4. Results compare against the prior workflow or a simple baseline on the same data with the same harness. (OBSERVED 6 of 10; same-harness explicit only in Mistral)
5. Eval data source, size, sampling method, and separation from data used to tune prompts are stated. (PRESCRIBED; mostly absent)
6. Each metric is defined, and it maps to a success criterion stated before results. (OBSERVED in Contextual Retrieval; criterion PRESCRIBED)
7. If an LLM judge is used, the judge model is named and its agreement with human labels is reported. (PRESCRIBED; multi-agent names rubric but not judge)
8. Results report variance, number of runs, or sample size alongside point estimates. (PRESCRIBED; only GPT-4 error bars observed)
9. Cost and latency are reported per unit with the assumptions behind them. (OBSERVED 5 of 10)
10. At least three concrete failure cases are shown with an explanation of cause. (OBSERVED in GPT-4, Llama 3, multi-agent, LinkedIn)
11. A limitations section says where the workflow should not be used and what was not tested. (OBSERVED 6 of 10)
12. Lessons are written as actionable sentences a reader could apply. (OBSERVED in all Kind B)
13. Full prompts, configs and a code or data pointer are in an appendix, or the report says what is withheld and why. (OBSERVED partially; withholding statement from GPT-4)
14. No claim of a new method is made; any novelty is limited to the combination and its measured effect. (PRESCRIBED, boundary check)

### Gaps
- No exemplar was itself assessed against a formal checklist, so the checklist is untested against inter-reviewer agreement.

## Q6. How a technical report differs from a research paper

### Takeaway
A technical report documents what was built and how well it works, for people who may adopt or operate it; a research paper argues that a new idea is true or better, for people who extend knowledge. The boundary test is whether the contribution's claim is "this new method causes X" (paper) or "this assembled system achieves X at cost Y in setting Z" (report).

### Cited Findings
- GPT-4 frames its document as a report on capabilities, limitations and safety properties, not on a new method, and withholds method details - [GPT-4](https://arxiv.org/pdf/2303.08774)
- Model reports organise by build pipeline and include infrastructure, failures and cost, which papers usually omit (Llama 3 interruption table, DeepSeek cost table and hardware suggestions) - [Llama 3](https://arxiv.org/html/2407.21783); [DeepSeek-V3](https://arxiv.org/html/2412.19437)
- Applied write-ups devote large shares to struggles, lessons and recommendations (LinkedIn ~50% on struggles) - [LinkedIn](https://www.linkedin.com/blog/engineering/generative-ai/musings-on-building-a-generative-ai-product)
- Mistral 7B's related-work coverage is thin (no dedicated section; 29 references) compared with a typical paper - [Mistral 7B](https://arxiv.org/html/2310.06825)

### Inferences
| Dimension | Technical report | Research paper |
|---|---|---|
| Core claim | Assembled system works this well, at this cost, here | New method or finding, generalisable |
| Novelty | Combination and engineering; no new method | Required |
| Related work | Brief: alternatives considered and why rejected | Full literature positioning |
| Evidence | Before/after vs prior workflow on real task data; cost, latency | Controlled experiments, ablations, significance, standard benchmarks |
| Ablations | Optional ("what we tried") | Expected |
| Operational content | Required: cost, latency, failures, deployment | Usually absent |
| Lessons/recommendations | Required | Optional (future work) |
| Reader | Adopter or operator; senior reviewer checking validity | Researchers extending the idea |
| Length | 2,500-5,000 words plus appendix | Venue-bound |

Escalation rule for the platform: if the author claims a new technique that causes the gain, or runs ablations to isolate a mechanism as the main contribution, route to the research-paper type instead.

### Gaps
- No source states this boundary explicitly; it is inferred from structural contrast.
