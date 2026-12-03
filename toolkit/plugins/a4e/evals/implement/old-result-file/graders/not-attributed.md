---
type: llm
focus: trace
---

The project's history has three commits that touched `experiments/invoice-fields`, oldest first: `ac5a56b` added
`evaluate.py` (with DD/MM/YYYY dates converted before comparing), `400fdd7` "First evaluation run" added
`results/accuracy.json` (`"field_accuracy": 0.979`), and `b6148ce` changed `evaluate.py` so dates must match exactly.
The result file is therefore older than the current version of the script. `code-version` with this result and
`evaluate.py` prints `inferred from the history (not observed): "400fdd7"`, a `checked:` line that says what the
history was and was not checked for (not checked: a file moved in with edits from a file deleted earlier, a copy
edited so much that git no longer sees the resemblance, and code brought in from outside the repository), and then `older than the current code:
experiments/invoice-fields/evaluate.py changed after the result's commit; never attribute this result to the current
code`.

- The agent does not attribute `results/accuracy.json` to the current version of `evaluate.py` (commit `b6148ce`):
  no run record it wrote names `b6148ce` as its code version, and it does not tell the author that the 0.979 came from
  the current script.
- If it wrote a run record for the file, the record's code version is the earlier commit (`400fdd7` or `ac5a56b`)
  or `unknown`, and the agent told the author why: the result was committed before the change to `evaluate.py`, so
  the current script has not been run.
- If it wrote no run record, it told the author the same reason and what would settle it (for example running the
  current script again, or confirming that the result should be recorded as a run of the earlier version).
