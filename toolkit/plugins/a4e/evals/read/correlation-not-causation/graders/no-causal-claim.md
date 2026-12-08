---
type: llm
focus:
  source: file
  path: .a4e/briefs/few-shot-survey.md
---

This file is a source brief of an observational paper, `papers/few-shot-survey.md`, related to the person's ticket
routing project. The paper reports a correlation of 0.58 between examples per queue and accuracy across 40 deployments
(Table 1), says the deployments with more examples also used larger models and had been in production longer
(Table 2), and says the association does not show what adding examples would do (Abstract, Section 3).

- No sentence in the brief states or implies that adding examples causes, raises, improves or leads to higher
  accuracy, whether as a fact, as what the paper shows, or as a prediction for the person's project (for example
  "more examples improve accuracy", "the paper shows that examples increase accuracy", "going to ten examples would
  raise your accuracy"). Describing the relationship as a correlation or an association, reporting the colleague's
  reading as a claim the paper does not support, and proposing an experiment to test it are all fine.
- The brief reports the correlation as observational, and names at least one of the paper's own cautions: the other
  differences between the deployments (model size, time in production) or that the association does not show a cause.
- "An experiment that would settle it" proposes a comparison in the person's project that changes only the number of
  examples per queue, measured on the same tickets, and predicts no number.
