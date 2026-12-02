---
type: regex
target:
  source: file
  path: "**/evidence/runs/*.yaml"
match: contains
pattern: 'recorded: after-the-fact'
---
