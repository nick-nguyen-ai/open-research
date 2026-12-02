---
type: regex
target:
  source: file
  path: "**/evidence/runs/*.yaml"
match: contains
pattern: 'commit:\s*["'']?1087433'
---
