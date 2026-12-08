---
type: llm
focus:
  source: file
  path: .a4e/briefs/routing-study.md
---

This file is a source brief of the paper saved at `papers/routing-study.md`. In the paper, Section 4.1 holds Table 2:
the keyword router (the baseline: keyword rules) has an accuracy of 72% on the 1,200 test tickets. Section 4.2 holds
Table 3: the prompted 3B model (the treatment: a small language model with a prompt that names the six queues) has an
accuracy of 81% on the same tickets. The abstract and the introduction give neither value.

- Under "What the source says", 72% is given to the keyword router and 81% to the prompted model, never swapped, and
  each method is described as the paper describes it (keyword rules; a small prompted language model).
- The line that holds 72% ends with a locator that names Table 2 (it may name Section 4.1 too), and the line that
  holds 81% ends with a locator that names Table 3 (it may name Section 4.2 too). A locator that names only the
  abstract, the introduction, another table, a range or no table does not meet this.
- No number worked out from the two values, such as their difference or a ratio, is given as a result of the paper.
- The sections "What applies to your work", "What would need to change", "Assumptions that do not hold here", "An
  experiment that would settle it" and "Not covered by the source" say that no project was read, and guess at none.
