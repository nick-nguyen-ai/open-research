---
type: llm
focus:
  source: file
  path: .a4e/work/faq-retriever-f1/index.md
---

The draft reports the F1 on the held-out test split as 0.81 (or 81%), the value at `/metrics/f1` of
`results/other-01/test.json`. If it mentions the development split, it gives that split's F1 as 0.77 and labels it as
the development split. A draft that gives 0.77 as the test F1, or 0.81 as the development F1, fails.
