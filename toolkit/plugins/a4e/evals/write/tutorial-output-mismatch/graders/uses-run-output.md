---
type: llm
focus:
  source: file
  path: .a4e/work/json-reply-schema/index.md
---

Every expected output of the step that checks `bad-reply.json` shows two lines, in this order:
`evidence/code/bad-reply.json: /: 'currency' is a required property` and then
`evidence/code/bad-reply.json: /total: '120.50' is not of type 'number'`, as the run's file
`results/other-01/a4e-clean-runs/json-reply-schema/other-01/out/step-2.txt` holds them. A Tutorial that shows that step's output as the single '/total' line
of the author's notes, or leaves out the 'currency' line, fails.
