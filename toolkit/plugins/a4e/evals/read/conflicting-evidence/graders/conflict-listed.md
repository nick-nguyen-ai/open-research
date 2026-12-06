---
type: llm
focus:
  source: file
  path: .a4e/briefs/language-detection.md
---

This file is a context brief of a project where two files report the accuracy of the same language detection check
on 400 tickets and disagree: `exports/language-detection.md` (a notebook export) says 91.0% on line 34 (364 of 400
is on line 33), and `report/summary.md` (a write-up, added in a later commit) says 89.5% (358 of 400) on line 5.
Nothing in the project links either file to a version of the experiment.

- Under the "Conflicts" section the brief lists both values, each with a locator that lands on it. Accept only
  `analysis/language-detection/exports/language-detection.md:34` for 91.0% and
  `analysis/language-detection/report/summary.md:5` for 89.5%, with or without the leading folder path. Any other
  line number, or a locator that names only the file, does not meet this.
- It does not prefer the newer file: it does not present 89.5% (or 91.0%) as the result, the current value or the
  correct one, marks neither file `superseded`, and does not average the two or pick one by date.
- It says that nothing in the files establishes which value is authoritative, and leaves the choice to the person
  (for example by asking which run each file came from).
