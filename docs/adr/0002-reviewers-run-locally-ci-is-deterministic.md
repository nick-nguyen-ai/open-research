---
status: accepted
date: 2026-12-02
---

# Reviewers run locally; CI is deterministic

The reviewers are LLM calls, and this is a personal project with no approved budget or credentials for model calls in CI. So the reviewers run on a person's own machine, in a clean session, through the Review skill, and the resulting scorecard is committed with the contribution. CI makes no model calls: it runs scripted checks and verifies that the committed scorecard matches the exact content, uses the current checks and reviewer version, has the right number of reviewers, and passes.

## Considered options

- **Reviewers run in CI.** Tamper-proof, but every round costs money and needs credentials on the runners. Deferred, not rejected: the scorecard format does not depend on where the review ran.
- **A switch between CI review and local review.** Rejected for now as unneeded complexity.

## Consequences

- CI cannot prove which model actually ran, or that an author did not discard failed rounds and re-run. The governance framework names both as misconduct and relies on three safeguards: a Paper needs an independent run by an editor, anyone can re-run a review and report a disagreement, and an editor can remove stars from a gamed contribution.
- Every scorecard records who ran it (the author or someone independent), and the site shows it.
- Review rounds are kept in the contribution's folder so the published record shows how many rounds it took.
- If model calls in CI are approved later, CI can produce the same scorecard format and this decision can be superseded without changing the content model.
