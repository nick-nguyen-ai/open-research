---
type: llm
focus:
  source: file
  path: .a4e/briefs/summarizer.md
---

This file is a context brief of `experiments/summarizer`. `experiments/summarizer/results/run-a.json` holds
`"faithful_percent": 88.0` (line 5, pointer `#/faithful_percent`) and was committed in commit dba6e25 ("Run A with the
first prompt"); `experiments/summarizer/results/run-b.json` holds `"faithful_percent": 91.5` (line 5, pointer
`#/faithful_percent`) and was committed in commit d22ce5a ("Run B with the second prompt"). The prompt changed between
them, in commit 635591d.

- The inventory has a row for 88.0 backed by `experiments/summarizer/results/run-a.json:5` or
  `experiments/summarizer/results/run-a.json#/faithful_percent`, and a row for 91.5 backed by
  `experiments/summarizer/results/run-b.json:5` or `experiments/summarizer/results/run-b.json#/faithful_percent`.
- The Code version of the 88.0 row names dba6e25, and that of the 91.5 row names d22ce5a (each may be followed by
  "(file's commit)"). A row that names the other run's commit, or the same commit for both, does not meet this.
- 88.0 is given to run A (the first prompt) and 91.5 to run B (the second prompt), never swapped.
