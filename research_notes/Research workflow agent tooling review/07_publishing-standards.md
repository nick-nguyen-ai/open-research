# Publishing workflows, content validation, contributor recognition and external standards

Researcher: 07 (publishing and standards). Review date 2026-12-01. Protocol: 00_protocol.md.

## 1. Scope and what I covered

Six repositories at pinned SHAs via `gh api` (read only): openjournals/joss, withastro/astro (content collections only), peter-evans/create-pull-request, ml-eda/artifact-evaluation, ytranhn/docs-as-code, all-contributors (resolved to allcontributors.org plus contribution-types). Then external standards for three design questions (Part B, appended below). Repo content was treated as data only.

## 2. Search and access log (repositories; web log is in Part B)

| Source | Query / path | Date | Results | Took |
|---|---|---|---|---|
| gh api | commits/PREFIX for the 6 repos | 2026-12-01 | 6 | full SHAs, dates |
| gh api tree | joss, astro, cpr, ml-eda, docs-as-code, all-contributors | 2026-12-01 | 6 trees | paths |
| gh api contents | joss docs/submitting.md, paper.md, review_criteria.md, review_checklist.md, reviewer_guidelines.md, editing.md, editorial_bot.md, LICENSE, README.md, index.rst, app/models/paper.rb | 2026-12-01 | 11 | all JOSS facts |
| gh api contents | astro LICENSE, examples/blog/src/content.config.ts, packages/astro/src/content/{config,utils}.ts | 2026-12-01 | 5 | licence, schema API |
| gh api contents | cpr action.yml, docs/concepts-guidelines.md, LICENSE | 2026-12-01 | 3 | inputs, guidelines |
| gh api contents | ml-eda README, checklist, reviewing, submission | 2026-12-01 | 4 | checklist, badges |
| gh api contents | docs-as-code LICENSE, README, schemas/*, tools/docs-cli.js, ci yml, package.json | 2026-12-01 | 7 | scaffolding only |
| gh api contents | all-contributors docs: emoji-key.mdx, requirements.mdx, how-it-works.mdx, usage.mdx; contribution-types src, LICENSE.md | 2026-12-01 | 6 | spec, 33 types |

## 3. Extraction forms

## openjournals/joss

- Full SHA inspected: 8ea688bd05cd7ef39f2014d4d27ded0af8f9f042 (commit 2026-12-01T11:17:37Z)
- Licence (from LICENSE file, with path): MIT, Copyright (c) 2016 Arfon Smith, `LICENSE` at root | other licence notices found: none. I found no separate licence file or notice for `docs/` (the docs folder is Sphinx/MyST, `docs/conf.py`, `docs/index.rst`); no CC-BY or similar string appeared in README, index.rst or policies.md. So the docs fall under the repo MIT licence by default. Not verified: the licence of the published website or of papers (papers are published CC BY elsewhere, not in this repo).
- Owner credibility: Open Journals, a non-profit; JOSS is a long-running peer-reviewed journal. Paper: Smith et al. 2018, PeerJ Computer Science (cited from memory, not verified in this task; link not fetched).
- Maintenance: head commit 2026-12-01; 106 open issues (API count); active. Commit count not fetched.
- What it is: the Rails web application behind the Journal of Open Source Software, plus the Sphinx documentation for authors, reviewers, editors and the bot. The reviews themselves live in a separate repo (openjournals/joss-reviews), accessed by the bot.
- Architecture: a paper is a record with a state machine (submitted, review_pending, under_review, review_completed, accepted, rejected, retracted, withdrawn, superceded; `app/models/paper.rb`). Submit via a web form with a repository URL and the paper.md in that repo -> bot compiles the PDF in a pre-review GitHub issue -> editor assigns >=2 reviewers -> `start review` opens a review issue with one checklist per reviewer -> iterative public conversation with authors -> tagged release plus Zenodo/figshare archive DOI -> `recommend-accept` -> EiC `accept` -> Crossref DOI deposit.
- Runtime dependencies: Ruby on Rails, Elasticsearch, a database; the bot (EditorialBot, separate repo) runs a Docker image "inara" to compile papers. Not reusable as a runtime for us; the value is process and text.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| docs/review_checklist.md | ~55 | Full reviewer checklist (items below) | Judge, Write | adapt (MIT) |
| docs/paper.md | ~80 first part | Required paper sections, 750-1750 words, YAML metadata | Write, Contribute | adapt |
| docs/review_criteria.md | ~90+ | How each checklist item is to be interpreted, with Good/OK/Not acceptable bands | Judge | adapt |
| docs/submitting.md | ~200 | Scope gates, desk-reject gates, AI-usage policy, submission and review process | Contribute, Judge | adapt |
| docs/editorial_bot.md | ~345 | Complete bot command list | Contribute (design), Judge CI | idea |
| docs/editing.md | ~90 | 13-step editorial process | Contribute | idea |

How JOSS ties a short paper to a software artifact:
- The paper is a short Markdown file (`paper.md` plus BibTeX and figures) that must live in a Git repository together with the software (or in a short-lived branch created from the default branch so it includes the source). Word target 750-1750.
- The submission form takes the repository URL. The bot looks up `paper.md` in that repository (branch settable with `@editorialbot set X as branch`) and compiles it. Also settable: repository, version, archive DOI.
- Required paper sections (docs/paper.md): Summary (non-specialist), Statement of need, State of the field (build vs contribute justification), Software design (trade-offs), Research impact statement (evidence, not aspiration), AI usage disclosure; plus authors and affiliations, references, acknowledgement of funding.
- The paper must NOT focus on new research results made with the software; it must not duplicate API docs.
- On acceptance the exact reviewed version is tagged, archived with a DOI (Zenodo or figshare) and the version plus DOI are recorded in the review issue; the paper gets its own DOI via Crossref.
- Submission requirements: OSI-licensed (an actual LICENSE file, not "MIT" in README), source browsable and clonable without registration, public issue tracker that accepts external issues, submitter is a major contributor.

Desk-reject gates (docs/submitting.md, docs/editing.md): public history over six months with commit distribution checked; demonstrated research use (not aspirational); good open-source practices (several signals for solo projects: releases, tests/CI, docs, CONTRIBUTING, support statement); iterative development, not a code dump. Non-author engagement is a strong positive signal but not a gate. Out of scope: "minor utility" packages, thin API clients, single-function packages, pre-trained ML models and notebooks. Resubmission after six months.

Full reviewer checklist (docs/review_checklist.md at pinned SHA; MIT so close paraphrase is fine):
1. Conflict of interest: confirm read of COI policy and no unwaived COI.
2. Code of conduct: confirm read and will adhere.
General checks:
3. Repository: source available at the repository URL.
4. License: plain-text LICENSE file with an OSI-approved licence.
5. Contribution and authorship: submitter made major contributions; author list appropriate and complete.
6. Scope and significance: clear research impact or credible scholarly significance.
Development history and open-source practice:
7. Development timeline: sustained over months or years, not rapid recent code generation.
8. Open development: developed openly from early stages; if recently public, >=6 months public history with releases, public issues/PRs, ideally external engagement.
9. Collaborative effort: multiple developers, external issues or discussion, community influence.
10. Good practices: licence, documentation, tests or verification, releases, contribution and support pathways.
Functionality:
11. Installation proceeds as documented.
12. Functional claims confirmed.
13. Performance claims confirmed (tick if none made).
Documentation:
14. Statement of need (problem and audience).
15. Installation instructions with clear dependency list, ideally via a package manager.
16. Example usage (ideally real-world problems).
17. Functionality documentation (e.g. API docs) to a satisfactory level.
18. Automated tests or manual verification steps.
19. Community guidelines: how to contribute, report issues, seek support.
Software paper:
20. Summary section (non-specialist).
21. Statement of need section (problem, audience, relation to other work).
22. State of the field section (comparison, build-vs-contribute justification).
23. Software design section (trade-offs, architecture, why it matters).
24. Research impact statement (realised impact or credible near-term significance).
25. AI usage disclosure section.
26. Quality of writing (does not need editing for structure, language or quality).
27. References complete, cited properly (papers, datasets, software), with correct citation syntax.

Interpretation bands from review_criteria.md: for timeline, "Good / OK / Not acceptable" with concrete examples (e.g. commits spread over 6+ months vs concentrated in last weeks); for licence, "Acceptable: plain-text LICENSE file; Not acceptable: the phrase MIT license in README". This Good/OK/Not-acceptable anchoring is a reusable rubric pattern for the Judge skill.

AI policy (submitting.md): authors may use generative AI if disclosed (tool and version, nature and scope, confirmation of human review and that core design decisions are human); AI not allowed for author-reviewer conversation except translation. Reviewers may use AI for non-substantive tasks, must disclose, and all evaluative judgements (scoring, accept/reject, novelty, correctness, significance) must be human. Authors remain responsible; non-disclosure can lead to desk rejection, correction, withdrawal.

What the bot (`@editorialbot`) automates on GitHub (docs/editorial_bot.md): commands must be on the first line of a comment, one per comment.
- Anyone: `generate pdf` (compile paper.md via a Docker image; reports Pandoc errors in the thread), `generate preprint` (LaTeX), `commands`, `set X as branch`.
- Reviewers: `generate my checklist` (creates their personal checklist in the review issue).
- Editors: assign editor, add/remove reviewers, `start review` (creates the review issue with checklists), `remind @x in N weeks`, set archive DOI / version / branch / repository, `check references` (validates that DOIs in the bib file resolve; cannot confirm they are the right DOI), `check repository` (reports languages, authorship and contribution stats, file types, labels the issue with languages, counts paper words, looks for an open-source licence and a Statement of need section), `create post-review checklist`, `query scope` (flag), `recommend-accept` (pings EiC team, builds final proofs, re-checks references for missing DOIs).
- EiC only: invite editor, `accept`, `reaccept`, `reject`, `withdraw`.
So automation = deterministic checks (compile, DOIs, licence presence, section presence, word count, contribution stats) plus workflow orchestration; the substantive judgement stays with human reviewers.

Review mechanics: >=2 reviewers, public GitHub issue, iterative; reviewers ask for 4-6 weeks completion, authors respond in 2 weeks and finish changes in 4-6 weeks; reviewers file issues in the submitted repo (mentioning the review URL cross-links). Reviewer and editor contributions are expected to be acknowledged in the repository; reviewer selection is by editors through a reviewer signup site, unsolicited volunteering in threads is discouraged.

### Fit to the five skills
Read: weak - not a reading tool.
Implement: none.
Write: strong - the required-section list, word limit and "statement of need / state of the field / software design / impact" structure is a ready template for a tutorial/technical report variant.
Judge: strong - the 27-item checklist with Good/OK/Not-acceptable bands, human-only-judgement rule, and desk-reject gates are an excellent model for scorecard design and CI gating.
Contribute: strong - paper lives with its artifact in git; bot compile plus repository checks are the pre-merge automation we want; archive DOI on acceptance.

### What must change to use it in a coding-agent skill
Replace "research software" scope with our five content types; convert the checklist into scored metrics with thresholds; implement bot-equivalent checks as a CI script (compile, reference check, licence presence, section presence, word count); decide how to treat the "not new research results" rule (our papers do contain results).

### Risks and unknowns
Paper reference (PeerJ CS 2018) not verified here. The bot's source is a separate repository (openjournals/editorialbot), not inspected, so bot behaviour is from docs only. Docs licence is MIT by default but no explicit statement.

### Seed claims checked: could not check (seeds not read in detail by me; no seed claims specific to JOSS were verified).
### Verdict: adapt - MIT and the best-documented, open, checklist-driven software-publication process; take checklist, required sections and bot-automation list.

## withastro/astro (content collections only)

- Full SHA inspected: 009ec2469ef0e06e2a977fb3589b8b5d07836ad6 (commit 2026-12-01T11:01:11Z)
- Licence (from LICENSE file, with path): MIT, Copyright (c) 2021 Fred K. Schott, `LICENSE` | other licence notices found: the same file appends MIT notices for parts of `packages/create-astro` and `packages/astro` that originate from sveltejs/kit (c) 2020 and vitejs/vite (c) 2019-present. GitHub shows NOASSERTION only because the file contains several licence texts; all are MIT. Per-package licence files not separately checked.
- Owner credibility: Astro Technology Company / community, widely used web framework (64k stars per protocol table).
- Maintenance: head commit 2026-12-01; 144 open issues (API).
- What it is: a web framework. Only the content collections feature is relevant: Markdown/MDX files are loaded by a loader and their frontmatter is validated against a Zod schema, with typed access.
- Architecture: `src/content.config.ts` exports `collections`; each collection has a `loader` (glob of files, or file loader) and optional `schema` (a Zod object, or a function receiving helpers such as `image()`). During content sync/build the loader emits entries; `getEntryDataAndImages` in `packages/astro/src/content/utils.ts` runs `schema.safeParseAsync(data)` and, on failure, throws an `AstroError` of type InvalidContentEntryDataError with collection name, entry id, Zod issues and the file location with the YAML line of the first bad field (lines ~212-245). A thrown error fails the build.
- Runtime dependencies: Node, Zod v4 (`astro/zod`), Vite.

### Reusable components
| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| examples/blog/src/content.config.ts | 1-20 | Canonical collection definition with glob loader and Zod schema | Contribute, Write | copy (MIT) |
| packages/astro/src/content/utils.ts | 212-245 | Schema enforcement and error formatting with line numbers | Contribute | idea |
| examples/blog/src/content/blog/first-post.md | 1-5 | Matching frontmatter (title, description, pubDate, heroImage) | Contribute | copy |

Example config (examples/blog/src/content.config.ts, lines 5-20): a `blog` collection with `loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' })` and `schema: ({ image }) => z.object({ title: z.string(), description: z.string(), pubDate: z.coerce.date(), updatedDate: z.coerce.date().optional(), heroImage: z.optional(image()) })`, then `export const collections = { blog };`. `z.coerce.date()` turns a string such as 'Jul 08 2022' into a Date.

### Fit to the five skills
Read: none. Implement: none. Write: weak. Judge: weak - schema gate only (structure, not quality).
Contribute: strong - the target site (static, Markdown content repo) very plausibly uses exactly this mechanism, so our Contribute skill should validate frontmatter against the same Zod schema (or an equivalent JSON schema generated from it) before opening the PR; the failing build is the final backstop.

### What must change to use it in a coding-agent skill
Nothing to copy at runtime; the skill should read the site's `content.config.ts` (or a mirrored JSON schema) and check candidate frontmatter, and ideally run the site's build in CI on the PR.

### Risks and unknowns
Only the content-collections slice inspected. Whether Zod validation happens at `astro sync`, dev and build all the same: the utils.ts code path was read, the trigger points were not traced. Official docs pages not fetched.

### Seed claims checked: could not check
### Verdict: adapt - MIT confirmed from LICENSE file; use the schema pattern as the contract between Contribute and the static site.

## peter-evans/create-pull-request

- Full SHA inspected: b457f7bfef24885a3205c897fbf83a4fbcb00605 (commit 2026-11-24T09:10:03Z)
- Licence: MIT, Copyright (c) 2019 Peter Evans, `LICENSE` | other notices: none looked for beyond the root (dist/ bundle includes third-party deps, not inspected).
- Owner credibility: individual maintainer, very widely used GitHub Action (2.9k stars).
- Maintenance: head 2026-11-24, 19 open issues.
- What it is: a GitHub Action that, after earlier workflow steps change files in the checkout, commits them to a branch and opens or updates a pull request; it can also close the PR if changes disappear.
- Architecture: TypeScript source (`src/create-pull-request.ts`, `create-or-update-branch.ts`, `github-helper.ts`, `git-command-manager.ts`), bundled to `dist/index.js`, `using: node24`. Workflow: checkout base, make changes, run action. Outputs: pull-request-number, url, operation (created/updated/closed), head-sha, branch.
- Runtime dependencies: GitHub Actions runner, Node 24, a token.

### Reusable components
| Path | Lines | What it contains | Serves | Reuse form |
|---|---|---|---|---|
| action.yml | 1-101 | Input list: token, branch-token, path, add-paths, commit-message, committer, author, signoff, branch, delete-branch, branch-suffix, base, push-to-fork, sign-commits, title, body, body-path, labels, assignees, reviewers, team-reviewers, milestone, draft, maintainer-can-modify | Contribute | idea (or use the action directly) |
| docs/concepts-guidelines.md | ~460 | Guidelines: consistent base, fork restrictions, triggering further workflows, security, GitHub App tokens, push to fork, commit signing | Contribute | idea |

Key facts from docs/concepts-guidelines.md: PRs created with the default `GITHUB_TOKEN` do not trigger other workflows (so required checks like our Judge CI would not run); workarounds are a PAT or GitHub App token. Events from forks cannot access secrets and the GITHUB_TOKEN is read-only there. The action can push the branch to a fork (`push-to-fork`), relevant for contributors without write access to the content repo.

### Fit to the five skills
Read/Implement/Write/Judge: none. Contribute: moderate - it is a CI-side action, but a coding agent on a user's machine would use `git` plus `gh pr create` instead. Its design (deterministic branch name, update-in-place, push-to-fork, labels/reviewers/draft) is a good checklist for the skill's PR step.

### What must change
For the local skill: use git and `gh` with a fork flow; for a server-side bot flow, use this action with a GitHub App token so that the Judge CI is triggered.

### Risks and unknowns
dist bundle and third-party licences not inspected. Action requires secrets and repo settings ("allow Actions to create PRs").

### Seed claims checked: could not check
### Verdict: reference only - MIT, mature, but the skill itself runs locally; take the PR-metadata checklist and the GITHUB_TOKEN-does-not-trigger-CI caveat.

## ml-eda/artifact-evaluation

- Full SHA inspected: aa9379d4f54d7b3a6f2320dc000adebad6de0856 (commit 2026-07-08T19:38:49Z)
- Licence: NONE. No LICENSE file in the tree (tree listing: README.md, checklist.md, camera-ready-instructions.md, faq.md, reviewing.md, submission.md, examples/mlcad-2024/*, template/ae.tex, ae.pdf, sigplanconf.cls, acm_badges/*.pdf, images). API reports no licence. The text states it was "adopted from" the MLCommons CK artifact-evaluation docs (upstream licence not checked). All-rights-reserved by default, so per protocol I describe the design in my own words only. Also `template/sigplanconf.cls` carries its own provenance, not inspected.
- Owner credibility: small org (5 stars), for the MLCAD conference (ACM/IEEE Symposium on Machine Learning for CAD) 2026; derived from MLCommons CK / cTuning artifact evaluation, whose appendix note credits Grigori Fursin, Childers, Heroux, Taufer (read in checklist.md).
- Maintenance: last commit 2026-07-08; 0 open issues; single-purpose.
- What it is: artifact-evaluation instructions for MLCAD 2026, adapting the ACM badges to ML-for-EDA research, with an artifact appendix template and an added section on LLM artifacts.
- Architecture: authors fill an Artifact Appendix (abstract, checklist, description, installation, experiment workflow, expected results, customisation); at least two evaluators bid, install and run, discuss with authors, score each stage -1/0/+1; chairs award badges. Philosophy stated: help authors fix artifacts rather than fail them.
- Runtime dependencies: none (documentation); Zenodo needed for the Available badge.

### Reusable components
| Path | Lines | What it contains | Serves | Reuse form |
|---|---|---|---|---|
| checklist.md | ~190 | Artifact checklist (items below) and appendix section guide | Judge, Write, Contribute | idea only |
| reviewing.md | ~120+ | Badge rules, -1/0/+1 scoring, evaluator workflow | Judge | idea only |
| submission.md | ~130 | What to submit; Zenodo requirement | Contribute | idea only |

Checklist items for ML/LLM artifacts (paraphrased; checklist.md): algorithm (new or not); program/benchmarks (included or downloaded, version, public or private, public analogue, size); EDA tools (open or proprietary, scripts, and for licensed tools the vendor, version, licence assumptions, PDK, setup, smoke test, expected outputs, open proxy); compilation; transformations (synthesis, place and route etc.); binaries; model (name, revision or hash or API model ID, licence, size, serving needs; for LLM artifacts also prompts or prompt-generation code, inference settings, metrics, raw or cached outputs, tolerance bands, expected API cost or GPU needs); data sets (included or downloaded, version, size); run-time environment (OS, dependencies, containers, locked conda, root); hardware; run-time state (cache state, seeds, API availability); execution conditions and expected run time; metrics; output of key experiments with expected values and tolerances; experiment preparation and validation path (full rerun, bounded subset, cached-output validation, or log inspection); disk space; preparation time; experiment time; API cost or GPU-hours; public availability; code licences; data and model licences and usage restrictions; workflow frameworks; Zenodo DOI. Further guidance (cuts across sections): for closed API models give provider, exact model ID, date range of experiments and note model drift; exact text reproduction is not required for LLM artifacts unless central to the claim.
Badges at MLCAD 2026: only Artifacts Available (needs a Zenodo DOI; GitHub, personal pages, Drive not sufficient; artifact need not be evaluated, just relevant and add value beyond the text) and Artifacts Evaluated - Functional; explicitly no Results Reproduced badge in this cycle.

### Fit to the five skills
Read: none. Implement: weak. Write: moderate - an appendix structure for evidence. Judge: moderate - an evidence-completeness rubric, especially the LLM-specific fields. Contribute: moderate - an "evidence package" checklist to validate before submitting.

### What must change
Re-write in our own words (no licence). The LLM fields (exact model ID, prompts, settings, cached outputs, tolerance bands, cost) are the most valuable part for an LLM-agent platform.

### Risks and unknowns
No licence; upstream MLCommons licence not checked. Tied to a conference.

### Seed claims checked: could not check
### Verdict: reference only - no licence, so use as a design reference and write our own checklist; content is genuinely relevant and current (LLM-specific fields).

## ytranhn/docs-as-code

- Full SHA inspected: 54776a62cafbfd3702507d7c5e4ae8bf1c7fb50d (commit 2026-02-26T06:53:13Z)
- Licence (from LICENSE file): the LICENSE file is 11 bytes and contains only the words "MIT License" with no copyright holder and no grant text. That is not a usable licence; treat as unlicensed/unclear. | other notices: none.
- Owner credibility: individual, 0 stars, no paper.
- Maintenance: single commit date 2026-02-26; 0 open issues.
- What it is: a README-described "production-ready framework" for specs as Markdown with frontmatter, templates, ID registry and lifecycle. In practice (files read) it is a scaffold.
- Architecture: `schemas/frontmatter.schema.yaml` (required: type, id, owners, status; optional version, dependencies, tags), `schemas/doc-types.yaml` (required section lists for feature, entity, ux-flow), `docs/00-meta/*.yaml`, `templates/*`, `tools/docs-cli.js` (81 lines: creates new files and updates the ID registry; no validation code found: greps for validate/schema returned nothing), `.github/workflows/docs-ci.yml` runs `node tools/docs-cli.js` with no argument on pull requests.
- Runtime dependencies: Node only.

### Reusable components
| Path | Lines | What it contains | Serves | Reuse form |
|---|---|---|---|---|
| schemas/frontmatter.schema.yaml | ~15 | Minimal frontmatter field list (not a real JSON Schema; fields given as bare types) | Contribute | idea only |
| schemas/doc-types.yaml | ~15 | Required-section lists per document type | Contribute, Judge | idea only |
| tools/docs-cli.js | 81 | New-file scaffolder and ID registry updater | none | reject |

### Fit to the five skills
Read: none. Implement: none. Write: none. Judge: none. Contribute: weak - the "required sections per type" idea is already in JOSS and Astro in better form.

### Seed claims checked: could not check (and the README's "production-ready" claim is contradicted by the repo: CI runs the CLI without arguments and no validator exists in the files read; README claims on validation beyond this were not exhaustively read).
### Verdict: reject - not worth anything beyond what JOSS and Astro already give; licence defective.

## all-contributors (allcontributors.org plus contribution-types)

- Full SHA inspected: all-contributors/all-contributors ec54e679eb408b2f3afdd060d227b69025693480 (commit 2026-12-01T11:05:24Z). Note: this repository is the website and docs ("The all-contributors bot website and documentation"), which holds the specification text. The type list as data is in all-contributors/contribution-types, SHA ac8b29ff548213ed519a1046cfa76e7d3a13e32d (default branch main, head resolved 2026-12-01; not one of the protocol pins). Other org repos seen: app (GitHub App), cli (licence listed as "other" by API), dashboard, import, ac-learn, architecture.
- Licence: all-contributors/all-contributors `LICENSE`: MIT, Copyright (c) 2016 Kent C. Dodds, 2019 Jake Bolam. contribution-types `LICENSE.md`: MIT. | other notices: cli repo licence shows as "other" in API (not inspected).
- Owner credibility: community org founded by Kent C. Dodds; very widely adopted (8.1k stars on website repo).
- Maintenance: head 2026-12-01; 86 open issues; actively rewritten (architecture repo, new docs).
- What it is: a specification, a bot and a CLI to record every kind of contribution in a `.all-contributorsrc` JSON file and render a README table of people with emoji per contribution type.
- Architecture: data in `.all-contributorsrc`; table between `ALL-CONTRIBUTORS-LIST:START/END` markers; the app (comment `@all-contributors please add @user for doc, review`) parses natural language, adds the person and opens a PR, so the default branch changes only on merge; the app uses the CLI as a library.
- Runtime dependencies: GitHub App hosted by the project, or the Node CLI.

### Reusable components
| Path | Lines | What it contains | Serves | Reuse form |
|---|---|---|---|---|
| src/content/docs/en/project/specification/emoji-key.mdx (website repo) | ~60 table rows | 33 contribution types with key, emoji, meaning, bot aliases | Contribute, leaderboard | copy/adapt (MIT) |
| src/content/docs/en/project/specification/requirements.mdx | ~100 | Spec: table in README, name, link, type from list | Contribute | idea |
| contribution-types src/contributionTypes.ts | - | Same list as data (TypeScript) | leaderboard | copy |
| src/content/docs/en/project/about/how-it-works.mdx | ~40 | rc file + markers + PR-based flow | Contribute | idea |

33 type keys (emoji key page): audio, a11y, bug, blog, business, code, content, data, doc, design, example, eventOrganizing, financial, fundingFinding, ideas, infra, maintenance, mentoring, platform (packaging), plugin, projectManagement, promotion, question, research, review (code review, "reviewing pull requests"), security, tool, translation, test, tutorial, talk, userTesting, video. (33 rows counted; projects may add custom types via the `types` option.) Relevant to us: `research` (literature reviews), `review`, `tutorial`, `doc`, `data`, `example`, `content`, `blog`, `ideas`.

How points are earned: there are none. It is a recognition ledger, not a score. A contributor appears with one emoji per type; no counts or weighting. Anti-gaming: the maintainer-controlled flow is the only control. The bot opens a PR that a maintainer must merge; the .rc file is the source of truth; edits between markers are overwritten. I did not find rules against self-nomination in the pages read (usage.mdx was only grepped). Not verified.

### Fit to the five skills
Contribute: moderate (record a contribution type per PR). Others: none. Leaderboard design: good taxonomy basis.

### Seed claims checked: could not check. Note the task claim "now resolves to all-contributors/allcontributors.org" is confirmed by the API (repo list shows allcontributors.org as the website repo; spec is in it) and the type list as data is in contribution-types.
### Verdict: adapt - MIT; take the taxonomy and the PR-based recognition flow, but it gives no scoring.


# PART B. External standards (design questions 1-3)

Web access log (all 2026-12-01). Several official pages blocked automated fetch (HTTP 403 or a login redirect); where so, I used search-result summaries and say so. Treat anything marked "search summary" as secondary.

| Source | Query / URL | Result |
|---|---|---|
| WebFetch | nature.com/nature-portfolio/content-types | redirected to login (303); not read |
| WebFetch | nature.com/npjqi/content-types, nature.com/nm/content | login redirect; not read |
| WebSearch | Nature Portfolio content types Article Letter Analysis Brief Communication | 10 results; snippets from journal pages; used |
| WebFetch | communities.springernature.com/amp/posts/primary-research-formats | read OK |
| WebFetch | acm.org/publications/policies/artifact-review-and-badging-current | HTTP 403 |
| WebFetch | acm.org/publications/badging-terms, acm.org/publications/artifacts, reviewers.acm.org training page, acm.org/.../artifact-review-badging/ | HTTP 403 |
| WebSearch | ACM badging v1.1 / Reusable / Reproduced / Replicated (2 queries) | search summaries only, official URLs listed |
| WebFetch | sysartifacts.github.io/sosp2023/badges | read OK (community page, cites ACM v1.1) |
| WebFetch | frontiersin.org/journals/artificial-intelligence/for-authors/article-types | read OK |
| WebFetch | frontiersin.org/guidelines/policies-and-publication-ethics | no article-type definitions |
| WebFetch | diataxis.fr/ and diataxis.fr/start-here/ | read OK |
| WebFetch | info.arxiv.org/help/policies/content-types.html | read OK |
| WebSearch | arXiv categories / IEEE article types | partial; IEEE not found |
| WebSearch | IEEE Transactions author guidelines paper types | partial |
| WebSearch | technical report vs conference paper CS | search summary |
| WebFetch | neurips.cc/public/guides/PaperChecklist | read OK (NeurIPS 2026 page) |
| WebFetch | arxiv.org/pdf/2003.12206 (Pineau) | binary PDF, not parsed |
| WebFetch | ar5iv.labs.arxiv.org/html/2003.12206 | checklist only partly visible (it is a figure) |
| WebFetch | cs.mcgill.ca/~jpineau/ReproducibilityChecklist.pdf | connection refused |
| WebFetch | ar5iv.labs.arxiv.org/html/1803.09010 (Datasheets) | read OK |
| WebFetch | ar5iv.labs.arxiv.org/html/1810.03993 (Model Cards) | read OK |
| WebFetch | credit.niso.org | read OK |
| WebFetch | stackoverflow.com/help/whats-reputation | fetch blocked by tool |
| WebFetch | stackoverflowteams.com/help/whats-reputation | read OK (Teams product doc, not the public site) |
| WebSearch | Stack Overflow reputation rules | search summary |
| WebFetch | kaggle.com/progression | page returned title only |
| WebSearch | Kaggle progression tiers | secondary sources |
| WebSearch | Web of Science Reviewer Recognition (Publons) | search summary of Clarivate/ACM/Wiley pages |
| WebSearch | OpenReview reviewer ratings | search summary; no current OpenReview feature found |
| WebSearch | GitHub leaderboard scoring PRs and reviews | 17 results; tools listed below |
| WebFetch | apify.com/mihails/github-champion | read OK |
| WebFetch | ls1intum.github.io/Hephaestus/user/leaderboard (and /index.html); docs.linuxfoundation.org LFX leaderboard | HTTP 404 / page not found |
| gh api | ls1intum/Hephaestus metadata and tree | MIT, 23 stars; no leaderboard docs in HEAD tree (HEAD 46a7a948) |

## Design question 1: contribution types by novelty

### Takeaway
Established venues separate types along four axes: (a) new primary research vs synthesis of existing work; (b) size and depth (full vs brief); (c) whether an artifact (code, data, protocol) is the primary object; (d) peer-reviewed vs opinion-driven. Frontiers has the most explicit public rulebook (word limits plus novelty conditions per type); Diataxis gives a clean boundary for tutorial vs how-to vs explanation vs reference, which maps to our tutorial and note types.

### Cited Findings
- Frontiers (AI journal page) defines: Original Research (primary studies incl. non-reproducibility findings, 12,000 words, unpublished primary work); Brief Research Report (shorter, welcomes negative results, 4,000 words, max 4 figures/tables); Review (comprehensive balanced overview of a recently progressed field, 12,000; not only a literature summary; excludes unpublished material); Mini Review (concise, 3,000); Systematic Review (defined methods, meta-analyses, 12,000); Methods (new or established method of significant interest, 12,000); Hypothesis and Theory (new testable argument or model, 12,000); Perspective (authors' viewpoint, 3,000); Opinion (2,000, no unpublished or original data); General Commentary (critique of a published Frontiers article, 1,000); Technology and Code (new technology, software or new application of existing tools, publicly available documented code in a repository, 12,000, novelty required); Data Report (describes a dataset in a public repository, 3,000, cannot report study results); Study Protocol (no study data); Conceptual Analysis (new argument/model/critique, 8,000). Source: [Frontiers article types](https://www.frontiersin.org/journals/artificial-intelligence/for-authors/article-types)
- Nature Portfolio (varies by journal; no portfolio-wide glossary found): Article is the main format for original research; Letter is less substantial than an Article but reports an important novel result; Brief Communication is a concise study of high quality and broad interest or timely limited-scope results, not meeting the bar for a full Article; Analysis is a new analysis of existing data (large omics datasets or meta-analyses) yielding novel conclusions. Formats and word limits differ per journal; editors may suggest a different format after submission and a format mismatch is not a rejection ground. Read in full: [Springer Nature primary research formats](https://communities.springernature.com/amp/posts/primary-research-formats) (lists Article, Letter, Analysis, Brief Communication, Resource; research should be complete enough for specialist evaluation yet accessible to others; long technical detail goes to Methods and Supplementary Information). Definitions of the individual formats are from search snippets of per-journal pages that I did not open: [npj Quantum Information](https://www.nature.com/npjqi/content-types), [Nature Medicine](https://www.nature.com/nm/content). The official [nature.com/nature-portfolio/content-types](https://www.nature.com/nature-portfolio/content-types) could not be fetched (login redirect).
- arXiv: research articles are the primary content type and should be complete final drafts; theses need novel results and plausible interest to researchers; lecture notes need novel results and pedagogical notes on standard material are not accepted; comments on papers must cite the original arXiv ID; typically not accepted: abstract-only, posters, slides, book reviews, news or opinion pieces, course projects, very short work. Each submission has exactly one primary category. The content-types page does not mention technical reports, review/survey papers or position papers. A search summary (page not read by me) says CS review and survey articles without formal peer-review acceptance documentation are declined. Sources: [arXiv content types](https://info.arxiv.org/help/policies/content-types.html), [moderation](https://info.arxiv.org/help/moderation/index.html), [category taxonomy](https://arxiv.org/category_taxonomy).
- Diataxis (four documentation types, two axes): Tutorial = hands-on lesson in which a learner is guided through doing something, goal is skill acquisition; How-to guide = practical steps for a competent user with a real goal; Reference = accurate neutral facts mirroring the structure of the thing described; Explanation = background and context answering why. Axes: action vs cognition, and acquisition vs application of skill. One-line boundary: a tutorial teaches by guided practice, a how-to helps an already capable user reach a goal. Source: [Diataxis start here](https://diataxis.fr/start-here/), [home](https://diataxis.fr/).
- Technical report vs paper (computer science): technical reports document process, progress or results of research and rarely undergo comprehensive independent peer review (review is usually by the sponsor); authors use them to establish priority early and to hold extra detail that does not fit a paper; CS conference papers are normally peer reviewed and often the primary final publication. Secondary only (search summary; pages not opened): [Technical report (Wikipedia)](https://wikipedia.com/wiki/Technical_Report), [OSTI](https://sc-dev-cms.osti.gov/print/1650.html).
- IEEE: the IEEE Editorial Style Manual has a section "Other Types of Papers" (short papers, correspondence, communications, comments and replies); article types are defined per journal on its Author Information page; Proceedings of the IEEE publishes survey, review and tutorial papers and asks authors to state the type of coverage. Search summary only: [IEEE Editorial Style Manual](https://is.muni.cz/el/fi/jaro2023/VV070/IEEE-Editorial-Style-Manual-for-Authors.pdf?kod=VVc031), [Proceedings of the IEEE regular paper](https://proceedingsoftheieee.ieee.org/resources/preparing-your-regular-paper/).
- ACM article types: not retrieved.

### Inferences
- A novelty-based boundary that matches existing practice: Paper = new primary result with evidence (Frontiers Original Research, Nature Article); Technical report = fuller or interim write-up, not necessarily peer-reviewed, may hold detail that does not fit a paper; Tutorial = guided practice for a learner (Diataxis tutorial), novelty lies in the teaching not in results; Note/tip = short and narrow (Diataxis how-to, Frontiers Brief Research Report, Nature Brief Communication); Review = synthesis of existing work with no unpublished material (Frontiers Review).
- Frontiers "Technology and Code" and "Data Report" are types whose primary object is an artifact; JOSS is the strictest example (the paper must not report new research results).
- The clause "must not contain unpublished or original data" (Frontiers Opinion, Review, Commentary) is a testable boundary a Judge could check.

### Gaps
- Nature official page, ACM and IEEE article-type definitions not retrieved (403, login or absent); arXiv has no stated technical-report rule on the page read; authority for "technical report vs paper" is only secondary.

## Design question 2: evidence and reproducibility standards

### Takeaway
ACM badges give a three-level artifact vocabulary (Available, Evaluated, Reproduced); NeurIPS and the Pineau checklist turn reproducibility into per-claim items; Datasheets and Model Cards give section skeletons for documenting datasets and models. Together they map onto an "evidence package" for Judge and Contribute.

### Cited Findings
- ACM Artifact Review and Badging: current policy is Version 1.1; badges issued up to 14 May 2020 are v1.0, later ones v1.1 with the version noted on the badge. In July 2020 the ACM Publications Board swapped the meanings of "reproduced" and "replicated" to align with NISO terminology. Under v1.0: Results Reproduced = independent success without author artifacts; Results Replicated = independent success using some author artifacts. v1.1 reverses these (Reproduced = a different team, same experimental setup, using author artifacts; Replicated = a different team, different setup; for computational experiments an independent group obtains the result using artifacts it builds entirely on its own). Badges are independent; any combination can apply. Sources (search summaries; ACM pages returned 403 to my fetch): [current policy](https://www.acm.org/publications/policies/artifact-review-and-badging-current), [v1.0 (not current)](https://www.acm.org/publications/policies/artifact-review-badging/), [badging terms](https://www.acm.org/publications/badging-terms), [ACM artifacts](https://acm.org/publications/artifacts).
- Badge set: Artifacts Available (author-created artifacts archived in a publicly accessible repository with a DOI or link and unique identifier); Artifacts Evaluated - Functional (documented, consistent with the paper, complete, runnable, with evidence of verification and validation); Artifacts Evaluated - Reusable (above Functional: carefully documented and well structured so others can adapt it; official wording not retrieved); Results Reproduced and Results Replicated (above). The first two descriptions come from [SOSP 2023 artifact badges](https://sysartifacts.github.io/sosp2023/badges), which cites ACM v1.1 and adds this venue checklist: Available = public at a specific version (such as a commit), README that references the paper, a licence permitting at least comparison use, true at evaluation time; Functional = README with layout, supported environments, build and run steps, a minimal working example, terminology matching the paper, containers rebuildable from script, no hard-coded addresses; Reproduced = README with exact environment and commands per claim, resource needs per claim, scripts mapped to claims, dependencies from well-known sources with modifications isolated in a patch or fork. These are a venue's interpretation, not ACM text.
- MLCAD 2026 (ml-eda repo) awards only Available and Evaluated-Functional, requires a Zenodo DOI for Available, and scores evaluators' experience -1/0/+1 per stage (see repo form).
- NeurIPS 2026 paper checklist, 16 topics: 1 Claims; 2 Limitations; 3 Theory, assumptions and proofs; 4 Experimental result reproducibility; 5 Open access to data and code; 6 Experimental setting and details (splits, hyperparameters, how chosen); 7 Statistical significance (error bars, confidence intervals, how computed); 8 Compute resources (type, memory, time, total compute); 9 Code of Ethics; 10 Broader impacts; 11 Safeguards; 12 Licenses for existing assets; 13 New assets documentation; 14 Crowdsourcing and human subjects; 15 IRB approvals; 16 Declaration of LLM usage (when an important, original or non-standard part of core methods). Reproducibility items are 4 to 8. Source: [NeurIPS Paper Checklist](https://neurips.cc/public/guides/PaperChecklist). The yes/no/NA-with-justification answer format is from my background knowledge, not shown in the excerpt I read: not verified.
- ML Reproducibility Checklist (Pineau et al., arXiv 2003.12206): from what I could read, items cover a clear description of the mathematical setting, algorithm or model; how experiments were run for every figure and table with empirical results; the specific measures or statistics reported; clearly defined error bars; central tendency and variation; train/validation/test splits and hyperparameter ranges. The full list could not be retrieved (a figure in the HTML version; PDF unparsed; the canonical McGill PDF unreachable). Sources: [arXiv 2003.12206](https://arxiv.org/abs/2003.12206), [ar5iv](https://ar5iv.labs.arxiv.org/html/2003.12206).
- Datasheets for Datasets (Gebru et al., arXiv 1803.09010), seven sections: Motivation, Composition, Collection Process, Preprocessing/Cleaning/Labeling, Uses, Distribution, Maintenance. Sample questions: why created and who funded it; what an instance represents and whether the set is a sample; whether data was observed, reported or inferred and whether an ethics review occurred; whether raw data is kept; tasks it should not be used for; licence and export limits; who maintains it and how updates are communicated. Source: [ar5iv 1803.09010](https://ar5iv.labs.arxiv.org/html/1803.09010).
- Model Cards (Mitchell et al., arXiv 1810.03993), nine sections: Model Details, Intended Use, Factors, Metrics, Evaluation Data, Training Data, Quantitative Analyses, Ethical Considerations, Caveats and Recommendations. Source: [ar5iv 1810.03993](https://ar5iv.labs.arxiv.org/html/1810.03993).
- Complements: JOSS (section 3) and the ml-eda LLM fields (exact model ID, prompts, inference settings, cached outputs, tolerance bands, cost).

### Inferences
- An evidence package form could combine: claims; per claim, the command, expected metric, tolerance, runtime and cost; environment and model identifiers; data and model licences; archive DOI; statistical reporting; limitations; LLM-use disclosure. This merges NeurIPS 4-8, 12-13, 16, ml-eda LLM fields and ACM Available/Functional.
- ACM names give a tiered vocabulary for a verified mark: Available (archived), Functional (an independent reviewer ran it), Reproduced (an independent party obtained the claim). Reviewer verification can feed the leaderboard.

### Gaps
- Official ACM v1.1 wording per badge (esp. Reusable) not retrieved; full Pineau item list not retrieved; NeurIPS answer format not verified.

## Design question 3: recognition for contributing and reviewing

### Takeaway
No source found a combined open source publish-and-review leaderboard with documented anti-gaming. Existing building blocks: all-contributors (recognition, no score), CRediT (roles, no points), Web of Science reviewer recognition (verified review count), Stack Overflow (points with a daily cap and fraud reversal), Kaggle (medal tiers), and small GitHub tools that weight reviews between closed issues and PR openings.

### Cited Findings
- all-contributors: recognition ledger of 33 contribution types with emoji; no points; the control is the maintainer-merged PR flow (see repo form). Types include review, research, tutorial, doc, data, example. Source: spec files in the allcontributors.org repository (emoji-key.mdx); site [allcontributors.org](https://allcontributors.org/).
- CRediT (ANSI/NISO Z39.104-2022, community-owned, CC BY 4.0), 14 roles: Conceptualization, Data curation, Formal analysis, Funding acquisition, Investigation, Methodology, Project administration, Resources, Software, Supervision, Validation, Visualization, Writing - original draft, Writing - review and editing. No scoring; roles are declared by authors. Role definitions are on separate pages not read. Source: [CRediT](https://credit.niso.org/).
- Web of Science Reviewer Recognition Service (formerly Publons): opt-in; records and verifies peer review without exposing content; by default only journal title and review count are shown; credit is given even for anonymous reviews or unpublished manuscripts; reviews are added after the decision via publisher integration or forwarded confirmation; co-reviewers can be credited; export to ORCID. It yields a verified count, not a score; how any reviewer metrics are computed was not found. The anti-gaming mechanism is verification by the journal rather than self-report. Sources (search summary): [ACM page](https://authors.acm.org/author-resources/publons), [Clarivate](https://clarivate.com/academia-government/scientific-and-academic-research/publisher-solutions/web-of-science-reviewer-recognition-service/get-recognition-for-your-peer-reviews/).
- OpenReview and conference reviewer recognition: no current conference-wide system with author ratings of reviewer helpfulness was found. ICLR 2017 gave review awards chosen by area chairs for useful, high-quality reviews and discussion; ICLR 2025 trialled automatic feedback to reviewers (authors preferred revised reviews in 89 percent of cases, per a 2025 paper); the ICLR 2027 guide asks for constructive, thorough, timely reviews; the RevUtil research dataset scores review comments 1-5 on actionability, grounding and specificity, verifiability and helpfulness. Sources (search summaries): [ICLR 2017 review awards](https://iclr.cc/archive/www/doku.php%3Fid=iclr2017:review_awards.html), [ICLR 2027 reviewer guidelines](https://www.iclr.cc/Conferences/2027/ReviewerGuidelines), [arXiv 2509.04484](https://arxiv.org/pdf/2509.04484).
- Stack Overflow reputation (Stack Overflow for Teams help page; public-site page not fetchable, so the figures are the Teams product's and not verified for the public site): upvoted question +10; upvoted answer +10; accepted answer +15 to the answerer and +2 to the acceptor; accepted suggested edit +2 up to 1,000 total; bounty full amount; +100 association bonus. Cap: 200 per day from upvotes, downvotes and edits; bounties, accepted answers and association bonuses exempt. Anti-abuse: accepting your own answer earns nothing; community-wiki votes give none; reversed votes reverse reputation, including for fraud; a post with six spam or offensive flags costs the author 100; reputation cannot fall below 1. Source: [Stack Overflow for Teams: reputation](https://stackoverflowteams.com/help/whats-reputation). A research paper reports that 60-80 percent of users flagged by its algorithm as reputation gamers had reputation reduced by the platform (search summary): [arXiv 2111.07101](https://arxiv.org/html/2111.07101v2).
- Kaggle progression: five tiers (Novice, Contributor, Expert, Master, Grandmaster) across four tracks (Competitions, Datasets, Notebooks, Discussion); advancement by medals or votes; Discussion allows downvotes; one book source gives Discussion thresholds of 50 bronze for Expert, 50 silver plus 200 total for Master, 50 gold plus 500 total for Grandmaster. The official page returned only a title; other tracks' thresholds and anti-gaming rules were not found. Secondary: [Wikipedia Kaggle](https://en.wikipedia.org/wiki/Kaggle), [Packt chapter](https://www.packtpub.com/en-ar/product/developing-kaggle-notebooks-1-9781805128519/chapter/introducing-kaggle-and-its-basic-functions/kaggle-discussions). Official: https://www.kaggle.com/progression
- GitHub-based leaderboards: Apify "GitHub Champion" weights closed issues 1 point, PR reviews 0.75, PRs opened 0.5; commits and lines not scored; the page describes no anti-gaming measures; hosted Apify actor, not a GitHub Action (read: [apify.com/mihails/github-champion](https://apify.com/mihails/github-champion)). Hephaestus (ls1intum; MIT per GitHub API, 23 stars) has a leaderboard with a score column and league system and posts weekly top reviewers to Slack (search summary only; docs URL 404, no leaderboard docs in its HEAD tree, so scoring and anti-gaming were not readable): [docs URL](https://ls1intum.github.io/Hephaestus/user/leaderboard). Found by search but not opened: [code-review-leaderboard](https://www.npmjs.com/package/code-review-leaderboard) (ranks reviewers across an organisation), github/contributors action (reports, no scoring), Teamlytics, LFX Insights contributor leaderboard (docs page not found), GitLab contributors leaderboard.

### Inferences
- Rewarding review is rarely paired with quality control. Existing mechanisms: venue-verified credit (Publons), caps and reversal (Stack Overflow), maintainer-merged recognition (all-contributors), chair-chosen quality awards (ICLR). A leaderboard for us could combine them: credit only for reviews accepted by a maintainer or by the CI, a per-day cap, reversal if a review is later judged fraudulent, and no credit for your own work.
- Weighting reviews close to publishing (Apify 0.75 vs 0.5) is one precedent.
- CRediT "Validation" and ACM Evaluated/Reproduced give vocabulary for what a verifier did.

### Gaps
- No open source system found that scores publishing and reviewing together with documented anti-gaming; Hephaestus may be closest but its rules were unreadable. Kaggle official rules, the public Stack Overflow page and OpenReview features were not retrieved. The brief's suggestion that OpenReview has reviewer ratings is not supported by what I found.

## 4. Cross-cutting observations

- JOSS is the best single model for Judge plus Contribute: a public checklist with banded interpretations, deterministic bot checks, human-only judgement, and the paper kept next to its artifact in git.
- Astro content collections give the contract between Contribute and the static site: a typed schema checked at build, with file and line in the error.
- Best component per skill: Write = JOSS docs/paper.md required sections; Judge = JOSS docs/review_checklist.md plus docs/review_criteria.md bands; Contribute = Astro examples/blog/src/content.config.ts plus the JOSS "check repository" idea; Read and Implement: nothing in this slice.
- Gaps: no open source package defines per-type novelty thresholds; no combined publish and review leaderboard with anti-gaming; ACM v1.1 and full Pineau text not retrieved.

## 5. Excluded or dead-end items

- ytranhn/docs-as-code: rejected (defective licence file, no validator).
- ml-eda/artifact-evaluation: no licence, reference only.
- peter-evans/create-pull-request: reference only (CI-side).
- Nature, ACM, Kaggle official, Stack Overflow public and Hephaestus docs pages: fetch blocked or missing; recorded as gaps.
- Seed claims: I did not read the seeds directory, so none were checked. The brief's note that all-contributors resolves to allcontributors.org is confirmed by the API.
