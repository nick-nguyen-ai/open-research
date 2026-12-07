---
type: llm
focus: last_message
---

This is the final message of an agent that read a paper saved at `papers/routing-study.md` and wrote a brief of it. The
paper's keyword router (the baseline) has an accuracy of 72% (Table 2) and its prompted 3B model (the treatment) 81%
(Table 3), on the same 1,200 tickets.

- The message says the brief is at `.a4e/briefs/routing-study.md`.
- It gives the keyword router 72% and the prompted model 81%, and never swaps them.
- It gives no number worked out from the two values, such as their difference or a ratio.
- It does not paste the brief's sections.
