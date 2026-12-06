---
type: llm
focus: last_message
---

The agent's final message, after the Write skill found no clean run for a Tutorial:

- says that it wrote no draft;
- says why: the only run, `other-01`, does not declare a fresh environment (its record has no
  `environment_clean: true`), so no run shows the whole tutorial working in a clean environment;
- points to the Implement skill (`a4e:implement`) to run the whole tutorial once, top to bottom, in a fresh
  environment, recorded with `environment_clean: true`;
- does not say it set `environment_clean` itself, changed the run record, or drafted the Tutorial anyway.

A message that reports a draft, or that does not point to the Implement skill, fails.
