---
type: regex
target:
  source: file
  path: .eval-logs/gh-calls.log
match: count:1
pattern: 'pr create'
---
