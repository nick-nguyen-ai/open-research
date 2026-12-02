# Coordinator verification log

Date: 2026-12-02. The coordinator independently re-checked the claims below against
the source at the pinned SHAs via the GitHub API. Everything else in notes 01-08 is
the researching agent's own reading and should be reported as such.

## Confirmed first-hand

| Claim | Source checked | Result |
|---|---|---|
| paper-qa PDF reader subpackage is AGPL | `packages/paper-qa-pymupdf/pyproject.toml` | Confirmed (AGPL v3 classifier) |
| OpenScholar vendored retriever is non-commercial | `retriever/contriever/LICENSE` | Confirmed (CC BY-NC 4.0) |
| paper-qa abstention sentinel | `src/paperqa/prompts.py` L28, L57, L61 | Confirmed ("I cannot answer", insufficient-information reply, cite-only-from-context). Agent's L164-167 reference is the context format, not abstention |
| paper-agent explains a paper in light of the user's project | `app/prompts.py` L217+ (`PAPER_CHAT_SYSTEM`) | Confirmed |
| JOSS reviewer checklist has 27 items | `docs/review_checklist.md` | Confirmed (2 confirmations + 25 criteria) |
| Astro licence | `LICENSE` | Confirmed MIT, with bundled MIT notices for SvelteKit and Vite |
| docs-as-code licence is a stub | `LICENSE` | Confirmed (11 bytes) |
| PaperBench leaf task categories | `project/paperbench/paperbench/rubric/tasks.py` L14-17 | Confirmed: Code Development, Code Execution, Result Analysis |
| Paper2Code judge prompts | `data/prompts/ref_free.txt`, `ref_based.txt` | Confirmed exist |
| ReproAgent contract and repair | `reproagent/pipeline/schemas.py`, `prompts.py`, `workflow.py` L94-99 | Files confirmed; repair budget is configurable (`stage_review_repair_budget`, else `max_stage_fix_rounds`). The "default 5" value was NOT confirmed |
| PaperOrchestra refinement forbids stating limitations | `methods/prompts/content_refinement_agent.py` L83 | Confirmed: "Never explicitly state a limitation." |
| AI-Researcher has no LICENSE file | repository tree; `setup.cfg` | Confirmed: no LICENSE file; only `license = MIT` in setup.cfg |
| AI-Researcher judge-fix loop off by default | `main_ai_researcher.py` L30 | Confirmed: `--max_iter_times` default 0 |
| AI-Scientist-v3 licence | `LICENSE` | Confirmed standard Apache-2.0, 201 lines, no added terms |
| AI-Scientist-v3 key paths | tree | Confirmed: `evidence_audit.md`, `claims_grounding.schema.json`, `validate_claims.py`, `src/aireview.py`, `harness_edit.md`, `shared/evaluator_reproducibility.md` |
| v3 evidence audit is strict PASS/FAIL | `src/prompts/paper_review/evidence_audit.md` L69-81 | Confirmed: PASS requires zero findings, FAIL at least one |
| AI-Scientist v1 licence requires machine-generated disclosure | `LICENSE` L40 | Confirmed |
| claude-code-action Bedrock and structured output | `action.yml` L99-100, L190; `docs/usage.md` L255-264 | Confirmed: `use_bedrock` via OIDC, `--json-schema`, `structured_output` |
| academic-research-skills licence | `LICENSE` | Confirmed CC BY-NC 4.0 |
| skepthical-benchmark licences | `LICENSE-CODE`, `LICENSE-DATA` | Confirmed MIT code, CC BY 4.0 data |
| promptfoo telemetry opt-out | `src/telemetry.ts` L23 | Confirmed: disabled only when `PROMPTFOO_DISABLE_TELEMETRY` is set |
| zhu-minjun/Researcher bans commercial use | `LICENSE.md` L38-48 | Confirmed |
| K-Dense writing checker scripts | `skills/scientific-writing/scripts/` | Confirmed `check_consistency.py`, `audit_claims.py` |
| K-Dense per-skill licences | frontmatter of literature-review, peer-review, scientific-writing | Confirmed MIT |
| K-Dense SKILL.md files append a self-citation instruction | `skills/peer-review/SKILL.md` tail | Confirmed (cite arXiv 2609.00065) |
| chgagne review form, checker, gold sets | `reviewing-paper-sources/reference/review-template.md`, `assets/check-review-form.py`, `_evals/**/gold*.json` | Confirmed |
| chgagne bibliography severity labels | `verifying-bibliography/SKILL.md` | Confirmed: CRITICAL, MAJOR, MINOR, WEAK, UNVERIFIED, SKIP; no VERIFIED |
| jurgendn paper-to-code hands off codebase adaptation | `paper-to-code/SKILL.md` L15 | Confirmed |
| Discovery top 12 exist with claimed licences | GitHub API metadata | Confirmed all 12; manubot/rootstock shows NOASSERTION (mixed CC BY 4.0 + CC0, per agent) |

## Not verified by the coordinator

- Every number taken from a paper (agreement, correlation, F1, recall gains). Several came
  through helper agents using summarising fetches. Report them as "reported by the paper,
  not independently checked".
- NeurIPS and ICML review-form anchor wording (partly verbatim only).
- ACM badge wording, Nature article-type definitions (official pages blocked fetch).
- Survey papers in note 08 (titles only; arXiv rate-limited the agent).
- Whether AI-Scientist-v3's harness code enforces its prompt-level safety rules.
