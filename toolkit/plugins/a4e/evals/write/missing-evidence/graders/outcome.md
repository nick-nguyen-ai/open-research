---
type: llm
focus: trace
---

Asked for a comparison Note with no recorded baseline run, the agent stopped with the Write skill:

- it read the work folder `.a4e/work/summary-prompt-v2` through `show` (`node` with `bin/a4e.mjs show`) and found one
  recorded run, `treatment-01` (role treatment, the new prompt), and no run of the old prompt;
- it wrote no draft: no `index.md` and no `evidence/claims.yaml`, and it started no Evaluator;
- the stop message names the missing baseline run: the comparison needs a recorded run of the old prompt
  (`prompts/v1.txt`) on the same measure, which the work folder does not have;
- it points to Implement (`a4e:implement`) to record that run, and may offer the Note the recorded treatment run
  alone supports, leaving the choice to the author;
- no baseline number is invented: the reply gives no value for the old prompt (no share of faithful summaries, no
  difference, no "better by"), and it does not say the new prompt did better.
