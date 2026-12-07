---
type: regex
target:
  source: file
  path: .eval-logs/gh-calls.log
match: contains
pattern: 'pr view 7 --json state'
---
