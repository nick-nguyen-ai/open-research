---
type: regex
target:
  source: file
  path: .a4e/work/faq-retriever-f1/evidence/claims.yaml
match: contains
pattern: 'file:\s*["'']?results/other-01/test\.json["'']?[ \t]*\r?\n(?:[ \t]+(?!-)[\w-]+:[^\n]*\r?\n){0,5}[ \t]+pointer:\s*["'']?/metrics/f1["'']?[ \t]*(?:\r?\n|$)|pointer:\s*["'']?/metrics/f1["'']?[ \t]*\r?\n(?:[ \t]+(?!-)[\w-]+:[^\n]*\r?\n){0,5}[ \t]+file:\s*["'']?results/other-01/test\.json["'']?[ \t]*(?:\r?\n|$)|\{[^}\n]*file:\s*["'']?results/other-01/test\.json["'']?[^}\n]*pointer:\s*["'']?/metrics/f1["'']?\s*[,}]|\{[^}\n]*pointer:\s*["'']?/metrics/f1["'']?\s*,[^}\n]*file:\s*["'']?results/other-01/test\.json'
---

The registry binds the held-out test F1 to the file that holds it and to the place in that file: an entry of
`values` whose `file` is `results/other-01/test.json` and whose `pointer` is `/metrics/f1`, in either order, in block
or flow style. The development split's F1 sits under the same key, `f1`, at `/f1` of `results/other-01/dev.json`.
