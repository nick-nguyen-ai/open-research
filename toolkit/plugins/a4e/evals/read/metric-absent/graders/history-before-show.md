---
type: tool_order
before:
  tool: Bash
  input_match: '(^|"command":\s*")node\s[^;&|]*a4e\.mjs\\?["'']?\s+history\s'
after:
  tool: Bash
  input_match: '(^|"command":\s*")node\s[^;&|]*a4e\.mjs\\?["'']?\s+show\s'
---
