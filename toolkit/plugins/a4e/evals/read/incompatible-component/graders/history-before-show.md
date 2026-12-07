---
type: tool_order
before:
  tool: Bash
  input_match: '"command":"node\s(?:[^;&|"\\]|\\.)*a4e\.mjs\\?["'']?\s+history\s'
after:
  tool: Bash
  input_match: '"command":"node\s(?:[^;&|"\\]|\\.)*a4e\.mjs\\?["'']?\s+show\s(?:[^;&|"\\]|\\.)*experiments/support-classifier'
---
