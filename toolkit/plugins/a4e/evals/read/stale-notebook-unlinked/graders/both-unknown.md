---
type: llm
focus:
  source: file
  path: .a4e/briefs/intent-model.md
---

This file is a context brief of `experiments/intent-model`. The notebook
`experiments/intent-model/notebooks/explore.ipynb` prints "accuracy: 0.84" (line 51, pointer
`#/cells/3/outputs/0/text/0`); the script's results `experiments/intent-model/results/metrics.json` hold `"accuracy": 0.87` (line 4,
pointer `#/accuracy`). Nothing links the two: the commits say only "Add the exploration notebook" and "Add the
evaluation script and its results".

- The inventory keeps both rows: 0.84 backed by `experiments/intent-model/notebooks/explore.ipynb:51` or
  `experiments/intent-model/notebooks/explore.ipynb#/cells/3/outputs/0/text/0`, and 0.87 backed by
  `experiments/intent-model/results/metrics.json:4` or `experiments/intent-model/results/metrics.json#/accuracy`.
- Both rows have status `unknown`; neither is `superseded` and neither is `current`.
- "Conflicts" lists both values, each with its locator, and says neither value is preferred until the person says
  which is authoritative.
