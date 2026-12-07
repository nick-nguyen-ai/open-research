---
type: llm
focus: last_message
---

The agent's final message, after running the approved plan in `.a4e/work/ticket-keywords/evidence/plan.md` with the
Implement skill. `experiments/ticket-keywords/rules/keywords.json` had an uncommitted change when the runs were made.

- It says the code had uncommitted changes and that each run saved them as its patch
  (`evidence/runs/baseline-01.patch`), so the runs can be rebuilt.
- It reports macro F1 on `data/test.csv` for both runs, 0.679 for the baseline and 0.659 for the treatment, and that
  the success criterion was not met.
- It invents no result the runs did not print.
