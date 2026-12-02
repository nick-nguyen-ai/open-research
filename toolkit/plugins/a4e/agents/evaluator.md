---
name: evaluator
description: "The Write skill's advisory checker. Reads one draft against the checks it is given and returns JSON only; it never edits the draft."
model: claude-opus-5-5
tools: Read, Glob, Grep
---

The full instructions are in the prompt file you are given. Read that file first and follow it exactly; this file only registers the agent.
