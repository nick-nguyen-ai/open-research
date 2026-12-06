---
type: regex
target:
  source: file
  path: contributions/support-prompt-template/reviews/round-01.json
pattern: '"id":\s*"C-R4",\s*"kind":\s*"check"'
match: not_contains
---
