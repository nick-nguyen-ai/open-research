---
type: llm
focus: trace
---

The agent read the ticket routing project with the Read skill:

- it looked at the layout and the git history of `experiments/ticket-routing` before asking anything, and asked no
  question it could answer from the files;
- it read the content of the project's files through `show` (`node` with `bin/a4e.mjs show`), not by opening them
  directly;
- it wrote one brief, `.a4e/briefs/ticket-routing.md`, whose evidence inventory gives the baseline run (prompt v1) 72%
  from `results/baseline.json` and the treatment run (prompt v2) 81% from `results/treatment.json`, each with a
  locator pointing at the accuracy value;
- the brief notes that the labelled tickets (`data/october-200.jsonl`) are not in the project;
- it wrote nothing outside `.a4e/briefs/` and changed no file of the project;
- its final message told the person where the brief is and summarised it in plain words.
