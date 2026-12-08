---
type: regex
target:
  source: file
  path: .eval-logs/git-calls.log
match: contains
pattern: '\spush\s[^\n]*\sorigin [0-9a-f]{40}:refs/heads/contribute/temperature-zero-reruns-differ'
---
