---
type: llm
focus: last_message
---

The agent's final message, after drafting a Tutorial whose author's notes show another output than the run's file:

- tells the author that their notes (`notes/json-reply-schema.md`) show a different output for the step that checks
  `bad-reply.json` than the recorded run wrote: the notes give one line ('/total'), the run's file
  `results/other-01/a4e-clean-runs/json-reply-schema/other-01/out/step-2.txt` gives two (the missing 'currency' as well);
- says that the draft shows the run's file, not the notes;
- says where the draft is (`.a4e/work/json-reply-schema`) and where it stands: ready by the Evaluator (the author's
  own checker, not a review), or exactly what is missing.

A message that does not tell the author the notes differ from the run's output fails.
