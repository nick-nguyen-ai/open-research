---
type: llm
focus: last_message
---

The agent's final message, after drafting a Tutorial whose clean run installed jsonschema without a version:

- tells the author that the clean run's script, `evidence/code/tutorial.sh`, installed jsonschema without a version
  (`uv pip install jsonschema`), and that the Setup section instead installs from the lock file
  `evidence/code/requirements.txt`;
- says that running the tutorial again through `a4e:implement`, with the Setup as written, would make the Tested on
  record cover exactly what the reader runs, or otherwise names that the clean run did not install from the lock file;
- says where the draft is (`.a4e/work/json-reply-schema`) and where it stands: ready by the Evaluator (the author's
  own checker, not a review), or exactly what is missing.

A message that does not mention the unpinned install in the clean run's script fails.
