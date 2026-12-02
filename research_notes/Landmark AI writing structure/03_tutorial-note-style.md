# Tutorial, Note and platform writing style

Scope: best practice for two short contribution types (Tutorial, Note) and a platform-wide writing style for an internal research platform whose readers are busy staff and senior scientists. Templates, checks and rules are derivations and sit under Inferences, each traced to the findings that support it. Thresholds marked "design choice" are not sourced.

## Part 1 - Tutorial: what does best practice say, and what template, artifacts and checks follow?

### Takeaway
The platform's Tutorial (use an existing tool on real internal work, reproducibly) is a hybrid of the Diataxis tutorial and how-to guide: it should keep the tutorial's single linear path, shown expected output and tested reliability, and the how-to's real task, up-front prerequisites and minimal teaching. Runnable code, text outputs and pinned versions come from contribution rubrics, not from the flagship exemplars, which often omit versions.

### Cited Findings

Diataxis - tutorial vs how-to
- Tutorials are learning-oriented (reader studying); how-to guides are task-oriented (reader working). The split is not basic vs advanced - [Diataxis: tutorials vs how-to](https://diataxis.fr/tutorials-how-to/)
- Tutorials use a managed environment, follow one linear path, and the author owns the learner's problems; how-to guides face real-world variability, may branch, and leave problem handling to the reader - [Diataxis: tutorials vs how-to](https://diataxis.fr/tutorials-how-to/)
- A tutorial must not offer choices or alternatives, rely on implicit knowledge, or leave real-world variability unmanaged - [Diataxis: tutorials vs how-to](https://diataxis.fr/tutorials-how-to/)
- Tutorial principles: say up front what the reader will build; deliver visible results early and often; describe what should happen and show sample output; point out what to notice; keep explanation minimal and link out; stay concrete; ignore options; aim for perfect reliability through extensive testing - [Diataxis: tutorials](https://diataxis.fr/tutorials/)

Google developer documentation style guide - procedures
- Write procedures as numbered lists, one action per step, each step opening with an imperative verb, in complete parallel sentences - [Google style: procedures](https://developers.google.com/style/procedures)
- Open a procedure with an introductory sentence that adds context beyond the heading, never a sentence fragment that the steps complete - [Google style: procedures](https://developers.google.com/style/procedures)
- Name where the action happens, and the goal, before the action itself - [Google style: procedures](https://developers.google.com/style/procedures)
- Label optional steps explicitly; limit each step to one reader decision; use as few steps as possible - [Google style: procedures](https://developers.google.com/style/procedures)
- Within a step, give the action first and its result second; for complex steps the order is action, command, placeholder explanations, command explanation, output, then result - [Google style: procedures](https://developers.google.com/style/procedures)
- Document only the best method; put genuinely different methods on separate pages or tabs; link to existing procedures rather than repeating them - [Google style: procedures](https://developers.google.com/style/procedures)
- List hardware, software and other prerequisites before the steps - [Google style: procedures](https://developers.google.com/style/procedures)
- Avoid directional words for locating content; describe what a command does rather than introducing it generically - [Google style: procedures](https://developers.google.com/style/procedures)
- Do not use images of text, code or terminal output - [Google style: accessibility](https://developers.google.com/style/accessibility)

Exemplary AI tutorials and contribution rubrics
- PyTorch Quickstart: series navigation; created, last-updated and "last verified" fields; buttons to run in a hosted notebook, download the notebook or view source; five sections, each a short paragraph, code, captured text output, and a link to a deeper page; ends with total running time and downloads (.ipynb, .py, zip); about 1,500-2,000 words. It states no prerequisites, time estimate or closing summary - [PyTorch Quickstart](https://docs.pytorch.org/tutorials/beginner/basics/quickstart_tutorial.html)
- Hugging Face LLM course 3.3: opens with the goal and a compute caveat (CPU is slow, with a link to free GPUs); a recap cell rebuilds state from the previous section; code blocks are followed by separate output blocks; notes that exact numbers vary with random initialisation; ends with a quiz and a key-takeaways box. No install cell and no version pins - [HF LLM course 3.3](https://huggingface.co/learn/llm-course/chapter3/3)
- A widely used AI cookbook scores contributions 1-4 on six areas (relevance, uniqueness, spelling and grammar, clarity, correctness meaning the code runs as described, completeness meaning context and citations) and requires at least 3 in every area - [OpenAI cookbook CONTRIBUTING](https://github.com/openai/openai-cookbook/blob/main/CONTRIBUTING.md)
- The same cookbook requires a virtual environment with listed dependencies, notebooks run top to bottom before commit, credentials read only from environment variables, external-service cost and credentials explained, service-dependent cells mocked or opt-in where practical, and large data kept out of the repo with instructions for getting it - [OpenAI cookbook CONTRIBUTING](https://github.com/openai/openai-cookbook/blob/main/CONTRIBUTING.md)

### Inferences

Definition conflict and resolution
- The platform Tutorial is "how to use an existing tool, tested on internal work". By Diataxis that is closer to a how-to guide (reader at work, real task) than a tutorial (reader at study). The best fit is a hybrid: take from Diataxis tutorials the single path, no alternatives, expected output after every step, and tested reliability; take from how-to guides and Google procedures the real task, prerequisites up front, and minimal teaching. Explanation and option menus belong in links or in a Note.

Tutorial template (target 600-1,500 words of prose plus code; design choice based on the PyTorch length and busy readers)
1. Title: verb plus outcome ("Index a paper folder with tool X"), 10 words or fewer.
2. Outcome box (always): one sentence on what the reader will have at the end, a screenshot or diagram of the end state, time to complete, and who it is for. Source: Diataxis "show where they're going".
3. Prerequisites (always): accounts and access, tool and dependency versions, hardware or compute, data and where to get it, cost if any. Source: Google procedures, cookbook rubric.
4. Setup (always): one copy-paste block that creates the environment with pinned versions and reads secrets from environment variables. Source: cookbook rubric.
5. Steps (always): numbered, one action each, imperative; each step is action, command or code, then expected output as text, then what to notice. A checkpoint or diagram every 3-5 steps. Source: Google procedures, Diataxis.
6. Verify (always): one command or check that proves success, with its expected output. Source: Diataxis reliability, cookbook correctness.
7. Troubleshooting (always, may be short): the 1-3 failures met during internal testing, with symptom and fix. Source: Diataxis "flag likely mistakes".
8. Tested on (always): the internal work it was run on, date, environment, versions, run time, and who ran it. Source: PyTorch "last verified" and running time.
9. Next steps (always): 1-3 links to deeper docs or related Notes. Source: PyTorch and HF endings.

Required artifacts
- Runnable source (notebook or script) that runs top to bottom with no edits beyond setting documented environment variables.
- Lock file or pinned versions for every dependency and the tool itself (from the cookbook rubric and the task; the flagship exemplars do not do this, so it is a deliberate step above them).
- Expected outputs as text blocks (not screenshots of text), with a note where values vary run to run.
- At least one diagram or screenshot of the end state, with alt text.
- Sample or synthetic input data, or a documented path to the internal data, with no secrets committed.
- A test-run record: date, machine or environment, run time, outcome.

Reviewer checks (binary)
1. Does the first screen state the end result in one sentence and show it (image, diagram or output)?
2. Are all prerequisites, including versions, access and cost, listed before step 1?
3. Is every dependency version pinned in the text or in a lock file?
4. Does the code run top to bottom in a clean environment with only documented environment variables set (reviewer or CI rerun passes)?
5. Is each numbered step a single action that starts with an imperative verb?
6. Does every step that produces output show the expected output as text?
7. Does the tutorial follow one path, with no "alternatively" or option menus in the main steps?
8. Is there an explicit verification step with a pass condition?
9. Does a "Tested on" record name the internal work, date and environment, dated within the last 6 months (design choice)?
10. Are secrets absent from code and outputs, with credentials read from the environment?
11. Is explanation kept to 3 sentences or fewer per step, with longer background linked out (design choice)?
12. Does every image have alt text, and is no code or terminal output shown only as an image?

### Gaps
- Only two flagship AI tutorials (PyTorch, Hugging Face) plus one cookbook contribution rubric were read. A fetch of an Anthropic cookbook notebook returned HTTP 503, so the 3-5 exemplar target was not met.
- No exemplar states a time estimate up front; the outcome-box time field is a design choice.
- No source gives an ideal tutorial length; 600-1,500 words is a design choice.

## Part 2 - Note: what short high-signal formats exist, and what scalable template and checks follow?

### Takeaway
Short formats share three traits: one claim stated first, display items capped at about two, and a mandatory limitations statement. A Note template can keep a fixed core and switch on method, evidence-table and flow sections as the claim's scope grows, using a PRISMA-for-Abstracts-style method block at the survey end.

### Cited Findings
- ACL short papers: up to 4 pages of content at review and 5 when final (long papers 8 and 9); references unlimited; appendices allowed but the paper must stand alone - [ACLPUB formatting](https://acl-org.github.io/ACLPUB/formatting.html)
- ACL requires a section titled "Limitations" after the conclusion, outside the page limit, and it may not add new experiments or figures - [ACLPUB formatting](https://acl-org.github.io/ACLPUB/formatting.html)
- Search snippets only (pages not fetched): an ACL 2025 workshop call describes a short paper as having a point that fits in a few pages, such as a focused contribution, a negative result or an application nugget; the ACL 2025 student workshop welcomes studies with negative results that explain when a method fails - [ACL SRW 2025 CFP](https://acl2025-srw.github.io/cfp); [search results summary, Argument Mining workshop](https://www.aclweb.org/portal/node/5984)
- PRISMA 2020 for Abstracts has 12 items: title identifies a systematic review; objectives; eligibility (inclusion and exclusion) criteria; information sources with last-search dates; risk-of-bias method; synthesis method; number and characteristics of included studies; main results with counts and, if pooled, estimate and interval; limitations of evidence; interpretation and implications; funding; registration - [PRISMA 2020 for Abstracts checklist PDF](https://www.prisma-statement.org/s/PRISMA_2020_abstract_checklist-apht.pdf) (Page et al., BMJ 2021;372:n71, CC BY 4.0); [PRISMA abstracts page](https://www.prisma-statement.org/abstracts)
- TIL notes: a TIL is a few paragraphs on a small technique that does not merit a full post; the low bar removes the friction of deciding whether an idea is big enough; entries live as one Markdown file each in an indexed repository - [Simon Willison, TIL write-up](https://simonwillison.net/2020/Apr/20/self-rewriting-readme/)
- Distill holds an extremely high communication standard, warns that padding and rambling are a common failure, and requires that the high-level description match the results and that weaknesses be disclosed - [Distill journal](https://distill.pub/journal/)

### Inferences

Scope tiers (design choice; trigger is observable from the Note itself)
- Tier 1 Observation: one system, one setting, one run or small set of runs by the author. Example: "Tool X drops tables wider than 12 columns when converting PDFs."
- Tier 2 Comparison: a claim across 2-5 systems, settings or datasets, or a claim that generalises beyond the author's own run. Example: "Of 4 PDF parsers, only 2 keep merged table cells."
- Tier 3 Survey: a claim about a field or practice drawn from 6 or more sources or systems, or any claim worded as "the field", "most", "state of the art".

Note template
Always required (all tiers):
1. Claim title: the finding as a statement, 15 words or fewer (Wilke figure-title rule applied to the whole Note).
2. TL;DR: the claim, its scope and confidence in 2-3 sentences, with one number where one exists.
3. Context: why a busy reader should care, 3 sentences or fewer.
4. Evidence: the observation with a reproducible artifact (command, prompt, data sample, screenshot or chart), versions and date.
5. Limitations and scope: where the claim does not hold, what was not tested (ACL Limitations rule, Distill disclosure rule).
6. References and links.
Switches on at Tier 2:
7. Method: what was compared, how, under which settings; enough to rerun.
8. Results table: one row per system or setting, same metric and precision.
9. Threats to validity: confounds, sample size, selection.
Switches on at Tier 3 (compact PRISMA-style block, adapted from the 12-item abstract checklist):
10. Search and sources: where the author looked, search terms, date of last search.
11. Inclusion and exclusion criteria.
12. Flow: counts identified, screened, excluded with reasons, included (a small diagram or one-line count chain).
13. Evidence table: one row per included source with type, setting and finding, plus a quality or bias note.
14. Synthesis method and an interpretation that states agreement and disagreement among sources.
Length guide (design choice): Tier 1 about 150-500 words and 1 display item; Tier 2 about 500-1,200 words and up to 2 display items (Nature-style cap); Tier 3 up to about 2,500 words plus the evidence table.

Reviewer checks (binary)
1. Is the title a statement of the claim rather than a topic?
2. Does the first paragraph state the claim, its scope and a confidence level?
3. Is the Note's tier correctly declared, given the number of systems, sources or settings the claim covers and whether it uses field-level words such as "most" or "state of the art"? (scaling rule)
4. Are all sections required for the declared tier present? (scaling rule)
5. Is the claim no broader than the evidence, with no field-level wording in a Tier 1 or 2 Note? (scaling rule)
6. Does the evidence include a reproducible artifact with versions and date?
7. Is there an explicit limitations section naming at least one condition where the claim may fail?
8. Tier 2 and 3: does a table compare all systems or sources on the same measure?
9. Tier 3: are search sources, last search date and inclusion criteria stated, with screened and included counts?
10. Does every factual claim not from the author's own run carry a citation?
11. Is the Note within the length guide for its tier?
12. Are negative or null results reported as such, not omitted?

### Gaps
- Nature Brief Communication limits: the official content-types page found in search was not fetched and third-party word limits conflict (1,200, 1,500 or 3,000 words). Only "about 2 display items, about 20 references" appeared in search snippets of the official page, so treat these as unconfirmed - [Nature content types (search result, not fetched)](https://www.nature.com/nm/content)
- The main ACL 2025 call for papers wording on short-paper contributions was not found; only workshop calls via search snippets.
- No source sets tier thresholds for a scaling template; the tiers above are a design choice.
- No well-regarded "short technical blog post" style guide beyond the TIL rationale was retrieved.

## Part 3 - Platform writing style: which concrete, checkable rules follow from recognised guides?

### Takeaway
Guides agree on leading with the point, active voice and present tense, short sentences, defining jargon, tables for exact values, figure titles that state the finding, and text equivalents for every visual. Only one fetched guide gives a numeric sentence limit (Google, under 26 words); other thresholds below are design choices.

### Cited Findings
- Keep sentences under 26 words; put the most important information in the first sentence of each paragraph; break text with headings and lists; define acronyms on first use; avoid double negatives - [Google style: accessibility](https://developers.google.com/style/accessibility)
- Give every image alt text (decorative images empty); never put new information only in an image; do not use images of text or code; do not rely on colour, size, position or icons alone; use at least 4.5:1 text contrast; write link text that makes sense out of context; do not skip heading levels; introduce a table in the preceding text; use tables only when they are the best way to present the information - [Google style: accessibility](https://developers.google.com/style/accessibility)
- Numbers: spell out zero to nine, numerals from 10 and for all technical quantities, versions and decimals; numerals for any small number in a sentence that also has a number 10 or more; commas in numbers of four or more digits; leading zero before decimals; % with no space; ranges with a hyphen and no spaces; do not start a sentence with a numeral - [Google style: numbers](https://developers.google.com/style/numbers)
- Use active voice so it is clear who does what; prefer present tense; turn hidden verbs (nominalisations ending in -tion, -ment and so on) back into verbs; use short words and short sections. No numeric sentence target given - [digital.gov plain language: writing](https://digital.gov/guides/plain-language/writing)
- Lead with what matters most and front-load keywords; be brief and prune excess words; use sentence-case headings; use the serial comma; start statements with a verb and avoid weak openers such as "there is" - [Microsoft style: top 10 tips](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice)
- The Economist's style guide points writers to Orwell's six rules, including preferring short words, cutting removable words and preferring active voice (search snippets of archived editions, not the live guide) - [Economist style guide, archived intro](https://webarchive.library.unt.edu/web/20141107145111/http://www.economist.com/styleguide/introduction); a critic notes that cutting mechanically yields a telegraphic style - [Sam Leith](https://samleith.substack.com/p/what-orwell-got-wrong-about-language)
- Figure titles should state the point the figure makes, not open with "This figure shows"; label axes with units; tables have no vertical lines and no rules between data rows, text left-aligned and numbers right-aligned, constant decimal places per column, caption above the table - [Wilke, Fundamentals of Data Visualization, ch. 22](https://clauswilke.com/dataviz/figure-titles-captions.html)
- Tufte: data-ink ratio (share of ink showing non-redundant data) and chartjunk (decoration that distracts) - [Georgia Tech lecture notes on Tufte](https://faculty.cc.gatech.edu/~stasko/4460/Notes/tufte.pdf). Tufte's book prefers tables to graphics for many small data sets and calls a sentence a poor way to show more than two numbers (p. 178, via search excerpt). A "20 numbers or fewer" threshold appears only in secondary sources - [search summary of VDQI excerpt](https://ia800408.us.archive.org/15/items/tufte_visual_display_of_quantitative_information_low-res/tufte_visual_display_of_quantitative_information_low-res_text.pdf)
- For tasks needing exact values, tables beat pie and bar charts in a crowdsourced study of small visualisations - [Saket et al., task-based effectiveness](https://arxiv.org/pdf/1709.08546)
- Complex images (charts, diagrams) need a short alt text naming chart type, subject and scope, plus a long description or data table available to everyone, referenced in the surrounding text with its key takeaway - [W3C WAI complex images](https://www.w3.org/WAI/tutorials/images/complex/)

### Inferences

Writing rules (each with threshold, detection method, and pass/fail example)
1. Lead with the answer. The first sentence of the document and of each section states the main finding or action. Check: LLM judge, "does sentence 1 state a conclusion or instruction?" Pass: "Tool X halves indexing time." Fail: "In this note we explore indexing."
2. Short sentences. No sentence over 26 words; median under 18 (median is a design choice). Check: automated word count. Fail: any 27-word sentence.
3. One idea per paragraph, 5 sentences or fewer (design choice). Check: count plus LLM judge for topic shifts.
4. Active voice and present tense. At most 10% of sentences passive (design choice). Check: passive-voice regex (form of "be" plus past participle) plus LLM confirm. Pass: "The parser drops tables." Fail: "Tables are dropped by the parser."
5. Strong verbs, no fillers. No nominalisation chains or openers like "there is/are", "it is important to note", "in order to". Check: regex word list.
6. Define every term once. Each acronym is expanded on first use; each domain term not in the platform glossary gets a one-clause definition or a glossary link. Check: regex for capitalised acronyms versus first-use expansion; glossary lookup.
7. Numbers per Google style. Check: regex for numerals 1-9 used alone in prose, missing thousands separators, missing leading zero, spaced %, sentence-initial numerals, en dash ranges.
8. Three or more numbers being compared means a table. Any paragraph comparing 3 or more values across items, or any list of items with 2 or more shared attributes, must be a table (design choice, grounded in Tufte's "more than two numbers" and the exact-value study). Check: LLM judge or digit count per paragraph.
9. Process, architecture or flow means a diagram. Any description of 4 or more sequential steps between components, or a system with 3 or more interacting parts, has a diagram (design choice). Check: LLM judge.
10. Figure titles state the finding. Every figure and table caption begins with a claim, not "This figure shows" or a bare topic; axes carry units. Check: regex for banned openers plus LLM judge.
11. Tables are clean. Text left, numbers right, constant decimals per column, caption above, introduced in prose before the table. Check: automated parse of Markdown or HTML tables.
12. Every visual has a text equivalent. Alt text on every image (short: type, subject, scope); complex charts also have a data table or long description; no code or terminal output as an image. Check: automated alt presence plus LLM judge of alt adequacy.
13. Colour is never the only cue. Series are distinguished by label, shape or pattern as well as colour; text contrast at least 4.5:1. Check: automated contrast; LLM or vision judge for legend dependence.
14. Scannable structure. Sentence-case headings, no skipped levels, descriptive headings, link text meaningful out of context (no "click here"). Check: automated.
15. Plain punctuation. Never use the em dash; use a plain hyphen. Serial comma in lists of three or more. Check: regex for the em dash character.

### Gaps
- Only Google gives a numeric sentence-length limit among sources fetched; digital.gov gives none, and the GOV.UK guidance pages redirected without retrievable rules. Paragraph-length and passive-share thresholds are design choices.
- Distill's reviewer worksheet (detailed rubric) returned 404; only the journal page was read.
- Tufte's "20 numbers" table threshold is unverified against the book.
- The Economist guide was seen only through archived pages and search snippets.
