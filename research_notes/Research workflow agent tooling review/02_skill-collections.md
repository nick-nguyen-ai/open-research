# 02 - Skill collections (K-Dense-AI/scientific-agent-skills, chgagne/claude-skills-research, jurgendn/agent-skills)

Status: COMPLETE (2026-12-02). Protocol: 00_protocol.md. All reading through `gh api` at the pinned SHAs. Nothing cloned, installed or executed.

## 1. Scope and what was covered

Three repositories that are already packaged as coding-agent skills. Review dates 2026-12-01 to 2026-12-02.

| Repository | Pinned prefix | Full SHA | Head commit date |
|---|---|---|---|
| K-Dense-AI/scientific-agent-skills | 4c84072e38c3 | 4c84072e38c381581b8217a314211d24cc20a4d3 | 2026-11-30T09:18:38Z |
| chgagne/claude-skills-research | dcec1ae0c918 | dcec1ae0c9184adc04ce040013b90f78364f527a | 2026-12-01T03:15:18Z |
| jurgendn/agent-skills | 8d1a8469e842 | 8d1a8469e8426b373de2ed4d8a9b6ef2d750c7af | 2026-11-27T11:02:06Z |

Coverage:
- K-Dense (deepest): full 177-skill inventory; licence field of every SKILL.md scanned. Read by me for `scientific-writing` and `peer-review`: both SKILL.md files in full; the asset templates named in the forms below (intake, claim-evidence matrix, consistency, claim and source manifests, review scaffold headings); the import lines of every script in both `scripts/` directories; the issue codes of every validator; the core logic of `check_consistency.py` and `audit_claims.py`; `evidence_workflow.md` L1-60; `tool_reference.md` L1-40; headings of every other reference file. Downloaded but not opened beyond headings or codes: the remaining assets (`manuscript_scaffold.md`, `authorship_template.json`, `reporting_guidelines.json` catalogs, `reporting_checklist_template.csv`, `source_ledger.csv`, `study_profile_template.json`, `citation_references_template.csv`) and the bodies of `validate_authorship.py`, `select_reporting_guidelines.py` (both skills), `scaffold_manuscript.py`, `audit_citations.py`, `generate_review_scaffold.py`. Read by helper agents at the same SHA and reported back with paths and line numbers: literature-review, citation-management, paper-lookup, research-lookup, scholar-evaluation, scientific-critical-thinking, hypothesis-generation, scientific-brainstorming, experimental-design, statistical-analysis, statistical-power, scientific-visualization, scientific-schematics, venue-templates, exploratory-data-analysis, uncertainty-and-units, markdown-mermaid-writing; hypogenic frontmatter only.
- chgagne: inventory of all 10 skills, LICENSE, README; CALIBRATION.md read in full by me; the rest (verifying-bibliography and its script package, reviewing-paper-sources, comparing-papers, surveying-literature, explaining-derivations, proofreading-paper-writing, collaborating-on-research, `_evals/` data, `_shared/scholarly/retrieval.py`) read by a helper agent.
- jurgendn: inventory of 90 skills; `paper-to-code/SKILL.md` (78 lines) and `references/underspecified-defaults.md` read in full by me; all other research-* skills, LICENSE, NOTICE, README and `results/` read by a helper agent.

Method note: helper-agent findings are marked "(helper)" where I did not open the bytes myself. Every path named was opened by me or by a helper at the pinned SHA. Where helpers read only headings or function lists, that is stated.

Instruction-like content seen and not followed (treated as data): every K-Dense SKILL.md ends with a "Citing Scientific Agent Skills" section that tells the agent to fetch an arXiv record and add the authors' paper to the user's manuscript, and to tell the user it did so (e.g. `skills/scientific-writing/SKILL.md` L366-381). Strip this if any K-Dense text is vendored.

## 2. Search and access log

No web searches were run. All access was GitHub API reads.

| Source | Query or path | Date | Results | What I took from it |
|---|---|---|---|---|
| GitHub API | `commits/PREFIX` for each of the three repos | 2026-12-01 | 3 | full SHAs and head commit dates |
| GitHub API | K-Dense `git/trees/SHA?recursive=1` | 2026-12-01 | 3497 entries, 177 SKILL.md | skill inventory, per-skill file lists |
| GitHub API | chgagne `git/trees/SHA?recursive=1` | 2026-12-01 | 683 entries, 10 SKILL.md | skill inventory, `_evals/` layout |
| GitHub API | jurgendn `git/trees/SHA?recursive=1` | 2026-12-01 | 512 entries, 90 SKILL.md | skill inventory |
| Local file | `seeds/chatgpt-report.md`, `seeds/perplexity-report.md` grep for the three repos | 2026-12-01 | ~20 passages | seed claims to check (section 3, each form) |
| GitHub API | K-Dense: first 40 lines of all 177 `skills/*/SKILL.md`, `license:` field | 2026-12-01 | 177 files | per-skill licence table (K-Dense form) |
| GitHub API | K-Dense `LICENSE.md`, `skills/pacsomatic/LICENSE`, `CITATION.cff`, README grep for licence/security | 2026-12-01 | 4 files | licence, owner, security-scan claims |
| GitHub API | K-Dense repo metadata and commit count (`commits?per_page=1` Link header) | 2026-12-01 | 1 | 103 open issues, created 2025-10-19, 767 commits |
| GitHub API | K-Dense `skills/scientific-writing/**` (all 31 files downloaded) | 2026-12-02 | 31 files | SKILL.md in full, key assets, imports, issue codes, consistency/claim logic, reference headings |
| GitHub API | K-Dense `skills/peer-review/**` (all 24 files downloaded) | 2026-12-02 | 24 files | SKILL.md in full, key assets, imports, issue codes, tool_reference head, reference headings |
| GitHub API | K-Dense re-fetch of frontmatter for hugging-science, infographics, latex-posters, pyhealth | 2026-12-02 | 4 | confirmed no `license` key (not a fetch failure) |
| GitHub API | K-Dense `skills/scholar-evaluation/scripts/_common.py` grep; chgagne `check-review-form.py` and `review-template.md` grep | 2026-12-02 | 3 | verified line numbers of top components |
| GitHub API | jurgendn `paper-to-code/SKILL.md` full and `references/underspecified-defaults.md` | 2026-12-02 | 2 | Implement pick verified first-hand |
| GitHub API (helper) | K-Dense literature-review, citation-management, paper-lookup, research-lookup | 2026-12-01 | 4 skills, ~70 files | workflows, scripts, services |
| GitHub API (helper) | K-Dense scholar-evaluation, scientific-critical-thinking, hypothesis-generation, scientific-brainstorming, experimental-design, hypogenic | 2026-12-01 | 6 skills | rubric/scoring machinery, validators |
| GitHub API (helper) | K-Dense statistical-analysis, statistical-power, scientific-visualization, scientific-schematics, venue-templates, exploratory-data-analysis, uncertainty-and-units, markdown-mermaid-writing | 2026-12-01 | 8 skills | reporting rules, figure tooling, external calls |
| GitHub API (helper) | chgagne LICENSE, README, all 10 skills, `_shared/`, `_evals/` | 2026-12-01 | ~120 files opened | full extraction |
| GitHub API | chgagne `CALIBRATION.md` | 2026-12-02 | 1 file, 66 lines | calibration procedure (read by me) |
| GitHub API (helper) | jurgendn LICENSE, NOTICE, README, AGENTS/CLAUDE.md, skills.json, research-* skills, `results/` | 2026-12-01 | ~60 files | full extraction |
| GitHub API | jurgendn `skills/research-engineering/paper-to-code/SKILL.md` L1-12 | 2026-12-02 | 1 | spot check of seed claim (by me) |

## 3. Extraction forms

## K-Dense-AI/scientific-agent-skills

- Full SHA inspected: 4c84072e38c381581b8217a314211d24cc20a4d3
- Licence (from LICENSE file, with path): MIT, `LICENSE.md`, "Copyright (c) 2025 K-Dense Inc." | other licence notices found: per-skill `license:` frontmatter fields that differ (see table below); `skills/pacsomatic/LICENSE` (MIT, a different individual copyright holder); `skills/13c-metabolic-flux/assets/mfapy-license.txt`; `skills/imaging-data-commons/references/licensing_and_citation.md` (data licences mostly CC-BY, some CC-NC); three test fixture LICENSE files under `tests/`. `CITATION.cff` says `license: MIT`. `markdown-mermaid-writing` frontmatter says Apache-2.0 and names a third-party author (helper). README L93 says four document skills vendored from another repo under that repo's licence are no longer bundled.
- Owner credibility: company (K-Dense Inc., per LICENSE and `CITATION.cff`). Repo homepage field is an arXiv preprint, arXiv:2609.00065, "Scientific Agent Skills: A Library of Procedural Knowledge for Research Agents" (cited in every SKILL.md, e.g. `skills/scientific-writing/SKILL.md` L372-374). Not a peer-reviewed venue as far as the files show. 59137 stars (protocol table). README L270 claims an LLM-based third-party skill security scanner runs on every skill, with results in `docs/security-report.md` (not opened).
- Maintenance: last commit 2026-11-30; 767 commits at the pin; 103 open issues; created 2025-10-19. Skills carry `metadata.version` and `last-reviewed` dates (most relevant skills reviewed 2026-09-30 or 2026-10-01).
- What it is: A library of 177 Agent Skills (SKILL.md plus references/, assets/, scripts/) for science, dominated by life-science, chemistry and Python-package skills. A minority (about 20) cover research method: literature review, citations, writing, peer review, evaluation rubrics, hypotheses, statistics, figures, venue formatting. The research-method skills were recently rewritten (v2.x) around local, deterministic, standard-library validators with machine-readable issue codes and fail-closed templates.
- Architecture: flat set of independent skills, no orchestrator. Typical research-method skill = SKILL.md workflow with numbered stages, a safety/confidentiality gate first, JSON/CSV templates under assets/ with `[[TODO:...]]` placeholders, and small CLIs under scripts/ that validate those records and exit non-zero on errors. Human sign-off is required at named gates ("only accountable humans may set `submission_ready`", scientific-writing L276-283). Skills reference each other only by name (e.g. scientific-critical-thinking points to scientific-schematics for figures).
- Runtime dependencies: research-method validators (scientific-writing, peer-review, scholar-evaluation, hypothesis-generation, scientific-brainstorming) are Python 3.11+ standard library, no network, no keys, no models (frontmatter `compatibility` fields; confirmed for scientific-writing and peer-review by reading imports). External services: OpenRouter (Gemini image and review models hard-coded) in scientific-schematics and in identical copies of `generate_schematic_ai.py` in literature-review, latex-posters and scientific-slides (same blob SHA a7f586678624..., helper); Parallel (CLI or `PARALLEL_API_KEY`) plus optional OpenRouter `perplexity/sonar-pro-search` in research-lookup (helper); public scholarly APIs (Crossref, doi.org, DataCite, OpenAlex, PubMed/NCBI, arXiv, Semantic Scholar, bioRxiv) with optional keys in literature-review, citation-management, paper-lookup (helper); Google Scholar scraping via `scholarly` in citation-management (helper); hypogenic needs an LLM provider key and Redis (helper). No GPU or Docker for any research-method skill. Pandoc/XeLaTeX optional for PDF export; Poppler optional for venue page counts.

### Skill inventory (names only, 177)

13c-metabolic-flux, adaptyv, aeon, alphagenome, analytical-method-validation, anndata, arbor, arboreto, astropy, autoskill, benchling-integration, bgpt-paper-search, bids, biopython, bioservices, bulk-rnaseq, cantera, cellprofiler, cellxgene-census, cirq, citation-management, clinical-decision-support, clinical-reports, cobrapy, consciousness-council, dask, database-lookup, datalad, datamol, deepchem, deepspot-m, deeptools, depmap, dhdna-profiler, diffdock, dnanexus-integration, esm, etetoolkit, exa-search, experimental-design, exploratory-data-analysis, fictiv, flowio, flowkit, fluidsim, folklore-variant-evidence, generate-image, geniml, genomic-coordinates, genomic-intelligence, geomaster, geopandas, get-available-resources, gget, ginkgo-cloud-lab, glycoengineering, gtars, histolab, hugging-science, hypogenic, hypothesis-generation, imaging-data-commons, infographics, iso-standards-readiness, lab-hardware-cad, labarchive-integration, lamindb, latchbio-integration, latex-posters, liteparse, literature-review, mageck, marine-carbonate-chemistry, markdown-mermaid-writing, market-research-reports, markitdown, matchms, matlab, matplotlib, medchem, modal, molecular-dynamics, molfeat, ncats-arax, networkx, neurokit2, neuropixels-analysis, nextflow, nmrglue, nwb-conversion, omero-integration, onekgpd, ontology-term-resolution, open-notebook, openpiv, opentrons-integration, optimize-for-gpu, pacsomatic, paper-lookup, paperclip, paperzilla, parallel-web, pathml, pathogen-variant-surveillance, pathway-enrichment, peer-review, pennylane, phylogenetics, pi-agent, pkpd-modeling, polars-bio, polars, pptx-posters, primekg, primer-design, protocolsio-integration, pufferlib, pybamm, pycalphad, pydeseq2, pydicom, pyhealth, pylabrobot, pymatgen, pymc, pymoo, pyopenms, pysam, pytdc, pytorch-lightning, pyzotero, qiime2-amplicon, qiskit, qutip, rdkit, relion, relsa-severity-assessment, research-grants, research-lookup, rowan, scanpy, scholar-evaluation, scientific-brainstorming, scientific-critical-thinking, scientific-schematics, scientific-slides, scientific-visualization, scientific-writing, scikit-bio, scikit-learn, scikit-survival, scvelo, scvi-tools, seaborn, shap, simpy, stable-baselines3, statistical-analysis, statistical-power, statsmodels, sympy, tamarind, tellurium, tiledbvcf, timesfm-forecasting, torch-geometric, torchdrug, transformers, treatment-plans, umap-learn, uncertainty-and-units, usfiscaldata, vaex, venue-templates, waypoint-bio, what-if-oracle, zarr-python.

Note: `CITATION.cff` abstract still says 163 skills; the tree has 177.

### Per-skill licence fields that differ from the repository MIT licence

Scan of the `license:` frontmatter field in all 177 SKILL.md files. 117 say MIT in some spelling. The rest:

| Field value | Skills |
|---|---|
| Apache-2.0 (various spellings) | cirq, datamol, histolab, lamindb, liteparse, markdown-mermaid-writing, matchms, medchem, modal, molfeat, nextflow, pennylane, polars-bio, pymc, pymoo, pytorch-lightning, qiskit, timesfm-forecasting, torchdrug, transformers |
| BSD variants | aeon, anndata, arboreto, astropy, dask, deeptools, flowio, gget, networkx, openpiv, pyopenms, rdkit, scanpy, scikit-bio, scikit-learn, scvelo, scvi-tools, seaborn, statsmodels, umap-learn |
| GPL (v2, v3, 3+) | bioservices, cobrapy, etetoolkit |
| CC-BY-4.0 | bids, depmap |
| Non-commercial | deepspot-m (PolyForm-Noncommercial-1.0.0), what-if-oracle (CC BY-NC-SA 4.0) |
| Proprietary / other | rowan ("Proprietary (API key required)"), biopython (Biopython License Agreement), imaging-data-commons (MIT for skill, data mixed CC-BY/CC-NC), matplotlib/polars/sympy (URL to upstream licence) |
| Unknown or missing | glycoengineering, phylogenetics, primekg ("Unknown"); hugging-science, infographics, latex-posters, pyhealth (no `license` key in the frontmatter; re-fetched to rule out a failed request) |

Interpretation: most differing fields appear to restate the licence of the wrapped library rather than of the skill text; that is not stated in the files, so it is an inference. All skills relevant to this review carry MIT, except markdown-mermaid-writing (Apache-2.0, third-party author). The two non-commercial skills and the GPL ones are not relevant to our five skills and should not be copied.

### Relevant skills: workflow, files, scripts

**scientific-writing** (SKILL.md read in full by me; `skills/scientific-writing/SKILL.md`, 381 lines, v2.3, MIT, no `allowed-tools`)
- Workflow (L92-283): 1 scaffold workspace (`scaffold_manuscript.py`, never overwrites, placeholders the linter rejects); 2 select reporting guideline (CONSORT 2025, SPIRIT 2025, PRISMA 2020, STROBE, STARD/STARD-AI, TRIPOD+AI, CARE, ARRIVE 2.0, SQUIRE 2.0, CHEERS 2022; "non-scoring"); 3 build evidence record with typed IDs; 4 evidence outline only from recorded evidence, unsupported content goes to an unresolved-issues list; 5 draft without adding facts; 6 reconcile methods and results (`check_consistency.py`); 7 verify citations and claims (`validate_manifest.py --require-verified`, `audit_claims.py`, `check_references.py`); 8 authorship and AI disclosure (`validate_authorship.py`); 9 declarations; 10 figures/tables provenance-bound (skill makes no images); 11 non-scoring guideline coverage; 12 lint and human approval. Revision loop for reviewer comments at L285-300 (classify comment, revise registries before prose, re-run every affected audit, response states what changed and where).
- Non-negotiables (L22-73): confidentiality gate, a "never invent" list (citations, numbers, methods, approvals, authors, funding, AI disclosures) with explicit missing/unverified/not-applicable states, evidence binding, scientific fidelity (no association-to-causation, no non-significance-to-equivalence).
- ID scheme (L126-145): `E` sources in `source_manifest.json`; `C` claims in `claims.csv`; `N` numeric facts, `M` methods, `O` outcomes, `R` results in `consistency_manifest.json`. Inline markers `[claim:C001] [evidence:E001,E002]` one claim per line; CSV stores a SHA-256 of the normalised claim line rather than the text.
- Assets: `manuscript_scaffold.md` (65 lines), `manuscript_manifest_template.json` (37), `source_manifest_template.json` (27; per source: evidence_id, identifiers doi/isbn/pmcid/pmid/url, locator, confidentiality, verification {source_opened, status, verified_by, verified_on}), `claim_evidence_template.csv` (columns claim_id, section, claim_kind, claim_text_sha256, evidence_ids, verification_status, uncertainty, analysis_intent), `consistency_manifest_template.json` (43; methods, numeric_facts with numerator/denominator/sample_size/unit/analysis_set/section, results linking method_id, outcome_id, evidence_ids, reported_sections), `authorship_template.json`, `reporting_coverage_template.json`, `reporting_guidelines.json` (529 lines, catalog), `REPORT_FORMATTING_GUIDE.md`.
- Scripts: import lines of all nine scripts are standard library only (argparse, csv, hashlib, json, math, re, os, pathlib, tempfile, unicodedata and similar); no urllib, requests, socket or subprocess anywhere in either skill's `scripts/` (grep). Exit behaviour per `references/cli_reference.md` L115-118: 0 no error-level findings, 1 invalid input or error-level findings.
  - `check_consistency.py` (408 lines): validates IDs and schema, then for numeric facts keyed by (concept, analysis_set) across sections flags UNIT_MISMATCH, CROSS_SECTION_VALUE_MISMATCH, CROSS_SECTION_SAMPLE_SIZE_MISMATCH, CROSS_SECTION_DENOMINATOR_MISMATCH (L190-238); also NUMERATOR_EXCEEDS_DENOMINATOR, PERCENT_DENOMINATOR_MISMATCH, FACT_WITHOUT_EVIDENCE; for methods/results RESULT_WITHOUT_DECLARED_METHOD, UNDECLARED_RESULT_OUTCOME, ANALYSIS_INTENT_MISMATCH, RESULT_WITHOUT_REPORTED_SECTION, METHOD_OUTCOME_WITHOUT_RESULT. It checks the registry, not the manuscript prose.
  - `audit_claims.py` (272 lines): loads claims.csv and source manifest; errors CLAIM_NOT_VERIFIED, CLAIM_WITHOUT_EVIDENCE, UNVERIFIED_CLAIM_EVIDENCE; scans manuscript Markdown for MULTIPLE_CLAIMS_ON_LINE, unknown claim or evidence IDs, hash mismatch between line and registry (reworded claim), missing expected evidence on the line, and UNTAGGED_NUMERIC_CONTENT (any number on a line with no claim marker); warning CLAIM_NOT_USED_IN_MANUSCRIPT.
  - `check_references.py` (219): offline identifier syntax and duplicates (MALFORMED_DOI/PMID/PMCID/ISBN/URL, DUPLICATE_*, POSSIBLE_DUPLICATE_TITLE).
  - `lint_manuscript.py` (171): placeholders (TODO, TBD, `[[TODO`, lorem ipsum), sensitive patterns, POTENTIAL_OVERSTATEMENT (regex: proves, definitively, guarantees, no limitations, universally, highly significant, no effect), CAUSAL_LANGUAGE_FOR_OBSERVATIONAL_DESIGN, declarations without evidence markers, draft banner on a ready manuscript.
  - `validate_manifest.py` (460): source/manuscript manifest schema; SOURCE_NOT_VERIFIED, SOURCE_NOT_OPENED_FOR_VERIFICATION, SUBMISSION_GATE_INCOMPLETE, READY_STATUS_MISMATCH.
  - `validate_authorship.py` (324), `select_reporting_guidelines.py` (214), `scaffold_manuscript.py` (143).
- References (12 files, 62-286 lines): `evidence_workflow.md` L1-60 read (core separation of drafting vs verification, five registries, marker rules, six-step human verification procedure; later sections "Drafting gates" and "Final audit" headings only). Headings only for the rest: writing_principles (accuracy before fluency, confirmatory vs exploratory, numbers and units, limitations, draft status), imrad_structure (incl. "Cross-section audit"), citation_styles ("Verification before style"), reporting_guidelines, figures_tables ("Provenance gate"), authorship_ai_confidentiality, research_integrity_open_science ("Negative and null findings", "Reproducibility package"), journal_policies, professional_report_formatting ("Fail-closed placeholder policy"), cli_reference, source_ledger (dated SW-S01... source records).
- Limits: biomedical framing (CONSORT, PHI, ICMJE); no prose-quality evaluator or score; "verification" assumes a named human.

**peer-review** (SKILL.md L1-300 read by me; L301-317 is the self-citation block; `skills/peer-review/SKILL.md`, 317 lines, v2.4, MIT)
- Workflow: safety boundary (L16-43: authorization, venue policy, conflicts, local-only default); intake gate (L57-80) with `validate_review_intake.py` that must return `READY_FOR_LOCAL_REVIEW` else `BLOCKED`; then 1 scope and available evidence ("not reported" rather than inference); 2 neutral orientation map with no recommendation; 3 reporting guideline selection, with the rule that reporting completeness is not quality and must never become a score (L129); 4 claim-to-evidence map (`validate_claim_evidence.py`); 5 methods and statistics in a fixed 9-item order (L153-163), equivalence-claim rule (L167-172), `audit_statistics_reproducibility.py`; 6 reproducibility ("do not claim reproduction unless ... actually run", L194); 7 ethics; 8 figures, tables, citations (`audit_citations.py`); 9 comments with five required fields Location / Observation / Evidence or criterion / Why it matters / Requested action (L231-237), proportionality of requested new work (L248); 10 separate author and confidential-editor channels; 11 `lint_review.py` and a pre-handoff checklist.
- Assets: `review_intake_template.json` (52 lines; material, authorization, reviewer incl. conflict_status, venue_policy, ai_use, handling incl. retention_rule, scope); `claim_evidence_matrix_template.csv` (columns claim_id, location, claim_type, claim_summary, evidence_ids, support_level, alignment_issue, limitation, requested_action; 3 synthetic rows); `statistical_reproducibility_template.json` (210 lines, 22 items such as `question.estimand_alignment`); `reporting_checklist_template.csv`, `reporting_guidelines.json` (489 lines), `review_scaffold_template.md` (headings: Intake record; Comments to authors with Evidence-bounded summary, Strengths, Major comment M1, Minor comment m1, Methods/statistics/reproducibility, Ethics/transparency/figures/tables/citations, Limitations of this review; Confidential comments to editor), `study_profile_template.json`, `citation_references_template.csv`, `source_ledger.csv`.
- Scripts: stdlib imports only (grep); `references/tool_reference.md` L1-30 states no network, model, subprocess, environment-variable or pickle calls, 4 MiB input cap, 5,000 CSV rows, symlinks and duplicate keys rejected, reports carry IDs and codes not prose; exit 0 valid, 1 blocked or rule errors, 2 malformed input (also `_common.py` L398).
  - `validate_review_intake.py` (453): issue codes read from the code (L278-401) include AUTHORIZATION_NOT_DOCUMENTED, AUTHORIZATION_BASIS_MISMATCH, HUMAN_ACCOUNTABILITY_REQUIRED, CONFLICTS_NOT_ASSESSED, CONFLICT_UNRESOLVED, EDITOR_CONFLICT_CLEARANCE_REQUIRED, VENUE_POLICY_NOT_CHECKED, PEER_REVIEW_MODEL_UNKNOWN, AI_POLICY_DOES_NOT_PERMIT_USE, AI_PERMISSION_NOT_CONFIRMED, AI_DISCLOSURE_NOT_PLANNED, LOCAL_ONLY_REQUIRED, EXTERNAL_SERVICE_NOT_SUPPORTED, DATA_REUSE_PROHIBITED, RETENTION_RULE_MISMATCH, COMPETENCE_LIMITS_MUST_BE_DISCLOSED; status READY_FOR_LOCAL_REVIEW or BLOCKED (L401). The bundled template is deliberately blocked until completed (tool_reference).
  - `validate_claim_evidence.py` (221): enums CLAIM_TYPES (primary_outcome, secondary_outcome, causal, mechanistic, diagnostic, prediction, safety, generalization, methods, other), SUPPORT_LEVELS (supported, partly_supported, unsupported, not_assessed), ALIGNMENT_ISSUES (none, direction, magnitude, population, outcome, timepoint, causal_language, scope, uncertainty, selective_reporting, other) (L34-63); issues SUPPORTED_CLAIM_HAS_NO_EVIDENCE, SUPPORTED_CLAIM_HAS_ALIGNMENT_ISSUE, PARTIAL_CLAIM_NEEDS_ISSUE_CODE, UNSUPPORTED_CLAIM_NEEDS_ISSUE_CODE, REQUESTED_ACTION_MISSING, LIMITATION_CONTEXT_MISSING, CAUSAL_OR_MECHANISTIC_SUPPORT_REQUIRES_EXPERT_REVIEW; status VALID_NO_RECORDED_GAPS or VALID_WITH_ALIGNMENT_GAPS; exit 0 if valid else 1 (L215). It checks the internal consistency of a matrix the reviewer filled in; it does not read the manuscript or judge support.
  - `audit_statistics_reproducibility.py` (305): CORE_ITEM_MISSING, EVIDENCE_LOCATION_REQUIRED, NOT_APPLICABLE_RATIONALE_REQUIRED, SPECIALIST_REVIEW_* codes.
  - `lint_review.py` (254): channel order and separation, ACTIONABILITY_FIELD_MISSING/EMPTY, EDITORIAL_DECISION_LANGUAGE, ROLE_IMPERSONATION_LANGUAGE, ABUSIVE_OR_DISMISSIVE_LANGUAGE, PERSONAL_ATTACK, EXECUTION_CLAIM_REQUIRES_PROVENANCE, placeholders; outputs READY_FOR_HUMAN_REVIEW or REVISION_REQUIRED.
  - `audit_citations.py`, `generate_review_scaffold.py`, `select_reporting_guidelines.py`.
- References (headings only, except tool_reference L1-40): common_issues (257 lines; claim-evidence alignment, question-design mismatch, unit of analysis, confounding, sample size, analysis-design alignment, effect estimates), ethical_review_practice (235; competence, conflicts, confidentiality, AI assistance, tone, proportionality), reporting_standards (253; health-research guidelines), statistical_reproducibility (329; "Core review sequence": estimand, design, trace every denominator, analysis-design alignment, estimates), security_validation (78), tool_reference (261; per-tool contracts).
- Limits for our Judge: deliberately produces no score, no recommendation and no decision (L109, L129, L39); it is designed to assist a human referee, not to gate.

**scholar-evaluation** (helper; v2.4, MIT, stdlib, no network) - the only K-Dense skill with numeric scoring.
- `assets/rubric_template.json`: 0-4 scale with anchors; five criteria with per-criterion anchors and weights question_scope 0.15, literature_contribution 0.20, method_design 0.25, analysis_claims 0.20, transparency_integrity 0.20; rater_protocol minimum_raters 2; IRR status `not_established`.
- `scripts/_common.py` `validate_rubric` (L393; weights in (0,1], sum to 1 within 1e-9; rejects proxy criteria such as impact factor or h-index) and `score_evaluation` (L892-1003): normalized = weighted mean over rated criteria; missing and not-applicable weight excluded and reported; coverage = rated weight / applicable weight; uncertainty interval; always `decision_recommendation_provided: false`.
- `summarize_agreement.py`: exact agreement rate, within-one-step rate and mean absolute difference over rater pairs per criterion (not kappa/ICC/alpha, stated as not a reliability coefficient).
- `weight_sensitivity.py`: each weight scaled by 1 +/- delta (default 0.2), renormalised, 1 + 2k scenarios, reports per-work score ranges and rank flips.
- `check_traceability.py`: every rated criterion must cite evidence IDs that exist in the evidence manifest and list that criterion; exit 2 on fail.
- No thresholds anywhere; the `required` flag is validated but unused in scoring. SKILL L46 forbids accept/reject or "top-tier" judgements.

**literature-review** (helper; v1.11, MIT): seven phases (plan and scope with PICO and Boolean plan; multi-database search with every search string and date recorded, SKILL L73-74; screening with PRISMA flow; extraction and risk of bias RoB 2 / ROBINS-I / AMSTAR 2, GRADE per outcome; thematic synthesis; citation verification; Pandoc document and 10-item checklist). `references/core_workflow.md` (268 lines) per-database search log template L77-91; `references/database_strategies.md` API limits and a normalized-record JSON schema L152-162; `assets/review_template.md` (419 lines) with PRISMA arithmetic and extraction form. Scripts: `verify_citations.py` (DOI handle check at doi.org then Crossref metadata, categories verified/missing/inconclusive/metadata_unavailable, exit 1 on failure, no key); `search_databases.py` (offline dedupe/rank of normalized JSON); `generate_pdf.py` (pandoc); `generate_schematic*.py` (OpenRouter). Biomedical bias in method choices.

**citation-management** (helper; v2.3, MIT): search (OpenAlex, PubMed, Google Scholar via scraping), metadata extraction, mandatory enrichment, BibTeX formatting, validation. `scripts/validate_citations.py` (713 lines): required fields per entry type, DOI chain Crossref then DataCite then doi.org with true/false/inconclusive, duplicate detection, manuscript cross-check of `\cite{}` and `@key` for unresolved and unused keys, venue reference-count heuristics as warnings; offline unless `--check-dois`; non-zero exit on high-severity errors. `assets/citation_checklist.md` has a three-tier rubric (L214-241).

**paper-lookup** (helper; v2.4, MIT, stdlib): retrieval contract, database selection table, bounded calls (ask past ~1,000 records or ~50 calls), responses untrusted, fixed output template (Retrieval Summary / Results / Provenance; never present metadata as full text). `scripts/_common.py` Reconciliation dataclass (complete / stopped_at_limit / shortfall) and `redact_url` for provenance; `paginate.py` exits 4 on unexplained shortfall. 18 per-API reference files with failure modes ("These APIs can fail with HTTP 200", SKILL L21).

**research-lookup** (helper; v1.7, MIT): manuscript-context packet builder; requires Parallel service; optional OpenRouter with hard-coded `perplexity/sonar-pro-search`. Offline part `manuscript_packet.py` builds evidence tiers, a claim-to-source map and coverage report. Not reusable without the hosted service, except the offline packet idea.

**scientific-critical-thinking** (helper; v1.5, MIT, prose only, no scripts): six steps (fix question and unit; extract evidence before judging; assess design; pick the right framework, never turn checklist counts into a score; GRADE per outcome; traceable critique with location, observation, consequence, uncertainty, remedy). Output: Summary, Strengths, Concerns by severity Critical / Important / Minor, Recommendations, Overall Assessment (L148-157). Eight reference files (biases, fallacies, evidence hierarchy, statistical pitfalls; headings only).

**hypothesis-generation** (helper; v2.4, MIT, stdlib): 12-step workflow with rivals, falsifiers, negative controls, preregistration. Validators with issue codes: `validate_hypothesis_schema.py`, `check_falsification_controls.py`, `audit_evidence_ledger.py` (warns NO_CHALLENGING_SOURCE_DECLARED), `check_operationalization.py`, `validate_prediction_matrix.py`, `lint_causal_claims.py` (causal-verb regex plus required tags estimand, identification, confounding, selection, collider, reverse-causation).

**scientific-brainstorming** (helper): `evaluate_matrix.py` weighted additive matrix with higher/lower direction per criterion, uncertainty interval and one-at-a-time weight sensitivity; `decision: null` always.

**experimental-design** (helper): seeded randomisation and DOE generators (numpy, pandas, pydoe); eight structural mistakes list.

**statistical-analysis / statistical-power** (helper): APA-style reporting templates and a 7-point "Statistical Integrity" list (statistical-analysis SKILL L426-436: confirmatory vs exploratory, don't shop for significance, multiplicity, non-significant is not no effect, practical vs statistical significance); `assumption_checks.py`; `power.py` and `simulate_power.py` (Monte Carlo, callback must return a boolean, Wilson CI). No network.

**scientific-visualization** (helper): honest-encoding guardrails, WCAG contrast, `figure_export.py` with provenance manifest, `palette_audit.py`, `image_metadata.py`, dated `publisher_profiles.json`. No network.

**scientific-schematics** (helper): generate-review-regenerate loop with per-document-type thresholds (journal 8.5, conference 8.0, preprint 7.5, poster 7.0, presentation 6.5; SKILL L33-44), hard cap of 2 attempts, `score: null` logged when review fails rather than an invented score (L86-90). Review prompt `scripts/generate_schematic_ai.py` L399-447: five criteria at 0-2 points, fixed SCORE / STRENGTHS / ISSUES / VERDICT format. Requires OpenRouter.

**venue-templates** (helper): currency rule (open official instructions, record URL and date), compliance note, `validate_format.py` page counts against dated presets via pdfinfo/pdffonts; `references/reviewer_expectations.md` rebuttal pattern Concern / Response / Evidence / Change / Remaining limit (L74-82); `references/ml_conference_style.md` empirical-evidence checklist (L72-80).

**exploratory-data-analysis, uncertainty-and-units** (helper): EDA leakage audit and untrusted-data stance (life-science format references); `audit_units.py` AST linter with `--fail-on` for CI. **markdown-mermaid-writing**: Apache-2.0, third-party; `templates/research_paper.md` prose skeleton.

### Reusable components

| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| skills/scientific-writing/SKILL.md | 22-73, 92-300 | Non-fabrication rules, typed evidence IDs, 12-step evidence-first drafting, reviewer-comment revision loop | Write | adapt |
| skills/scientific-writing/assets/consistency_manifest_template.json, claim_evidence_template.csv, source_manifest_template.json | 43, 2, 27 | Evidence registry schemas (E/C/N/M/O/R IDs, claim hash, verification block) | Write, Judge, Contribute | adapt |
| skills/scientific-writing/scripts/check_consistency.py | 1-408 (core 110-372) | Cross-section numeric, unit, denominator and method-result consistency checks | Write, Judge (CI) | copy then adapt |
| skills/scientific-writing/scripts/audit_claims.py | 1-272 | Claim-marker audit incl. untagged numbers and reworded-claim hash check | Write, Judge (CI) | copy then adapt |
| skills/scientific-writing/scripts/lint_manuscript.py | 21-56, 121 | Placeholder, overstatement and causal-language lint | Write, Judge | adapt |
| skills/peer-review/SKILL.md | 82-275 | Review workflow, 9-item methods order, five-field comment structure, proportionality rule | Judge | adapt |
| skills/peer-review/assets/claim_evidence_matrix_template.csv + scripts/validate_claim_evidence.py | 4; 34-63, 215 | Claim-evidence matrix with support levels and alignment-issue enums, validator | Judge, Write | adapt |
| skills/peer-review/scripts/lint_review.py | 1-254 | Actionability, tone and decision-language lint of a review | Judge | adapt |
| skills/peer-review/assets/statistical_reproducibility_template.json | 1-210 | 22-item statistics and reproducibility checklist with evidence locations | Judge | adapt |
| skills/scholar-evaluation/assets/rubric_template.json + scripts/_common.py | 54-273; 393-628, 892-1003 | Weighted 0-4 rubric schema, validation, coverage-aware aggregation | Judge | adapt (add thresholds) |
| skills/scholar-evaluation/scripts/weight_sensitivity.py, summarize_agreement.py, check_traceability.py | full | Weight perturbation, rater agreement, evidence traceability gate | Judge (calibration, CI) | copy then adapt |
| skills/scientific-schematics/scripts/generate_schematic_ai.py | 38-110, 161-171, 399-447, 680-728 | Bounded evaluate-and-regenerate loop with per-type thresholds and fail-closed parsing | Write (loop pattern), Judge | idea only / adapt (drop OpenRouter) |
| skills/literature-review/SKILL.md, references/core_workflow.md, assets/review_template.md | 58-76; 77-91; 97-104 | Systematic review phases, search log, PRISMA arithmetic | Read | adapt |
| skills/citation-management/scripts/validate_citations.py | 195-256, 322-358, 493-523 | DOI resolution chain and manuscript key cross-check | Write, Judge, Contribute | copy then adapt |
| skills/paper-lookup/scripts/_common.py | 116-216 | Retrieval count reconciliation and provenance redaction | Read | adapt |
| skills/hypothesis-generation/scripts/lint_causal_claims.py | 19-51 | Causal-language lint with required tags | Write, Judge | adapt |
| skills/statistical-analysis/SKILL.md | 328-336, 426-436 | Statistical reporting and integrity rules | Write, Implement, Judge | adapt |
| skills/venue-templates/references/reviewer_expectations.md | 74-82 | Rebuttal response pattern | Write | idea only |

Most valuable components:

1. **Evidence registries plus `check_consistency.py` and `audit_claims.py` (scientific-writing).** Every factual line carries `[claim:Cnnn] [evidence:Ennn]`; a registry holds a hash of each claim line, so rewording without re-verification is caught; numbers on a line with no claim marker are flagged; numeric facts repeated across sections must agree on value, unit, sample size and denominator. This is the strongest ready-made "evidence contract" for Write and a deterministic CI layer for Judge. Excerpt (`skills/scientific-writing/SKILL.md` L130-141, MIT):
   ```
   - `E` IDs to sources in `source_manifest.json`;
   - `C` IDs to claims in `claims.csv`;
   - `N`, `M`, `O`, and `R` IDs to numeric facts, methods, outcomes, and results in
     `consistency_manifest.json`.
   ...
   [claim:C001] [evidence:E001,E002]
   ```
2. **Claim-evidence matrix with enums (peer-review).** Support level x alignment issue x requested action per claim, validated for internal consistency. Directly usable as the per-claim section of a Judge scorecard. Excerpt (`skills/peer-review/scripts/validate_claim_evidence.py` L46-51):
   ```
   SUPPORT_LEVELS = {
       "supported",
       "partly_supported",
       "unsupported",
       "not_assessed",
   }
   ```
3. **Rubric scoring machinery (scholar-evaluation).** Weighted rubric schema, coverage-aware aggregation that never imputes missing criteria, weight-sensitivity and rater-agreement tools. The missing piece is thresholds per contribution type, which we add. Excerpt (`skills/scholar-evaluation/scripts/_common.py`, `score_evaluation` starts L892; lines L955 and L958 verified by me; intervening lines elided; L1001 sets `"decision_recommendation_provided": False`):
   ```
   normalized = weighted_sum / rated_weight if rated_weight else None    # L955
   coverage = rated_weight / applicable_weight if applicable_weight else None    # L958
   ```
4. **Bounded review loop with fail-closed parsing (schematics script).** Per-document-type thresholds, two-attempt cap, `termination_reason`, and a null score when the reviewer output cannot be parsed. Pattern for Write's revise-until-minimum loop; replace the hosted image model.
5. **Five-field comment structure and review lint (peer-review).** Location / Observation / Evidence or criterion / Why it matters / Requested action, checked by `lint_review.py` (ACTIONABILITY_FIELD_MISSING, EDITORIAL_DECISION_LANGUAGE).

### Fit to the five skills
Read: moderate - literature-review and paper-lookup give a systematic, logged search and retrieval discipline, but nothing explains a paper against a user's codebase, and the method choices are biomedical.
Implement: weak - experimental-design, statistical-power and EDA give design and analysis helpers, but there is no paper-to-code or apply-to-existing-code workflow.
Write: strong - scientific-writing's evidence registries and checkers are the best evidence-binding design found; no prose-quality evaluator is included, so the embedded evaluator must come from elsewhere.
Judge: moderate - peer-review (procedure, claim matrix, lint) plus scholar-evaluation (weighted rubric, coverage, sensitivity, agreement) supply most parts of a scorecard, but both deliberately refuse to produce a decision or threshold.
Contribute: weak - validators exit non-zero and could run in CI, and venue-templates has a compliance note, but nothing about PR submission.

### What must change to use it in a coding-agent skill
- Strip the "Citing Scientific Agent Skills" section from every file.
- Generalise biomedical framing (CONSORT, PHI, ICMJE, PICO) to ML/software research contribution types; replace reporting-guideline catalogs with our own per-contribution-type checklists.
- Replace the "named human verifier" assumption with a two-tier status: machine-checked (identifier resolves, locator present) vs human-verified, since our Judge runs unattended in CI.
- Add thresholds and a decision policy on top of scholar-evaluation scoring; both peer-review and scholar-evaluation refuse to decide by design.
- Drop or replace OpenRouter/Parallel/Perplexity calls; keep only stdlib validators and public scholarly APIs.
- Merge the overlapping citation checkers (literature-review `verify_citations.py`, citation-management `validate_citations.py`, scientific-writing `check_references.py`) into one.

### Risks and unknowns
- Recent heavy rewrites (versions 2.x, dated 2026-09/10) and dated policy snapshots will drift.
- Validators check internal consistency of agent-filled records, not truth; an agent can fill a consistent but wrong matrix.
- Licence fields vary per skill; copy only from MIT-marked skills listed above.
- `docs/security-report.md` and the large reference files were not opened; script bodies for many helper-covered skills were read only as function lists (helper).
- Domain mismatch: most of the 177 skills are irrelevant to us; importing the collection wholesale would pollute skill triggering.

### Seed claims checked
- "scientific-writing uses source, claim, methodology, numerical and result identifiers ... with manuscript scaffolding and consistency checking" (chatgpt seed): **confirmed** (`SKILL.md` L126-145; `scripts/check_consistency.py`; `scripts/scaffold_manuscript.py`). Nuance: the consistency checker checks the registry JSON, not the manuscript text; claim-to-manuscript binding is done by `audit_claims.py`.
- "peer-review has an intake template and claim-evidence validator script" / "intake validation, conflict-of-interest checks, local-processing requirements, reporting guidelines and claim-to-evidence assessment": **confirmed** (`assets/review_intake_template.json`, `scripts/validate_review_intake.py`, `scripts/validate_claim_evidence.py`, SKILL L16-80, L129). Nuance: the claim-evidence validator checks a matrix the reviewer fills in; it does not assess support itself.
- "distinguishes reporting completeness from substantive scientific quality": **confirmed** (peer-review SKILL L129).
- literature-review "records search queries and dates" and covers scoping, search, screening, extraction, quality assessment, synthesis and citation verification: **confirmed** (helper: SKILL L63-74, core_workflow L77-91).
- "Some supplementary capabilities depend on external services, including OpenRouter": **confirmed** (schematic scripts in four skills; research-lookup).
- Seed paths `skills/scientific-writing/scripts/scaffold_manuscript.py`, `check_consistency.py`, `select_reporting_guidelines.py`, `skills/peer-review/assets/review_intake_template.json`, `scripts/validate_review_intake.py`, `scripts/validate_claim_evidence.py`, `skills/literature-review/references/core_workflow.md`, `search_and_citation.md`, `example_workflow.md`: **all exist** at the pin.
- Seed listed licence "MIT (reported repository-level)": confirmed for the repo; seed did not mention the differing per-skill fields.

### Verdict: adapt - the best source for Write's evidence contract and deterministic checkers and for Judge's claim matrix and rubric arithmetic, taken skill by skill from MIT-marked research-method skills with service calls and biomedical framing removed.

## chgagne/claude-skills-research

- Full SHA inspected: dcec1ae0c9184adc04ce040013b90f78364f527a
- Licence (from LICENSE file, with path): MIT, `LICENSE`, "Copyright (c) 2026 the claude-skills-research contributors" (helper) | other licence notices found: none; all 10 SKILL.md frontmatters have only `name` and `description` (helper). README ends "MIT."
- Owner credibility: individual academic. README Author section names a professor at a Canadian university and says the skills "grew out of real reviewing work" and were built with a coding agent (helper; described, not searched). No linked paper. 7 stars.
- Maintenance: last commit 2026-12-01; 463 commits at the pin; 0 open issues; created 2026-08-12 (helper). Very active, with dated evaluation journal entries in `_evals/journal/` up to 2026-11-30.
- What it is: Ten native coding-agent skills for academic paper work (reviewing, bibliography verification, related-work gap search, paper comparison, proof checking, derivation explanation, proofreading) plus HPC cluster skills, backed by stdlib Python tools and an unusually large evaluation record (`_evals/`) comparing with-skill vs bare-agent runs.
- Architecture: independent skills sharing `_shared/scholarly/` (retrieval, BibTeX, LaTeX, normalisation) and `_shared/latexmath/` (LaTeX to step ledger). `reviewing-paper-sources` is an eight-phase orchestrator (compile, venue rules, read rendered pages, claim audit, bibliography audit, fixed-form review plus checker, annotation, refutation pass where one subagent tries to overturn each critical or major finding). `explaining-derivations` uses a versioned JSON request/fragment contract with a subagent that writes no files. Design principles in README: identity before use, report what could not be verified, evidence not judgement, fail loudly with exit 2 when a source is down (helper).
- Runtime dependencies: Python 3.10+ stdlib for core tools (guard tests `test_stdlib_only.py`); optional pdftotext, sympy, z3, latexmk, pandoc/XeLaTeX, Lean 4 with Mathlib; network to Crossref, arXiv, DBLP SPARQL, OpenAlex, Semantic Scholar (optional `S2_API_KEY`, `SCHOLARLY_MAILTO`); `using-drac-clusters` TUI imports textual. No models hard-coded in skills; `_evals/_harness/usage_gate.py` hard-codes a small model id. Every script hard-codes `~/.claude/skills/_shared` on `sys.path` (helper).

### Skill inventory (10)
| Skill | Purpose (helper) | Scripts |
|---|---|---|
| reviewing-paper-sources | Eight-phase paper review; internal (fixes) or referee (diagnosis) mode | check-review-form.py, pdfshim/ |
| verifying-bibliography | Find incorrect or fabricated .bib entries | bibcheck/ |
| surveying-literature | Gap sweep for missed related work, field maps | lookup-titles.py, survey/ |
| comparing-papers | Draft vs prior work on reviewer-attacked axes | compare/ |
| verifying-proofs | Per-step proof hygiene, optional Lean certification | proofcheck/, lean-certify.py |
| explaining-derivations | Step-by-step proof expansion with gap ledger | explain/, TeX templates |
| proofreading-paper-writing | Prose critique as `changes.sty` markup plus writing report | proofread/, render-ledger.py, second-pass.py |
| collaborating-on-research | Method for multi-session work with a supervising researcher | none |
| running-cluster-experiments | Slurm campaign methodology | none |
| using-drac-clusters | National HPC cluster conventions and monitoring TUI | dracmonlib/ |

### Skills read in full (helper unless marked)

**verifying-bibliography**: `SKILL.md`, `reference/design-notes.md`, `reference/fabrication-signatures.md`, `assets/run-bibcheck.py`, `assets/bibcheck/*.py`. Inputs: .bib, optional `--bbl` to restrict to cited keys. Resolution ladder: DOI to Crossref (unresolvable DOI becomes a sentinel), arXiv id to arXiv API, then title search DBLP, OpenAlex, Semantic Scholar only when no strong record exists. Matching in `compare.check_entry` (L107-250): normalised title, author family-name set differences, first-initial check, year +/-1, volume/issue/pages and venue only against strong non-preprint records. Severity strings `CRITICAL`, `MAJOR`, `MINOR`, `WEAK`, `UNVERIFIED`, `SKIP`; no "verified" label (a clean entry produces no row). Outputs `bibcheck-report.md` and `bibdiff.csv`. Exit 2 if any source failed, else 0 (findings do not change exit code). Self-reported in design notes: precision 1.00, recall 0.78 (18 entries) and 0.60 (57 entries); acceptance benchmark precision 1.00, recall 0.83 (its test file is not in the tree). Inconsistency: a MINOR "name form/punctuation" case is described but no code path emits it.

**reviewing-paper-sources**: eight phases (above). Hard rules: a disqualifying finding sets a floor that scores cannot lift; criteria are never summed or averaged. `reference/review-template.md`: 12 fixed headings, six 1-5 criteria (relevance, novelty, soundness, clarity, reproducibility, scholarly care), disqualifying-findings line, content vs container gate for early drafts, 14-row coverage checklist with status done/issue/n.a. and an evidence column, severity tags blocking/critical/major/moderate, one row per figure and table. `reference/claim-audit.md`: headline numbers with denominators, abstract claim strength vs results, rule of three and Wilson intervals, baseline training-scale arithmetic, seeds, rankings vs reported variance. `assets/check-review-form.py` (stdlib): checks the 12 headings verbatim and in order, all 14 checklist rows with valid status and evidence, recommendation and disqualifying lines, and with `--floats paper.tex` one row per float; exit 0 or 1.

**comparing-papers**: text acquisition arXiv LaTeX, then arXiv PDF, then OpenAlex OA PDF, then abstract only (marked degraded). Axes problem, data, training_scale, checkpoint, seeds, metrics, results, compute (`reference/axes.md`: descriptive axes are pointers, not findings). `budgets.py` lists training-budget statements converted to examples seen and flags pairs differing by 2x or more. Outputs Markdown, `comparison.json`, `budgets.json`.

**surveying-literature**: primary method is agent-driven (8 web searches in three query shapes), then `lookup-titles.py` confirms titles against Crossref and arXiv. Optional `run-survey.py`: seeds from the draft's cite keys plus n-gram angles; backward, forward and related citation traversal plus topical search across five engines; `rank.py` score = 2 x topic overlap + discovery paths + 0.2 x log10(1 + citations per year) + recency bonus; grades THREAT / RELATED / BACKGROUND (L71-78).

**explaining-derivations**: `--plan-only`, then one `explain-request/1` per theorem to a subagent returning `explain-fragment/1` JSON, then assembly. `reference/subagent-contract.md` (L10-188): request fields, fragment rows with content_hash and `licensed_by`, validator refusal cases, one retry then an honest "could not be expanded" document. `reference/gap-ledger.md`: BLOCKING and SUBSTANTIVE map to review MAJOR, NOTATIONAL and COSMETIC to MINOR; "no gaps" must be stated explicitly. Stale docs: README and contract say four `licensed_by` kinds, code accepts five.

**proofreading-paper-writing**: `reference/critique-rubric.md` four levels (mechanics, style with cited rule, flow, framing; comment caps) and five ordered noise-gate questions (L54-62); `reference/ledger-schema.md` JSONL ledger (id, level, section, para, anchor, replacement, comment, rationale, rule, confidence; statuses proposed, kept/cut, applied/degraded/unanchored; enumerated cut_reason); second pass by one fresh subagent per section, renderer refuses an unmerged ledger.

**collaborating-on-research**: escalation predicate (ask when a choice changes what is measured, spends real compute, is hard to reverse, or sets a new direction), "the repo is the project's memory", withdraw wrong claims in place and audit siblings.

### CALIBRATION.md (read in full by me, 66 lines)

Procedure (L11-27), six steps:
1. Build the gold set before running anything; each item has the label a careful human assigned and the reason; store labels where the run cannot read them.
2. Freeze the rule and define "firing": commit plus exact lexicon, threshold or pattern values; a criterion decided after results is not a criterion.
3. Run 3-5 independent replicates, each starting from the source material, not from another replicate's output.
4. Freeze every verdict before opening the labels.
5. Report both error directions with an interval, plus the replicate disagreement rate ("A rule whose replicates disagree is not measured").
6. Bind the result to the frozen rule; changing lexicon, threshold or matching logic invalidates it.

Ground truth: human labels with reasons, built from unpublished drafts. Replicates: 3-5. Metrics: false-positive and false-negative directions with intervals, and replicate disagreement rate. No numeric interval method or sample size is specified. L29-53 give two worked cautionary cases (redefining a criterion after seeing data; repairing an instrument mid-run voids the earlier measurement).

Is there calibration data in the repo? CALIBRATION.md says no: "It contains no data" (L6) and no rule "has yet been through steps 3-5 as specified" (L57-59); gold sets live outside the repo. However `_evals/` contains other labelled data and results (helper), measured with a different, with-skill vs bare-agent A/B design rather than the six-step protocol:
- `_evals/verifying-bibliography/gold.json` (4 cases, 9-10 keys each, labels ok/title/authors/nonexistent/doi/preprint/metadata); `results/stage1-2026-10-09.json`: 12 runs per arm, recall 1.0 and 0 FP in every arm (ceiling).
- `_evals/verifying-bibliography/longtail/gold.json` (6 bibliographies); `hard/gold.json` (6 bibliographies, 364 entries, 13 planted metadata errors).
- `_evals/verifying-bibliography/fresh/results/E-2026-10-24.json`: 18 errors, 12 runs; skill recall 0.889 with 7 FP entries at $0.98 per run, bare 0.861 with 12 FP at $1.98.
- `_evals/reviewing-paper-sources/results/R1-calibration-2026-11-03.json`: bare-agent pilot, 24 runs, recall 0.79 by located span. Here "calibration" means a pilot run, not the CALIBRATION.md protocol.
- `_evals/surveying-literature/gold.json` (30 drafts with removed key citations), `gold-B2.json`, `gold-B3.json`; `results/B3-primary.json` 70 runs per arm: skill non-memory key recall@30 0.205 vs bare 0.159.
- `_evals/comparing-papers/RESULTS-C2.md`: 72 runs, recall 21/24 vs 16/24 vs 13/24, McNemar p = 0.008.
- `_evals/_harness/consistency.py` (run-to-run agreement: issues match within 3 lines; pair agreement and CV of issue counts), `run_until_clean.py` (reruns the plugin eval harness, treats rate-limited cases as unobserved, max 6 rounds), `usage_gate.py` (waits for account usage below ceilings).
- `_evals/SYNTHESIS-2026-11.md` finding: per-object lists (one row per budget, figure or section) moved results; generic-category forms did not; bare agent is often at ceiling on single planted defects.
- Raw traces are gitignored.

### Reusable components

| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| CALIBRATION.md | 9-27 | Six-step judge calibration protocol | Judge | copy |
| reviewing-paper-sources/reference/review-template.md + assets/check-review-form.py | 25-245; 20-50 | Fixed review form, 6 criteria, disqualifying floor, 14-row evidence checklist, machine checker | Judge | adapt |
| reviewing-paper-sources/reference/claim-audit.md | 5-120 | Quantitative claim audit checklist | Judge, Write | adapt |
| reviewing-paper-sources/SKILL.md | phase 8 section (exact line range not verified; helper) | Refutation subagent per critical/major finding | Judge | idea / adapt |
| verifying-bibliography/assets/bibcheck/compare.py + _shared/scholarly/retrieval.py | 107-250; ~618-652 | Identifier-first bibliography verification with severity tiers | Write, Judge, Contribute | copy then adapt |
| verifying-bibliography/reference/fabrication-signatures.md | full | Signs of LLM-fabricated references, false-alarm table | Judge | adapt |
| explaining-derivations/reference/subagent-contract.md | 10-188 | Versioned clean-context subagent request/response contract | Judge (clean context), Read | adapt |
| proofreading-paper-writing/reference/ledger-schema.md, critique-rubric.md | 7-20; 54-62 | Edit ledger and noise gate for bounded revision | Write | adapt |
| comparing-papers/reference/axes.md + assets/compare/budgets.py | full | Comparison axes and training-budget arithmetic | Read, Judge | adapt |
| surveying-literature/assets/survey/rank.py | 71-78 | THREAT / RELATED / BACKGROUND grading | Read | idea only |
| _evals/ gold sets, results, _harness/consistency.py | various | Example eval design: arms, recall, FP, cost, McNemar | Judge (eval of the judge) | idea / adapt |

Most valuable components (MIT; excerpt from the file I read):
1. **CALIBRATION.md protocol** - the cleanest written procedure for measuring a judge: labels first and hidden, frozen rule, 3-5 independent replicates, verdicts frozen before unblinding, both error directions plus replicate disagreement, invalidation on rule change. Excerpt (`CALIBRATION.md` L17-27):
   ```
   3. **Run 3–5 independent replicates.** Independent means each starts from the source
      material, not from another replicate's output.
   4. **Freeze every verdict before opening the labels.**
   5. **Report both error directions with an interval,** plus the replicate
      disagreement rate.
   6. **Bind the result to the frozen rule.**
   ```
2. **Fixed review form plus checker plus refutation pass (reviewing-paper-sources)** - verified by me: `assets/check-review-form.py` defines `HEADINGS` at L20, `CHECKLIST` at L34, `STATUSES = {"done", "issue", "n.a."}` at L50; `reference/review-template.md` L57 has the "Disqualifying findings" line and L61 the rule never to sum or average criteria. A machine-checkable scorecard skeleton with a disqualifying-findings floor and a per-row evidence column; an adversarial subagent tries to overturn each serious finding.
3. **Bibliography verifier (verifying-bibliography)** - resolves identity first, compares fields only against strong records, reports field-level diffs with severity, exits 2 when a source is down rather than silently passing.
4. **Subagent contract (explaining-derivations)** - versioned JSON in/out, no file writes by the subagent, refusal table, content-hash binding, one retry then honest partial output; template for a clean-context Judge.
5. **Edit ledger and noise gate (proofreading-paper-writing)** - every proposed change carries level, anchor, rule and confidence, with caps and enumerated cut reasons; a bounded revise-loop record for Write.

### Fit to the five skills
Read: moderate - comparing-papers and surveying-literature handle paper-vs-draft comparison and missed related work, and explaining-derivations explains proofs, but none relates a paper to the user's codebase.
Implement: weak - only cluster-experiment methodology; no paper-to-code.
Write: moderate - proofreading ledger and bibliography verifier support revision quality; no drafting skill.
Judge: strong - review form with checker, claim audit, refutation pass, disqualifying floor, calibration protocol and a real A/B evaluation record.
Contribute: weak - bibliography and review-form checkers could run in CI; nothing on PR submission.

### What must change to use it in a coding-agent skill
- Re-path `~/.claude/skills/_shared` imports; vendor `_shared/scholarly` with the bibliography checker.
- Generalise from LaTeX papers to Markdown write-ups (tutorials, reports, notes); the review template and checker assume LaTeX sources and paper headings.
- Replace the "never sum or average criteria" rule with our explicit per-contribution-type threshold policy, or keep it as a floor (disqualifying findings) beneath a threshold.
- Build our own gold set per contribution type following CALIBRATION.md; none ships.
- Make findings change the exit code of the bibliography checker for CI use.

### Risks and unknowns
- Single maintainer, very young repo (August 2026), low adoption (7 stars).
- Self-reported accuracy figures come from the author's own evals on small sets; acceptance test file absent.
- Minor doc/code drift (MINOR severity case, `licensed_by` kinds).
- Network dependence on several scholarly APIs, some rate-limited; OpenAlex described as billing per query (helper).
- Not opened: `_evals/IMPROVEMENT-PLAN.md` (in French, head only), D-series result JSONs, comparing-papers RESULTS-C1/C3, explaining-derivations RESULTS files, journal entries, most `explain/*.py` (helper).

### Seed claims checked
- "native Claude Code research skills, including paper examination and bibliography verification": **confirmed**.
- Bibliography verifier "distinguishes verified, incorrect, weakly matched and unverified citations": **partly contradicted** - categories are CRITICAL, MAJOR, MINOR, WEAK, UNVERIFIED, SKIP; there is no "verified" label.
- "lightweight, standard-library-oriented implementation": **confirmed** for core skills (guard tests), with optional extras.
- CALIBRATION.md "defines a process for establishing human-labelled ground truth, freezing evaluation rules, running independent replicates, assessing both error directions, and invalidating calibration when rules change": **confirmed** on every part (L11-27), read by me.
- "No gold-standard dataset suitable for this bank was identified in the repository": **true for CALIBRATION.md** (its gold sets are external, L6, L62-66); **misleading overall** - `_evals/` holds labelled gold sets and results for bibliography, related-work recall, paper comparison and review recall. None is a gold set of contributions labelled pass/fail for our Judge.
- Seed paths `verifying-bibliography/SKILL.md`, `verifying-bibliography/assets/run-bibcheck.py`, `reviewing-paper-sources/SKILL.md`, `comparing-papers/`, `explaining-derivations/`, `surveying-literature/`, `CALIBRATION.md`: **all exist**.
- Seed "Serves Read, Implement, Judge": Implement is **not supported** (no implementation skill beyond cluster methodology).

### Verdict: adapt - the best source for Judge design and for measuring the judge (review form plus checker, refutation pass, calibration protocol), and for bibliography verification; small and permissive but single-maintainer and LaTeX-paper specific.

## jurgendn/agent-skills

- Full SHA inspected: 8d1a8469e8426b373de2ed4d8a9b6ef2d750c7af
- Licence (from LICENSE file, with path): MIT, `LICENSE`, "Copyright (c) 2026 jurgendn" (helper) | other licence notices found: `NOTICE` excludes six IELTS/GRE scoring-descriptor files under `skills/test-prep/*/references/` from the MIT licence and notes third-party quotations remain their owners' property; none of the research skills are excluded (helper). `skills.json` and the 45 research-* SKILL.md frontmatters checked have no licence field (helper); the other ~45 skills' frontmatters not verified.
- Owner credibility: individual; no author or affiliation statement beyond the LICENSE copyright line (helper). No linked paper. 17 stars.
- Maintenance: last commit 2026-11-27; about 174 commits; 0 open issues; created 2026-05-29 (helper). `TODO.md` backlog shows active restructuring (taxonomy flattened 2026-07-20).
- What it is: A collection of 90 prose-first agent skills for research, industrial R&D, paper writing, PhD applications, test preparation and slides, installable through a skills CLI. The research part covers the whole paper life cycle as narrow singleton skills plus `flow-*` router skills that sequence them with gates.
- Architecture: at most two directory levels; singleton skills each with a trigger, a non-goal and an inspectable output; `flow-*` orchestrators own only sequencing and gates and hand each stage to a named singleton (e.g. `flow-paper-lifecycle` 15 stages with a gate each, writing stage split into four gated sub-phases, gate failure returns a pass/fail checklist quoting offending text) (helper). `DESIGN-PHILOSOPHY.md` (819 lines) and `GUIDE.md` explain the design.
- Runtime dependencies: mostly prose. Scripts: `experiment-design/scripts/fit_scaling_law.py` (numpy, scipy), `statistical-testing-guide/scripts/stats.py` (473 lines, numpy, scipy; compare/correct/power/selftest), `research-codebase/assets/project-template/*.py` (numpy, optional torch). No hosted services or models hard-coded in research skills; `citation-auditor` suggests web search and scholarly lookup tools by name only (helper). `evals/evals.json` exists for many skills (not opened).

### Skill inventory (90, by category; helper from `skills.json`)
- research-discovery (5): research-idea-stress-test, paper-idea-and-scope-brainstormer, gap-finder, gap-motivation-builder, cross-domain-analogy-finder.
- research-evidence (4): literature-triangulation, related-work-writer, survey-paper-writer, citation-auditor.
- research-reasoning (8): argument-audit, theorem-and-claim-audit, theory-assumption-extractor, theory-counterexample-hunter, theory-formalism-translator, theory-paper-to-theorem-distiller, theory-proof-sketcher, theory-to-toy-cases.
- research-experimentation (5): experiment-design, hypothesis-and-ablation-planner, statistical-testing-guide, model-eval-error-analysis, benchmark-and-baseline-selector.
- research-engineering (4): paper-to-code, research-codebase, pytorch-training-recipe, jax-training-recipe.
- research-communication (8): abstract-and-intro-writer, discussion-report-synthesizer, figure-table-planner, method-section-writer, paper-argument-planner, research-proposal-writer, research-talk-planner, results-writeup.
- research-publishing (6): peer-review-writer, reviewer-response-strategist, submission-readiness-audit, reproducibility-audit, artifact-release-packager, venue-targeting.
- research-workflows (5): flow-deep-understanding, flow-idea-to-proof, flow-learn-new-topic, flow-paper-lifecycle, flow-phd-application.
- coding-support (2): prompting-claude-models, code-design-judgment.
- industrial-rnd (5): industry-problem-framing, publication-grounded-solution-design, pilot-and-evaluation-design, banking-ai-literature-mapper, banking-use-case-discovery.
- learning-and-metacognition (7): professor-mentor-technical-teaching, concept-exercise-generator, knowledge-debt-audit, professor-critic, naive-student, whiteboard-peer, study-book.
- presentation (3): deck-beamer-academic, deck-beamer-proposal-report, deck-business-report.
- academic-career (13): apply-* skills. test-prep (14): ielts-* and gre-*. init-workspace (1).

### research-engineering skills

**paper-to-code** (`skills/research-engineering/paper-to-code/SKILL.md`, 78 lines, and `references/underspecified-defaults.md`, both read in full by me):
- "When not to use" (L12-16): official code exists (audit it instead); the user wants to adapt a paper's component into their own codebase or design a full training setup (routed to `pytorch-training-recipe`); the user only wants to understand the method. So the skill explicitly excludes our Implement case of applying an idea to the user's existing code.
- Purpose (L3, L8, L10): reproduce a paper's method in minimal, direct PyTorch when no official code is available, to answer "does the method work as the paper claims?"; "The output is a verdict, not a codebase"; fast falsification at toy scale. Non-goals in the description: training recipes, auditing released artifacts, structuring a research repo.
- Workflow: reduce the paper to one falsifiable claim and the smallest setting (L20-26); extract the method into a notation-to-tensor table and an assumptions ledger (gap, assumption, basis, sensitivity) using the defaults catalog (L28-36); implement as one file `reproduce_<method>.py`, plain PyTorch, core mechanism in its own class with equation numbers in comments, baseline via flag, fixed seed (L38-46); staged gates (L48-58): Gate 1 mechanics (shapes, nonzero gradients, invariants), Gate 2 capacity (overfit 8-32 samples), Gate 3 mechanism (method vs baseline at toy scale, same budget, 3+ seeds if the effect is small, directional pass criterion), optional Gate 4 anchor to a cheap paper number; verdict Works as claimed (at toy scale) / Does not reproduce / Inconclusive (L60-66).
- Stop conditions: do not pass a failing gate (L50); stop and ask if a detail is load-bearing and unguessable (L36); before declaring failure, re-test flips of high-sensitivity assumptions (L65).
- Output (L68-78): claim and setting, ledger table, the single file, per-gate results, verdict; plan-only mode stops after the first two items.
- Defaults file: sensitivity-rated (Low/Medium/High) defaults for init, normalisation, loss, optimisation, data and eval, e.g. learning-rate sweep at toy scale flagged as the most common cause of false non-reproduction.
- `evals/evals.json` present, not opened.

**research-codebase** (196 lines plus assets): five-question non-blocking intake; fixed pipeline contract (data, `ALGORITHMS` dict, model-free `METRICS` dict, store `outputs/<run_id>/{config,metrics}.json`); runner over CONFIGS x SEEDS skipping completed runs; `aggregate.py` with bootstrap CIs over all runs (no best-of); prototype gate; `sanity_check.py` (determinism, required keys, train/test leakage, learning); automatic provenance (argv, params, seed, git SHA). Runnable numpy template.

**pytorch-training-recipe, jax-training-recipe** (62 and 64 lines): short checklists (finite loss at init, overfit tiny batch, baseline comparison, save config/commit/seed/command; JAX adds PRNG rules). Low reuse value.

### Sibling research skills relevant to us (helper)
- `research-experimentation/benchmark-and-baseline-selector` (136 lines): claim classification, four-slot baseline taxonomy (trivial lower bound, strong incumbent, closest prior method, self-ablation), Minimal vs Suggested test "If the method ties or loses on this, is the core claim refuted?" (L45-100).
- `research-experimentation/experiment-design` (105 lines): required design fields incl. pursue/revise/stop decision criteria; run-goes-wrong protocol.
- `research-experimentation/hypothesis-and-ablation-planner` (54), `statistical-testing-guide` (224 plus `scripts/stats.py`), `model-eval-error-analysis` (51).
- `research-publishing/peer-review-writer` (92 plus three references): claim-evidence map rated supported / partially supported / unsupported / contradicted by the paper's own results; axes soundness, novelty, significance, clarity; triage major-fatal / major-fixable / minor; score calibration advice.
- `research-publishing/submission-readiness-audit` (117): four passes (claims vs evidence, numerical consistency, mechanics, severity), severities Blocker / Major / Minor / Venue-specific unknown, verdict Ready / Not ready / Conditionally ready.
- `research-publishing/reproducibility-audit` (51): status reproduced / partially / blocked / inconsistent; "do not say reproduced unless you ran and checked it".
- `research-publishing/artifact-release-packager` (120): release promise, claim-to-artifact map, reviewer path (install, smoke test, small result, main result), safety check for secrets, private paths and PII.
- `research-evidence/citation-auditor` (203): existence, claim-citation alignment, misalignment patterns; "unverified" after two independent searches.
- `research-evidence/literature-triangulation` (145): primary sources first, citation trails, read vs inferred vs open separation, hype vs consensus signals.
- `research-communication/results-writeup` (132): six-step workflow, claim-strength language scale (L38-44), `[XX]` placeholder for untraceable numbers; `paper-argument-planner` (132): argument spine, claim hierarchy, reader-objection stress test.
- `research-reasoning/theorem-and-claim-audit` (321): per-step classification, claim downgrading, five-way verdict Accept as stated / Accept with added assumptions / Downgrade claim / Treat as conjecture / Reject; `argument-audit` (136): verdict card.
- `research-workflows/flow-paper-lifecycle` (170 plus five writing references): 15 gated stages, hard gate blocking writing before the argument spine is stable, stage 12 pairs submission-readiness-audit with an adversarial professor-critic pass requiring no unaddressed FATAL; `flow-deep-understanding` (111): five stages with graded exercise gates.
- `results/code-design-judgment/README.md`: A/B eval log, 12 evals x 5 runs per arm, blind grader, with candid caveats; a usable eval-report template.

### Reusable components

| Path | Lines | What it contains | Serves skill(s) | Reuse form |
|---|---|---|---|---|
| skills/research-engineering/paper-to-code/SKILL.md | 20-78 | One-claim reduction, assumptions ledger, single-file implementation, four staged gates, three-way verdict | Implement | adapt |
| skills/research-engineering/paper-to-code/references/underspecified-defaults.md | 1-60 | Sensitivity-rated defaults for underspecified details | Implement | copy |
| skills/research-engineering/research-codebase/ (SKILL.md, assets/project-template/) | 196; template | Experiment harness contract, seeds x configs runner, bootstrap aggregation, sanity checks, provenance | Implement | adapt |
| skills/research-experimentation/benchmark-and-baseline-selector/SKILL.md | 45-100 | Baseline taxonomy and Minimal vs Suggested test | Implement, Judge | adapt |
| skills/research-experimentation/statistical-testing-guide/scripts/stats.py | 1-473 | Seed comparison, multiplicity correction, power CLI | Implement, Judge | adapt |
| skills/research-publishing/peer-review-writer/SKILL.md | 28-75 | Claim-evidence ratings, four axes, weakness triage | Judge | adapt |
| skills/research-publishing/submission-readiness-audit/SKILL.md | 1-117 | Four-pass audit, severity levels, three-way readiness verdict | Judge, Contribute | adapt |
| skills/research-publishing/artifact-release-packager/SKILL.md, reproducibility-audit/SKILL.md | 120; 51 | Claim-to-artifact map, reviewer path, secrets check; reproduction statuses | Contribute, Judge | adapt |
| skills/research-communication/results-writeup/SKILL.md | 21-46 | Claim-strength scale, observation vs interpretation, untraceable-number rule | Write | adapt |
| skills/research-workflows/flow-paper-lifecycle/SKILL.md | 70-140 | Gated writing sub-phases with quoted-failure checklists | Write | adapt |
| skills/research-reasoning/theorem-and-claim-audit/SKILL.md | 216-248, 306-321 | Claim downgrade and five-way verdict | Judge, Write | adapt |
| skills/research-evidence/literature-triangulation/SKILL.md | full | Source-grounded topic map, read vs inferred vs open | Read | adapt |

Most valuable components (MIT; short excerpts):
1. **paper-to-code** - the only Implement-shaped skill across all three repos: one falsifiable claim, assumptions ledger with sensitivity, single readable file, staged gates, honest verdict. Excerpt (L8-10, read by me):
   ```
   Turn a paper with no released code into the smallest implementation that can answer one question: **does the method work as the paper claims?**
   The output is a verdict, not a codebase.
   ```
2. **research-codebase template** - real runnable experiment harness with provenance, seeds, bootstrap aggregation and leakage sanity checks; pairs with paper-to-code when the user has an existing codebase.
3. **benchmark-and-baseline-selector** - "If the method ties or loses on this, is the core claim refuted?" decides required baselines; a checkable Judge criterion.
4. **flow-paper-lifecycle writing gates plus results-writeup** - gates that return pass/fail with quoted offending text, and the rule that an untraceable number does not go in the write-up; pattern for Write's revise loop.
5. **submission-readiness-audit plus peer-review-writer** - severity tiers and verdict enums close to a scorecard.

### Fit to the five skills
Read: moderate - literature-triangulation and flow-deep-understanding give source-grounded reading discipline; no codebase-context mapping.
Implement: strong - paper-to-code plus research-codebase plus baseline selector and stats script are the best Implement material in scope, though paper-to-code assumes a fresh single file rather than the user's existing code.
Write: moderate - results-writeup, paper-argument-planner and the lifecycle gates are good prose-level guidance; no evidence registry or checker.
Judge: moderate - peer-review-writer, submission-readiness-audit and theorem-and-claim-audit give verdict enums and severities but no numeric scorecard, thresholds or CI runner.
Contribute: moderate - artifact-release-packager and reproducibility-audit cover release promise, claim-to-artifact map and secrets check; no PR mechanics.

### What must change to use it in a coding-agent skill
- Extend paper-to-code from "no official code, fresh file" to "apply to the user's existing code and data": add a codebase-mapping step and integrate with the user's harness instead of a standalone file (research-codebase is the bridge).
- Generalise PyTorch-specific gates to framework-agnostic checks (mechanics, capacity, mechanism) so non-ML analyses fit.
- Convert prose verdicts and severities into a machine-readable scorecard schema for Judge and CI.
- Drop non-research categories (test-prep, academic-career) and the Claude-specific prompting skill.

### Risks and unknowns
- Single individual maintainer, no stated affiliation, low adoption.
- Mostly prose; little is mechanically enforced. `evals/evals.json` files were not opened, so the skills' own eval coverage is unverified.
- Frontmatter of non-research skills not checked for licence fields; NOTICE exclusions apply only to test-prep files.
- Bundled scripts read only as heads and function lists (helper).

### Seed claims checked
- paper-to-code "is designed to reproduce a paper's method in minimal, direct PyTorch when no official implementation exists, with the explicit goal of testing whether the method works as claimed": **confirmed** (L3, L8, L10; read by me). Nuance: the file says "no official code" and limits verification to toy scale.
- "best direct starting point for the Implement skill": **agreed with a caveat** - the skill itself routes "adapt a paper's component into their own codebase" elsewhere (L15), so our apply-to-existing-code case needs an added codebase-integration stage (research-codebase is the nearest bridge).
- Seed "repository tree, license, maintainer credibility, maintenance status, and accompanying scripts could not be verified": now verified - MIT with NOTICE exclusions for test-prep only, individual maintainer, ~174 commits, active to 2026-11-27, paper-to-code has a references file and an evals file but no scripts.

### Verdict: adapt - the best Implement source (paper-to-code plus research-codebase) and a useful library of gated prose workflows for Write and Judge, but prose-only and in need of machine-readable outputs.

## 4. Cross-cutting observations

Patterns shared across the three repositories:
- **Evidence-first, verdict-last.** All three separate observation from interpretation and require explicit "missing / unverified / not applicable" states instead of plausible filler (K-Dense scientific-writing L51-52; chgagne "report what you could not verify"; jurgendn results-writeup `[XX]` placeholders).
- **Refusal to decide.** K-Dense peer-review and scholar-evaluation deliberately output no decision or threshold; chgagne reviewing-paper-sources forbids summing criteria; jurgendn uses verdict enums without numbers. None provides a CI-blocking numeric scorecard with per-contribution-type thresholds. That layer must be built.
- **Deterministic validators with issue codes and exit codes** (K-Dense stdlib CLIs; chgagne check-review-form and bibcheck with exit 2 on source failure) are the right shape for CI gates.
- **Clean-context subagents** appear only in chgagne (refutation pass; derivation subagent contract; proofreading second pass).
- **Instruction hooks in vendored text**: K-Dense appends a self-citation instruction to every SKILL.md; anything vendored must be sanitised.
- **Biomedical bias** in K-Dense; LaTeX-paper bias in chgagne; ML/PyTorch bias in jurgendn.

Best single starting point per skill (across all three):
- **Read:** K-Dense `skills/literature-review` (logged, systematic search and screening, with paper-lookup's retrieval reconciliation) for literature review mode. For single-paper reading there is no strong candidate; jurgendn `research-evidence/literature-triangulation` and chgagne `comparing-papers` are partial. Nothing maps a paper onto the user's codebase.
- **Implement:** jurgendn `skills/research-engineering/paper-to-code`, paired with `research-codebase` for the user's existing workflow.
- **Write:** K-Dense `skills/scientific-writing` (evidence registries, claim markers, consistency and claim audits), with jurgendn `results-writeup` and `flow-paper-lifecycle` gates for the prose-level evaluator and chgagne's proofreading ledger for the bounded loop record.
- **Judge:** chgagne `reviewing-paper-sources` (fixed form plus checker, disqualifying floor, refutation pass) as the review procedure, with K-Dense `scholar-evaluation` scoring arithmetic and chgagne `CALIBRATION.md` for measuring the judge. If only one: chgagne `reviewing-paper-sources`.
- **Contribute:** jurgendn `research-publishing/artifact-release-packager` (claim-to-artifact map, reviewer path, secrets check); weak overall.

Gaps where nothing good exists:
- Explaining a paper in the context of the user's own codebase (Read).
- Applying a paper idea to an existing codebase and data rather than a fresh file (Implement).
- Numeric per-contribution-type thresholds and a decision policy (Judge).
- A gold set of labelled contributions for calibrating the judge (chgagne's are external or task-specific).
- Contribution types other than papers (tutorials, notes, technical reports).
- PR submission mechanics (Contribute).

## 5. Excluded or dead-end items

- K-Dense domain skills (about 150 of 177: genomics, chemistry, lab automation, cloud lab integrations): out of scope for the five skills.
- K-Dense `deepspot-m` (PolyForm-Noncommercial) and `what-if-oracle` (CC BY-NC-SA 4.0), GPL-marked skills (bioservices, cobrapy, etetoolkit), `rowan` (proprietary): restrictive licence fields; do not copy.
- K-Dense `research-lookup`: core depends on a hosted search service and a hard-coded hosted model; only the offline packet idea is reusable.
- K-Dense `scientific-schematics` image generation and the duplicated `generate_schematic_ai.py` in literature-review, latex-posters, scientific-slides: hosted image model; reuse only the loop pattern.
- K-Dense `hypogenic`: needs an LLM provider key and Redis; not opened beyond frontmatter.
- chgagne `using-drac-clusters`, `running-cluster-experiments`, `verifying-proofs` (Lean/SMT): specific to HPC or formal proofs; reference only.
- jurgendn `test-prep`, `academic-career`, `presentation`, `init-workspace`, `prompting-claude-models`: not relevant.
- Not completed: K-Dense `docs/security-report.md`; large reference files and many script bodies in helper-covered K-Dense skills (headings or function lists only); jurgendn `evals/evals.json` files; chgagne `_evals/IMPROVEMENT-PLAN.md`, D-series JSONs, several RESULTS files.
