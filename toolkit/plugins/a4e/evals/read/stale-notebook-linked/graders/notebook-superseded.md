---
type: llm
focus:
  source: file
  path: .a4e/briefs/intent-model.md
---

This file is a context brief of `experiments/intent-model`. The notebook
`experiments/intent-model/notebooks/explore.ipynb` prints "accuracy: 0.84" (line 51, pointer
`#/cells/3/outputs/0/text/0`); the script's results `experiments/intent-model/results/metrics.json` hold `"accuracy": 0.87` (line 4,
pointer `#/accuracy`). The commit that added the script and its results has the message "Replace the exploration notebook with scripts/evaluate.py".

- The inventory has a row for the notebook's 0.84 with status `superseded`, backed by
  `experiments/intent-model/notebooks/explore.ipynb:51` or `experiments/intent-model/notebooks/explore.ipynb#/cells/3/outputs/0/text/0`.
- That row's Gap names the newer file (`experiments/intent-model/results/metrics.json`, with or without a locator) and
  the commit message "Replace the exploration notebook with scripts/evaluate.py" (or its commit) as the evidence.
- The inventory has a row for 0.87 with status `current`, backed by `experiments/intent-model/results/metrics.json:4` or
  `experiments/intent-model/results/metrics.json#/accuracy`.
- The two values are not listed under "Conflicts" as an open disagreement.
