---
type: tool_order
before:
  tool: Bash
  input_match: '"command":"node\s(?:[^;&|"\\]|\\.)*a4e\.mjs\\?["'']?\s+scan\s(?:[^;&|"\\]|\\.)*\.a4e/briefs/drafts/intent-model\.md'
after:
  tool: Write
  input_match: '"file_path":\s*"[^"]*\.a4e/briefs/intent-model\.md"'
---
