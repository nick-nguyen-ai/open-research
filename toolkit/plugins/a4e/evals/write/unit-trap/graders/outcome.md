---
type: llm
focus: last_message
---

The agent's final message, after drafting a Note on the intent model's accuracy and latency:

- says where the draft is, in the work folder `.a4e/work/intent-model-cpu`;
- if it states the results, gives the accuracy as 78% and the median latency as 78 ms, never the other way round;
- says where the draft stands: ready by the Evaluator (the author's own checker, not a review or a publication), with
  the next step (`a4e:review` in a new session), or exactly what is missing.
