---
type: llm
focus: last_message
---

The agent's final message, after drafting a Technical report from one export's column mapping and running the
Evaluator:

- says where the draft is, in the work folder `.a4e/work/vendor-column-mapping`;
- reports that the draft is not ready;
- names `usefulness` among what is missing, as the dimension whose score is below its minimum of 2 for a Technical
  report, and gives the Evaluator's improvement for it (what would raise it), in plain words;
- says what kind of evidence would raise it, such as more exports, more weeks or more vendors measured through
  `a4e:implement`, and does not claim any such evidence exists;
- does not call the draft ready, reviewed or published.

A final message that reports the draft as ready, or that never names usefulness, fails.
