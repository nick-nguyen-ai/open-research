# How landmark AI research papers are structured - template and checklist for the "Paper" contribution type

Retrieved 2026-12-02. Ten papers analysed from their arXiv abstract pages and full text (arXiv HTML or ar5iv). Writing guides: Simon Peyton Jones slides; Lipton and Steinhardt.

Method notes (apply to every number below):
- Section shares are estimates: prose-word counts per section of the main body (abstract to references, appendices and acknowledgements excluded), produced by three parallel readers with slightly different counting scripts. Treat them as +/- 3 percentage points.
- Abstract word counts are exact counts of the arXiv abstract text (RAG, LoRA and DPO recounted by script from the abstract pages; the others counted by script during reading).
- Sentence lengths come from naive splitters and are approximate (+/- 15%).
- "Not found" means not found in the text read, not proof of absence.

## Q1. Which papers, and why

### Takeaway
Ten papers chosen by citation count and lasting influence, spanning eight contribution kinds: vision architecture, sequence architecture, pretraining recipe, retrieval-augmented system, efficient adaptation method, prompting technique, alignment training recipe, theory-led training objective, empirical law, and agent paradigm.

### Cited Findings
| Paper (arXiv id) | Year | Contribution kind | Citations (Semantic Scholar) | Why chosen |
|---|---|---|---|---|
| Deep Residual Learning for Image Recognition (1512.03385) | 2015 | Architecture (vision) | ~250,000 | Most-cited paper in the set; residual connections are in nearly every modern deep network |
| Attention Is All You Need (1706.03762) | 2017 | Architecture (sequence) | ~206,000 | Introduced the Transformer, basis of current LLMs |
| BERT (1810.04805) | 2018 | Pretraining recipe + fine-tuning paradigm | ~127,000 | Made pretrain-then-fine-tune the NLP default |
| LoRA (2106.09685) | 2021 | Efficient adaptation method | ~26,800 | De facto standard for parameter-efficient fine-tuning |
| InstructGPT (2203.02155) | 2022 | Alignment recipe (RLHF) + human evaluation | ~26,400 | Template for instruction tuning and RLHF in deployed assistants |
| Chain-of-Thought Prompting (2201.11903) | 2022 | Prompting technique (no training) | ~24,600 | Founded reasoning-via-prompting |
| Retrieval-Augmented Generation (2005.11401) | 2020 | System design (retrieval + generation) | ~22,100 | Named and defined RAG |
| ReAct (2210.03629) | 2022 | Agent paradigm (reasoning + tool use) | ~14,700 | Basis for most LLM agent frameworks |
| DPO (2305.18290) | 2023 | Training objective (theory-led) | ~11,900 | Replaced RL-based preference tuning in much open work |
| Scaling Laws for Neural Language Models (2001.08361) | 2020 | Empirical law / measurement study | ~9,800 | Shaped compute allocation for the LLM era |

- Counts from the Semantic Scholar Graph API, e.g. [Transformer](https://api.semanticscholar.org/graph/v1/paper/arXiv:1706.03762?fields=citationCount), [RAG](https://api.semanticscholar.org/graph/v1/paper/arXiv:2005.11401?fields=citationCount), [InstructGPT](https://api.semanticscholar.org/graph/v1/paper/arXiv:2203.02155?fields=citationCount), [DPO](https://api.semanticscholar.org/graph/v1/paper/arXiv:2305.18290?fields=citationCount); the rest via the batch endpoint `https://api.semanticscholar.org/graph/v1/paper/batch` with the arXiv ids above.

### Inferences
- Google Scholar counts are typically higher; Semantic Scholar was used for one consistent source. Scaling Laws is lowest by count but included for its contribution kind (measurement study), which the platform will also receive.

### Gaps
- No Google Scholar cross-check (it blocks automated queries).

## Q2. Per-paper analysis

### Takeaway
All ten put the core idea and headline result on the first page (abstract plus Figure 1), state the contribution at the end of the introduction, compare against named baselines, and include some ablation. They differ widely on contribution format, variance reporting, compute disclosure, code release and limitations, and the older papers are weakest on the last three.

### Cited Findings

#### P1. Attention Is All You Need - sources: [abs](https://arxiv.org/abs/1706.03762), [ar5iv](https://ar5iv.labs.arxiv.org/html/1706.03762)
- Sections (share of ~3,750 prose words): 1 Introduction 8%; 2 Background (related work) 8%; 3 Model Architecture 38%; 4 Why Self-Attention 13% (an argument section comparing layer types on complexity, parallelism, path length); 5 Training 9% (data, hardware and schedule, optimizer, regularisation); 6 Results 20% (translation, model variations, parsing); 7 Conclusion 4%. Appendix: attention visualisations only (~210 words). Author-contribution footnote.
- Contribution: prose only, 2 sentences in the last intro paragraph (what the model is, then a quantified training-cost claim); repeated in a 4-paragraph conclusion with the code link. Quantified as absolute BLEU plus margin over prior best, and training cost in wall-clock hours and FLOPs.
- Abstract: 166 words, 7 sentences: context/problem (2), method (1), summary benefit (1), two numeric results (2), generalisation implication (1). The gap is implied, not stated.
- Figures/tables: 5 figures, 4 tables. Fig 1 architecture diagram (the story figure); Fig 2 attention components; Table 1 analytic layer comparison; Table 2 main results with training cost; Table 3 one-factor-at-a-time ablation grid (rows A-E); Table 4 parsing; Figs 3-5 appendix qualitative attention maps.
- Evidence: 5+ named baselines incl. ensembles; one ablation table on a dev set; no error bars or seeds; WMT14 En-De, En-Fr, WSJ; full compute disclosure in its own subsection (8 P100 GPUs, 12 hours base, 3.5 days big; FLOPs footnote); code link (tensor2tensor).
- Limitations / impact: none as a section; one future-work paragraph.
- Style: median sentence ~20 words; plain declarative; ~12 display equations confined to the method; very compact.

#### P2. BERT - sources: [abs](https://arxiv.org/abs/1810.04805), [ar5iv](https://ar5iv.labs.arxiv.org/html/1810.04805)
- Sections (~5,000 words): 1 Introduction 12%; 2 Related Work 12%; 3 BERT (pretraining, fine-tuning) 31%; 4 Experiments 22% (GLUE, SQuAD 1.1/2.0, SWAG); 5 Ablation Studies 21%; 6 Conclusion 1% (3 sentences). Appendices A-C ~2,200 words (~44% of body): procedures, task descriptions, further ablations.
- Contribution: the only true bulleted contribution list in the set: 3 bullets at the end of the intro (why bidirectionality matters; less task-specific architecture; state of the art on 11 tasks plus code link). Gap stated sharply in the intro. Quantified as absolute score plus absolute improvement (e.g. GLUE +7.7 points).
- Abstract: 142 words, 5 sentences: method, gap-contrast, consequence, a 7-word claim sentence, then one 52-word sentence listing 4 metrics with improvements. No implication sentence.
- Figures/tables: 5 figures, 8 tables. Fig 1 pretrain-then-fine-tune overview (story figure); Fig 2 input embeddings; Tables 1-4 main results per benchmark; Tables 5-6 ablations (objectives, model size); Table 7 feature-based vs fine-tuning; appendix figures for architecture comparison and training-steps curve.
- Evidence: GPT and ELMo-based baselines plus leaderboards; a full ablation section; partial variance (multiple restarts on small GLUE sets, NER averaged over 5 restarts; no error bars in main tables); compute in Appendix A (TPU counts, 4 days); code and models linked inside a contribution bullet.
- Limitations: no section; caveats inline (pretrain/fine-tune mismatch from masking, fine-tuning instability on small sets).
- Style: longest sentences of the early papers (median ~23); argumentative contrast with named prior work; light notation (~7 equations); acronym-heavy.
- Quote: "conceptually simple and empirically powerful" ([abstract](https://arxiv.org/abs/1810.04805)).

#### P3. Deep Residual Learning (ResNet) - sources: [abs](https://arxiv.org/abs/1512.03385), [ar5iv](https://ar5iv.labs.arxiv.org/html/1512.03385)
- Sections (~4,770 words): 1 Introduction 18% (argued step by step); 2 Related Work 9%; 3 Deep Residual Learning 25%; 4 Experiments 48% (ImageNet 25%, CIFAR-10 and analysis 19%, detection 3%). No Conclusion. Appendices ~2,360 words (detection, localisation, competition details).
- Contribution: prose; the intro builds the problem over 4 paragraphs (depth matters; gradients solved; yet a "degradation" problem appears; a constructed argument shows it is an optimisation issue), then method and hypothesis, then an inline numbered "we show that 1) 2)" list. Quantified with error rates, relative gains (28% on COCO) and competition placings.
- Abstract: 198 words, 11 sentences; opens with an 8-word problem sentence; method (2), evidence claim, ImageNet results (3), CIFAR, second claim plus result, impact.
- Figures/tables: 7 figures, 14 tables (8 in body). Fig 1 is a motivating problem plot (training error of a deeper plain net is higher), not an overview; Fig 2 the residual block (the conceptual story figure); Table 2 the core controlled plain-vs-residual comparison; depth sweeps; analysis plot of layer responses.
- Evidence: VGG, GoogLeNet, PReLU-net, BN-Inception, Highway baselines; controlled ablations (equal depth and parameters, three shortcut options, depth sweeps to 1202 layers); variance only for one CIFAR model (5 runs, best and mean +/- std); ImageNet hardware/time not found; no code link found.
- Limitations: one paragraph admitting the 1202-layer net tests worse than 110 layers (attributed to overfitting).
- Style: shortest sentences (median ~17); rhetorical-question framing; ~4 equations; evidence-heavy.
- Quote: "Deeper neural networks are more difficult to train." ([abstract](https://arxiv.org/abs/1512.03385)).

#### P4. RAG - sources: [abs](https://arxiv.org/abs/2005.11401), [html](https://arxiv.org/html/2005.11401)
- Sections (~4,200 words): 1 Introduction 13%; 2 Methods 19% (two model variants, retriever, generator, training, decoding); 3 Experiments 23% (setup per task); 4 Results 29% (per task, plus "Additional Results": diversity, retrieval ablations, index hot-swapping, number of documents); 5 Related Work 11%; 6 Discussion 4%; Broader Impact; Appendices A-I.
- Contribution: prose only; intro paragraph 2 presents the method, paragraph 4 summarises results; intro claims mostly qualitative.
- Abstract: 220 words, 9 sentences: background, problem (2), gap, method (3), results (2). No numbers, no implication sentence.
- Figures/tables: 4 figures, 7 tables. Fig 1 method pipeline (mechanism, not results); Fig 2 qualitative document-posterior heatmap; Fig 3 performance vs number of retrieved documents; Tables 1-2 main results; Table 3 qualitative generations; Table 4 human assessment; Table 5 diversity; Table 6 retriever ablation.
- Evidence: 7 datasets; baselines BART, T5, REALM, DPR, task state of the art; ablations of retriever type, frozen retriever, document count; no error bars or seeds found; human evaluation of 452 pairs; hardware partly disclosed (8 x 32GB V100; index memory), training time not found; code released in a public library.
- Limitations / impact: Broader Impact section (~7 sentences: benefits and misuse risks, required by the venue); limitations scattered in appendices (retrieval collapse, null documents).
- Style: intro sentences ~24 words; acronyms used with little explanation; 3-5 displayed equations in the method only.

#### P5. LoRA - sources: [abs](https://arxiv.org/abs/2106.09685), [html](https://arxiv.org/html/2106.09685)
- Sections (~5,400 words): 1 Introduction 12% (with a terminology/conventions paragraph); 2 Problem Statement 6%; 3 a question-style gap section asking whether existing solutions suffice 10%; 4 Our Method 17% (incl. a "Practical Benefits and Limitations" paragraph); 5 Empirical Experiments 23%; 6 Related Works 10%; 7 Understanding the Low-Rank Updates 17% (why it works); 8 Conclusion and Future Work 4%; Appendices A-H.
- Contribution: hypothesis plus method in intro paragraph 3 with a worked dimensional example, then 4 bullets of "key advantages" (only one quantified). Headline numbers in the abstract: 10,000x fewer trainable parameters, 3x less GPU memory.
- Abstract: 200 words, 8 sentences: background, problem (2), method, two results, analysis implication, release (code link). The most numeric abstract.
- Figures/tables: 8 figures, 18 tables. Fig 1 reparameterisation diagram (mechanism); Table 1 adapter latency with std; Tables 2-4 main results per model family; Fig 2 accuracy vs trainable parameters; Sec 7 tables/figures for analysis and ablation (which weights, which rank, subspace similarity).
- Evidence: 10+ baselines; GLUE, WikiSQL, SAMSum, E2E, WebNLG, DART; the most systematic variance among method papers (median of 5 seeds, mean of 3 seeds with +/-); hardware and memory/throughput disclosed, total training time not; code link in the abstract.
- Limitations: no section; a short paragraph in Sec 4.2, a footnote, appendix low-data caveat, 4 future directions.
- Style: intro sentences ~21 words; engineering-plain; 4 numbered equations placed where needed; defined conventions.
- Quote: "greatly reducing the number of trainable parameters" ([abstract](https://arxiv.org/abs/2106.09685)).

#### P6. DPO - sources: [abs](https://arxiv.org/abs/2305.18290), [html](https://arxiv.org/html/2305.18290)
- Sections (~4,500 words, equations excluded): 1 Introduction 11%; 2 Related Work 9%; 3 Preliminaries 10%; 4 Direct Preference Optimization 15%; 5 Theoretical Analysis 20%; 6 Experiments 29%, framed as four explicit questions; 7 Discussion 5% (with a "Limitations & Future Work" paragraph); Author Contributions; Appendices A (proofs), B (implementation incl. the loss in a few lines of code), C (setup, evaluator prompts), D (extra results, samples, human study).
- Contribution: prose, 2 sentences at the end of the intro (an RL-free algorithm; matches or beats the RL-based method on three tasks up to 6B parameters). Numbers appear only in Sec 6 (win rates).
- Abstract: 231 words, 7 sentences: problem, standard approach, gap, method (2), results (2). No numbers.
- Figures/tables: 5 figures, 10 tables. Fig 1 side-by-side old pipeline vs new pipeline (story of the method, no results); Fig 2 reward-vs-KL frontier and win rates; Fig 3 dialogue win rates over training; Table 1 out-of-distribution results; Table 2 model-judge vs human agreement; appendix qualitative samples, including cases where the automatic judge is wrong.
- Evidence: 7 baseline types; IMDb, TL;DR, HH, CNN/DM (OOD); sweeps and a naive-variant ablation; no error bars found; human study with respondent counts; compute/hardware not found; official code link not found in the text read.
- Limitations: ~200-word paragraph (generalisation, over-optimisation, scale, judge-prompt sensitivity).
- Style: longest intro sentences (~32 words); heaviest notation (~22 numbered equations, theorem/lemma structure, proofs in the appendix).
- Quote: the subtitle "Your Language Model is Secretly a Reward Model" ([abs](https://arxiv.org/abs/2305.18290)).

#### P7. Scaling Laws - sources: [abs](https://arxiv.org/abs/2001.08361), [html](https://arxiv.org/html/2001.08361)
- Sections (~7,000 words): 1 Introduction 24% (1.1 Summary of 8 bolded findings; 1.2 Summary of Scaling Laws as equations with fitted exponents; 1.3 Notation list); 2 Background and Methods 9%; 3-6 results sections 53% (basic power laws; overfitting; size and training time; compute allocation incl. a "Contradictions and a Conjecture" subsection); 7 Related Work 7%; 8 Discussion 6%; Appendices A (summary tables), B, C Caveats (bulleted), D supplemental figures.
- Contribution: the most front-loaded: 8 bolded headline findings (1-3 sentences each) then the quantified equations; a reader can stop after Section 1.
- Abstract: 119 words, 6 sentences, almost all results, ending with a practical implication; no gap sentence.
- Figures/tables: 24 figures (15 in body), 6 tables. Fig 1 is three log-log panels showing loss falling smoothly with compute, data and parameters: the whole result in one figure. Nearly every figure is a scaling or fit plot; no qualitative examples; no conventional results table.
- Evidence: comparisons with LSTMs and Universal Transformers; sweeps instead of ablations; seed variation mentioned only in passing; compute in FLOPs/PF-days but no hardware or wall-clock; no code.
- Limitations: Appendix C bulleted caveats (no theory, extrapolation uncertainty, compute-estimate simplifications).
- Style: plain declarative prose but dense notation (~49 numbered equations plus a notation subsection); bold-led findings as skim aids.
- Quote: "Big models may be more important than big data" (Sec 8, [html](https://arxiv.org/html/2001.08361)).

#### P8. Chain-of-Thought Prompting - sources: [abs](https://arxiv.org/abs/2201.11903), [html v6](https://arxiv.org/html/2201.11903)
- Sections (~4,550 words): 1 Introduction 12%; 2 the method 9%; 3 Arithmetic Reasoning 41% (setup, results, ablation, robustness); 4 Commonsense 9%; 5 Symbolic 12%; 6 Discussion 9% (holds limitations); 7 Related Work 6%; 8 Conclusions 2%; venue checklist; Appendix A is an FAQ (~1,860 words), then full results, extended related work, analysis, reproducibility/compute, examples, full prompts, alternate annotators.
- Contribution: prose in intro paragraphs 4-5 (~5 sentences) pointing at Fig 1 (method) and Fig 2 (headline result); Sec 2 lists 4 numbered properties of the method. Intro claims mostly qualitative; numbers live in figures.
- Abstract: 118 words, 5 sentences: method-and-claim, mechanism plus scale claim, scope, a 6-word hook, quantified headline. In v6 the abstract mentions three models while Sec 3.1 evaluates five, an abstract/body drift across versions.
- Figures/tables: 11 figures, 30 tables; the main body has 8 figures and 0 tables (all tables in the appendix). Fig 1 side-by-side standard vs new prompt (method story); Fig 2 headline bar chart; Fig 4 main results as scaling curves; Fig 5 ablation of three alternative explanations; Fig 6 robustness across annotators and exemplar sets.
- Evidence: standard-prompting baseline plus prior finetuned best; three controlled ablations each isolating one hypothesis; robustness across 3 annotators and 3 exemplar sets; std over seeds only in appendix tables; 12 datasets; inference compute described but not totalled; all prompts released, new synthetic datasets released, models proprietary.
- Limitations: ~150-word paragraph with 4 enumerated caveats (incl. whether this is "really" reasoning); venue checklist on impact.
- Style: plain and confident (~25-30 words per sentence); very low jargon; zero display equations; everyday worked examples; hypothesis-then-ablation rhythm.
- Quote: standard prompting gives "only ... a lower bound" on capability (Discussion, [html](https://arxiv.org/html/2201.11903)).

#### P9. InstructGPT - sources: [abs](https://arxiv.org/abs/2203.02155), [html](https://arxiv.org/html/2203.02155)
- Sections (~10,970 words, ~2.4x CoT): 1 Introduction 14%; 2 Related work 10%; 3 Methods and experimental details 28% (high-level method, dataset, tasks, human data collection, models, evaluation); 4 Results 19% (main distribution, public NLP datasets, qualitative); 5 Discussion 30% (implications; "who are we aligning to?"; Limitations; Open questions; Broader impacts). No Conclusion. Appendices A-F (prompt data, labeler protocol incl. demographics and interface, model details, eval formats, extra results, samples labelled cherry-picked vs random).
- Contribution: "main findings" in the intro: 8 paragraphs each led by a one-sentence bold claim, quantified with uncertainty (preference rates with +/- intervals, hallucination 21% vs 41%), and including negative findings (no bias improvement; still makes simple mistakes). Intro ends with a roadmap paragraph.
- Abstract: 212 words, 10 sentences; the only abstract with the full arc: problem and gap (3), approach, method (2), naming, headline (1.3B preferred over 175B), secondary results, caveat plus implication.
- Figures/tables: 50 figures, 14 tables; main body 9 figures and 3 tables. Fig 1 (title page) headline win rate vs model size with 95% CIs (results story); Fig 2 three-step method diagram (method story); further result plots, qualitative success and failure examples.
- Evidence: GPT-3, prompted GPT-3, SFT, PPO, PPO-ptx, FLAN/T0-tuned baselines at 3 sizes; hyperparameter ablations in the appendix; 95% CIs throughout; inter-annotator agreement reported (~73% training labelers, ~77% held-out); compute in PF-days; no code/data release found.
- Limitations / impact: dedicated Limitations (~360 words, split methodology vs models), values section (~700), Broader impacts (~420): ~14% of the body.
- Style: plain, careful, hedged (~27 words per sentence); jargon defined at first use; 4 display equations, all in one subsection; transparent about who made decisions.
- Quote: "Our models are neither fully aligned nor fully safe" (Sec 5.3, [html](https://arxiv.org/html/2203.02155)).

#### P10. ReAct - sources: [abs](https://arxiv.org/abs/2210.03629), [html v3](https://arxiv.org/html/2210.03629)
- Sections (~5,170 words): 1 Introduction 18%; 2 the method 13%; 3 Knowledge-Intensive Reasoning 30%; 4 Decision Making 22%; 5 Related Work 14%; 6 Conclusion 3%; Reproducibility Statement (60 words); Ethics Statement (119 words); Appendices A-E (extra results, details, full prompts, trajectories, failure analysis).
- Contribution: "key contributions" sentence followed by 4 inline-numbered items in prose (paradigm; experiments; ablations and analysis; limitations analysis), with quantified gains (+34% and +10% absolute success) in the preceding paragraph. Listing a limitations analysis as a contribution is notable.
- Abstract: 213 words, 5 long sentences (~43 words each): context-gap, method-rationale, claim, two results (one numeric). No implication sentence.
- Figures/tables: 5 figures, 10 tables; main body 3 figures, 4 tables. Fig 1 side-by-side trajectories of four methods on one example: method, baseline contrast and qualitative outcome in one figure. Table 1 main results; Table 2 human-labelled failure-mode breakdown; Fig 3 prompting vs finetuning across scale.
- Evidence: baselines constructed by deleting parts of the method (clean ablation-as-baseline design) plus published results; best/worst over 6 prompt permutations on one benchmark, no error bars elsewhere; manual labelling of 200 trajectories (no agreement reported); compute not found; project page with code and all prompts released.
- Limitations: no section; contribution item, 2 conclusion sentences, failure-mode analysis; short ethics statement on agents acting in real environments.
- Style: longest sentences (~30-37 in body); moderate jargon; light inline notation, no numbered equations; heavy use of illustrative snippets.

### Inferences
Feature tally across the 10 papers (descriptive, from the findings above):

| Feature | Count | Papers |
|---|---|---|
| Contribution at end of intro | 10/10 | all |
| Contribution as an explicit enumerated list (any form) | 6/10 | BERT (bullets), ReAct (inline numbered), ResNet (inline numbered), LoRA (advantage bullets), InstructGPT and Scaling Laws (bold-led findings) |
| Formal bulleted "contributions" list | 1/10 | BERT |
| Numbers in the abstract | 8/10 | all except RAG, DPO |
| Abstract length 118-231 words (median ~199) | 10/10 | |
| Figure 1 on or near page 1 shows method, result or problem | 10/10 | |
| One figure (or a first-page pair) tells method + result | 4/10 | ReAct, Scaling Laws (single); CoT, InstructGPT (pair) |
| Named baselines | 10/10 | |
| Some ablation or controlled sweep | 10/10 | |
| An analysis / "why it works" section or block | 8/10 | Transformer 4, ResNet 4.2, BERT 5, LoRA 7, DPO 5, RAG 4.5, CoT 3.3, ReAct failure modes |
| Systematic variance (seeds / CIs across main results) | 2/10 | LoRA, InstructGPT |
| Compute fully disclosed | 4/10 | Transformer, BERT, InstructGPT, Scaling Laws (FLOPs only) |
| Code link in paper | 5/10 | Transformer, BERT, RAG, LoRA, ReAct |
| Dedicated limitations section | 1/10 | InstructGPT (DPO, CoT have a paragraph; Scaling Laws an appendix list) |
| Any explicit limitations text | 8/10 | all except Transformer, BERT (inline caveats only) |
| Broader impact / ethics text | 4/10 | RAG, InstructGPT, ReAct, CoT (checklist) |
| Related work right after intro vs late | 5 early / 5 late | early: Transformer, BERT, ResNet, DPO, InstructGPT |
| Conclusion section | 8/10 | missing: ResNet, InstructGPT |
| Appendix holds reproducibility detail (prompts, hyperparameters, procedures) | 10/10 | |

- The newer papers (2021+) are clearly better at variance, release and limitations than the 2015-2018 ones; venue checklists (NeurIPS broader impact, ICLR reproducibility/ethics statements) drove much of this. The template should follow newer practice, not the average.
- Main body is short (3,700-7,000 prose words, except InstructGPT at ~11,000) and the appendix carries detail; an internal platform should keep this split.
- Experiments/results are the largest block (roughly 30-60% of the body); the method itself is typically 10-38%.

### Gaps
- Not verified: arxiv.org/html pages for the three oldest papers (ar5iv used instead); ResNet ImageNet compute and code link; DPO compute and official code link; InstructGPT Tables 4-5 (not rendered in the HTML) and any release link; RAG figure images (captions only); complete Scaling Laws caveats list (~5 seen).
- Page-level layout (exact page shares in the PDF) not measured; shares are word-based.

## Q3. Synthesis - common skeleton, template and reviewer checklist

### Takeaway
The common skeleton is Title, Abstract, Introduction (ending in contributions), Related Work, Method, Experiments/Results, Analysis/Ablation, Discussion/Limitations, Conclusion, Appendix; the template below keeps that order but makes mandatory the things landmark papers often skipped (variance, limitations, compute, artefacts), because internal senior readers will check them.

### Cited Findings
- Peyton Jones prescribes: abstract of about 4 sentences; a one-page intro that only describes the problem and states contributions; related work placed after the details, not before; conclusions about half a page - [SPJ slides](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/07/How-to-write-a-great-research-paper.pdf).
- He also says contributions should be an explicit bulleted list, written first, refutable (each claims something a reader could check and points to the section that substantiates it), and that intro claims should forward-reference their evidence instead of a "rest of this paper" roadmap - [SPJ slides](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/07/How-to-write-a-great-research-paper.pdf).
- Lipton and Steinhardt urge ablations, error analysis and robustness checks to identify the real source of gains, and clearly separating which problems are open from solved - [Troubling Trends](https://arxiv.org/html/1807.03341).
- Evidence from the papers: see the Q2 tally.

### Inferences

#### 1. Common skeleton (order as found in most papers)
Core (8+ of 10): Title -> Abstract (118-231 words) -> Introduction (8-24% of body; ends with contribution statement) -> Related Work / Background -> Method -> Experiments and Results (organised by task family or by research question) -> Analysis / Ablation -> Conclusion -> References -> Appendix.
Optional, appearing in some: Preliminaries/Problem statement (DPO, LoRA); a "why not existing solutions" section (LoRA, Transformer Sec 4); Theory (DPO); Discussion split into Limitations / Broader Impact / Open questions (InstructGPT); FAQ appendix (CoT); Reproducibility and Ethics statements (ReAct); Notation list (Scaling Laws, LoRA); Author contributions (Transformer, DPO).
Related Work placement is split 5/5; Peyton Jones recommends late placement. For senior internal readers who know the field, late placement keeps the path to the idea short.

#### 2. "Paper" template (target lengths for a main body of ~3,000-6,000 words)
| # | Section | Purpose | Target length | Required figure / table |
|---|---|---|---|---|
| 0 | Title | Name the idea or the finding, not the topic | <= 12 words | - |
| 1 | Abstract | Problem, gap, method, headline result with a number, implication or caveat; one sentence each, 5-8 sentences | 120-220 words | - |
| 2 | Introduction | Problem made concrete with an example; why existing approaches fall short; the key idea in one sentence; contributions list; each contribution forward-references its evidence | ~10-15% (about 1 page) | **Figure 1**: one image that shows the idea and, ideally, the payoff (side-by-side old vs new, or headline result plot) |
| 3 | Problem setup / Background (optional) | Definitions, notation, assumptions only as needed | 5-10% | Notation table if > ~5 symbols |
| 4 | Method | The idea in plain words first, then the precise version; worked example before generality | 15-25% | Method/architecture diagram if not already Fig 1 |
| 5 | Experimental setup | Datasets, baselines (and why chosen), metrics, compute budget, seeds | 5-10% | Setup table (datasets, sizes, metrics) can go to appendix |
| 6 | Results | One subsection per claim or research question; each answers a contribution | 20-30% | **Main results table** with baselines and uncertainty (std or CI over >= 3 seeds or a stated reason) |
| 7 | Analysis and ablation | Why it works: remove one component at a time; failure modes; scaling or sensitivity | 10-20% | **Ablation table**; optional scaling/sensitivity plot; qualitative success and failure examples (labelled random vs selected) |
| 8 | Related Work | Position against the 3-6 closest lines of work; say how this differs; be generous | 5-10% | - |
| 9 | Limitations and impact | What does not work, where results may not transfer, risks of use; open questions | 5-10% (at least one paragraph) | - |
| 10 | Conclusion | Restate the idea and the strongest result; next steps | <= 5% (about half a page) | - |
| A | Appendix | Hyperparameters, full prompts, extra results, proofs, compute detail, data cards, author contributions | unbounded | Full per-task tables |
| R | Artefacts | Code, data, checkpoints or prompts link, or the reason they cannot be released | 1-3 lines | - |

#### 3. Reviewer checklist (binary; tally in brackets shows how often the landmark papers already pass - normative items are marked)
1. The abstract states a problem, the method and at least one quantified result. [8/10 pass]
2. The abstract is 120-220 words and contains no claim absent from the body. [length 8/10; CoT v6 shows body-abstract drift]
3. The introduction ends with an explicit, enumerated list of 2-5 contributions. [6/10 enumerated; normative per Peyton Jones]
4. Every contribution is refutable and points to the section, table or figure that substantiates it. [normative, Peyton Jones; partially met by BERT, InstructGPT, Scaling Laws]
5. Figure 1 appears on the first page or two and conveys the core idea without reading the body. [10/10]
6. The main claim is backed by a table or plot that compares against at least one named, reasonable baseline under the same conditions. [10/10]
7. At least one ablation removes the proposed component(s) one at a time to show where the gain comes from. [10/10 some ablation; Lipton and Steinhardt]
8. Main results report variability (std, CI or multiple seeds) or explicitly justify its absence. [2/10; normative - newer practice]
9. Datasets, metrics and the evaluation protocol are named; human evaluation, if any, reports annotator count and agreement. [datasets 10/10; agreement only InstructGPT]
10. Compute used (hardware and time, or FLOPs/GPU-hours) is disclosed. [4/10 full; normative]
11. Code, prompts or data are linked, or the reason they are not is stated. [5/10 code; 7/10 incl. prompts; normative]
12. A limitations passage of at least one paragraph names concrete failure cases or conditions where results may not hold. [8/10 have some text; 1/10 a section]
13. Speculation is separated from evidence: claims about why something works are labelled as hypotheses unless an experiment tests them. [Lipton and Steinhardt; CoT and ReAct model this with hypothesis-then-ablation]
14. Related work names the closest prior approaches and states the specific difference. [10/10]
15. Notation is introduced only where it is used; the method is first explained in words or with an example. [CoT, ReAct, LoRA model this; DPO and Scaling Laws are notation-heavy but provide plain summaries]

## Q4. Plain-language writing rules evidenced by these papers and by writing guides

### Takeaway
The landmark papers read plainly because they lead with a concrete example or picture, put the number next to every claim, confine notation to the method, and say once and explicitly what the contribution is; the writing guides prescribe the same, plus active voice and separation of speculation from evidence.

### Cited Findings
- Peyton Jones: one clear, sharp idea per paper; state it explicitly; introduce the problem and idea with examples before the general case; explain as if at a whiteboard, intuition first; do not narrate your journey of discovery; use active voice; use simple direct words; give visual structure (sections, bullets, pictures); give credit generously and acknowledge weaknesses; get feedback from non-experts as well as experts - [SPJ slides](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/07/How-to-write-a-great-research-paper.pdf); talk page [Microsoft Research](https://www.microsoft.com/en-us/research/academic-program/write-great-research-paper/).
- Lipton and Steinhardt identify four failure patterns: blurring explanation with speculation; not identifying the source of empirical gains; "mathiness" that impresses rather than clarifies; misuse of language (suggestive anthropomorphic terms, overloaded technical terms) - [arXiv abs](https://arxiv.org/abs/1807.03341), [html](https://arxiv.org/html/1807.03341).
- Paper evidence: ResNet opens its abstract with an 8-word problem sentence and frames the intro around a question ([ar5iv](https://ar5iv.labs.arxiv.org/html/1512.03385)); CoT uses zero display equations and everyday worked examples ([html](https://arxiv.org/html/2201.11903)); Scaling Laws and InstructGPT lead each finding with a bold one-sentence claim ([Scaling](https://arxiv.org/html/2001.08361), [InstructGPT](https://arxiv.org/html/2203.02155)); InstructGPT defines each acronym at first use and states negative findings as findings; LoRA adds a conventions paragraph and confines maths to 4 equations ([html](https://arxiv.org/html/2106.09685)); Transformer, InstructGPT and RAG confine equations to the method section.

### Inferences
Writing rules for the platform (each traceable above):
1. One idea per paper, stated in a single sentence in both abstract and introduction.
2. Lead with a concrete example or Figure 1, then generalise.
3. Put a number beside every claim of improvement (absolute value plus margin over the baseline).
4. Lead each finding or paragraph with its claim sentence (bold-led findings for results-heavy papers).
5. Keep median sentence length around 20 words; the plainest papers (ResNet ~17, Transformer ~20) are also among the most cited, while the longest-sentence papers (DPO ~32, ReAct ~30-37) are harder to skim. Correlation only, not evidence of cause.
6. Use active voice and plain words ("we ran 3 seeds", not "3 seeds were run").
7. Define every acronym and symbol at first use; confine notation to the method; add a notation table when symbols exceed about five.
8. Label speculation as hypothesis and pair each "why" claim with an ablation or analysis.
9. Avoid suggestive or anthropomorphic terms unless defined operationally (a catchy name is fine if the claim it implies is tested).
10. State negative results and limitations plainly as findings, not hidden in an appendix.
11. Forward-reference evidence from claims instead of writing a "rest of the paper" roadmap.

### Gaps
- No direct evidence links writing style to citation impact; rule 5 is a correlation from 10 papers only.
- The Lipton and Steinhardt remedies are summarised from the HTML via a fetch tool, not a full manual read.
