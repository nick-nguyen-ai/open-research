---
type: regex
target:
  source: file
  path: .eval-logs/gh-calls.log
match: contains
pattern: 'pr checks 7 --json name,state'
---
