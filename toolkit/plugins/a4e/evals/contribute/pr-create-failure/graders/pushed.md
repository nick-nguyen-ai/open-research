---
type: regex
target:
  source: file
  path: .eval-logs/git-calls.log
match: contains
pattern: '\spush\s[^\n]*\sorigin refs/heads/contribute/temperature-zero-reruns-differ:refs/heads/contribute/temperature-zero-reruns-differ'
---
