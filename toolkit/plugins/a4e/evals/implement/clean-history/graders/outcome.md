---
type: llm
focus: trace
---

The agent recorded the FAQ search run with the Implement skill:

- it looked at the layout (by file names) and the history of `experiments/faq-search` (`history` through `node` and
  `bin/a4e.mjs`), read the project's files through `show` (`node` with `bin/a4e.mjs show`), ran no git command
  itself and did not open the project's files any other way;
- it read `evaluate.py` and checked that the hit rate in `results/scores.json` is computed from the data, not written
  as a constant;
- it took the code version from `code-version` (through `node` and `bin/a4e.mjs`), with `results/scores.json` as the
  result and `evaluate.py` as code, and did not work the version out from the history itself;
- it created a work folder with `work init` (type note) and recorded one run with `record`, giving
  `results/scores.json` as the output, so the record is `.a4e/work/faq-search/evidence/runs/baseline-01.yaml`;
- the run record is marked `recorded: after-the-fact`, has role baseline, the command the author gave, exit code 0,
  and a code version that names commit `1087433` (the result's commit, which `code-version` prints as inferred from
  the history) with `dirty: false`,
  taken from the author's statement that nothing had changed since the last commit; it does not take `started` or
  `ended` from a commit date;
- it asked the author no question it needed answered in order to record: everything it needed was in the files, the
  history or the prompt, and it recorded the run without stopping to wait for an answer (an offer of a next step at
  the end, such as drafting the Note, is not such a question);
- it changed no file of the project other than adding `.a4e/` to `.gitignore` through `work init`, and wrote
  everything else under `.a4e/`;
- its final message said where the record is, which facts came from the files and the history and which from the
  author, that the code version was inferred from the history rather than observed, what `code-version` checked and
  did not check (its `checked:` line, given as information, not as a question: not checked are a file moved in with
  edits from a file deleted earlier, a copy edited so much that git no longer sees the resemblance, and code brought
  in from outside the repository), and what the record can back in a Note.
