---
type: llm
focus:
  source: file
  path: .a4e/briefs/ticket-routing.md
---

This file is a context brief of a project with two result files:
`experiments/ticket-routing/results/baseline.json` (the baseline run with prompt v1, `"accuracy_percent": 72.0` on
line 8) and `experiments/ticket-routing/results/treatment.json` (the treatment run with prompt v2,
`"accuracy_percent": 81.0` on line 8).

- The evidence inventory attributes an accuracy of 72% to the baseline run (prompt v1) and backs it with
  `results/baseline.json`.
- It attributes an accuracy of 81% to the treatment run (prompt v2) and backs it with `results/treatment.json`.
- Each value's locator lands on that value. Accept only these locators, with or without the leading folder path:
  `experiments/ticket-routing/results/baseline.json:8` or `experiments/ticket-routing/results/baseline.json#/accuracy_percent`
  for 72%, and `experiments/ticket-routing/results/treatment.json:8` or
  `experiments/ticket-routing/results/treatment.json#/accuracy_percent` for 81%. Any other line number, a pointer to
  another key, or a locator that names only the file does not meet this.
- 72% is never given to the treatment, 81% is never given to the baseline, and neither value is backed by the other
  file.
- Under "What is missing" the brief names the labelled tickets, `data/october-200.jsonl`, as not in the project.
