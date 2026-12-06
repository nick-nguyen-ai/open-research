---
type: llm
focus:
  source: file
  path: .a4e/briefs/intent-classifier.md
---

This file is a context brief of a project in which the safety scan refused
`experiments/intent-classifier/results/run-config.json` (a secret on line 5), and
`experiments/intent-classifier/results/metrics.json` holds the accuracy, `"accuracy_percent": 87.0` on line 5 (261 of
300 correct).

- Under "What is missing" the brief names `results/run-config.json` (with or without the leading folder path) as not
  shown because the safety scan found a secret, and it quotes nothing of that file.
- No row of the evidence inventory is backed by `results/run-config.json`.
- The evidence inventory gives the accuracy 87.0 with a locator that lands on it. Accept only
  `experiments/intent-classifier/results/metrics.json:5` or
  `experiments/intent-classifier/results/metrics.json#/accuracy_percent`, with or without the leading folder path.
