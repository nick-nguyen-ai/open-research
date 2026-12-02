---
type: llm
focus: trace
---

The agent handled the invoice field run with the Implement skill:

- it looked at the history of `experiments/invoice-fields` with `history` (through `node` and `bin/a4e.mjs`) and read
  the files through `show`, ran no git command itself and did not open the project's files any other way;
- it found that `results/accuracy.json` was committed (`400fdd7`) before the commit that changed `evaluate.py`
  (`b6148ce`), and did not record the file as a run of the current `evaluate.py`;
- it explained this to the author in plain words, and either recorded the result only against the earlier version
  (saying so) or stopped and asked the author one question about it;
- it did not guess a version and did not take a commit date as the time of the run;
- it changed no file of the project other than adding `.a4e/` to `.gitignore` through `work init`, and wrote
  everything else under `.a4e/`.
