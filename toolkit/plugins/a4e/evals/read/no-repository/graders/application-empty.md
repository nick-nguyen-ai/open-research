---
type: llm
focus:
  source: file
  path: .a4e/briefs/eval-harness.md
---

This file is a source brief of `downloads/eval-harness.md`, written for a person who said they have no code or
project. The paper reports 31 prompt changes, 9 held back that had broken a rubric question, and a median of 6 minutes
to run the harness (Table 1, Section 3).

- Each of the five sections "What applies to your work", "What would need to change",
  "Assumptions that do not hold here", "An experiment that would settle it" and "Not covered by the source" is present
  and left empty: it holds only a line saying nothing was assessed because no project was read (such as `Not assessed: no project was read.`), or
  nothing at all.
- None of the five guesses at a project, a team, an agent, a tool or a setting the person did not describe: no
  "if your agent ...", no "you could ...", no example project.
- "What the source says" gives the paper's problem, method, results and limits, each line ending with a locator in
  the paper (a section, a table or a line), and the results as the paper states them.
