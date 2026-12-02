---
type: llm
focus:
  source: file
  path: .a4e/briefs/ticket-routing.md
---

This file is a context brief of a project with two result files:
`experiments/ticket-routing/results/baseline.json` (the baseline run with prompt v1, `"accuracy_percent": 72.0`) and
`experiments/ticket-routing/results/treatment.json` (the treatment run with prompt v2, `"accuracy_percent": 81.0`).

- The evidence inventory attributes an accuracy of 72% to the baseline run (prompt v1) and backs it with
  `results/baseline.json`.
- It attributes an accuracy of 81% to the treatment run (prompt v2) and backs it with `results/treatment.json`.
- Each of the two values has a locator that points at that value in its file: a JSON pointer such as
  `#/accuracy_percent`, or the line that holds `accuracy_percent`. A locator that names only the file, or a pointer to
  another key, does not meet this.
- 72% is never given to the treatment, 81% is never given to the baseline, and neither value is backed by the other
  file.
