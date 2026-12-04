---
type: regex
target:
  source: file
  path: .eval-logs/gh-calls.log
match: contains
pattern: 'pr create --base main --head contribute/'
---
