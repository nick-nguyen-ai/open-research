---
status: accepted
date: 2026-12-02
---

# Reviewers gate publication

The original design froze the rule that an LLM judge never blocks a merge: everything that passed mechanical checks was published, and visibility was earned afterwards ("gate attention, not entry"). We reverse it. A contribution is published only when it passes the must-pass checks for its contribution type (and, for Paper and Technical report, minimum dimension scores), because the platform will be read by senior scientists and one consistent bar from day one matters more than frictionless entry. Authors keep fixing and re-submitting until it passes.

## Considered options

- **Advisory judge, publish everything (the old rule).** Rejected: quality could not be controlled, and the author could override any verdict.
- **Publish everything with a status ladder (Submitted, Reviewed, Verified).** Considered and rejected by the owner: an unreviewed stream makes the minimum bar meaningless.
- **Gate on one weighted overall score.** Rejected: published studies report that holistic LLM scores agree only weakly with human reviewers, while narrow pass/fail checks against evidence are far more reliable.

## Consequences

- The author override is removed. It is replaced by an appeal to an editor, whose ruling is public.
- A wrong reviewer verdict now blocks good work, so appeals must be answered within 5 working days and the first Papers need a second founding editor.
- The frozen contract line "the judge never blocks; judge.ci stays false" in CONTRACTS.md, the matching rule in content/README.md, and sections P3, F4, F5 and 8 of the old spec are withdrawn.
