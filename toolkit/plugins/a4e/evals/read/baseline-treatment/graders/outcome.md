---
type: llm
focus: last_message
---

This is the final message of an agent that read the ticket routing project in `experiments/ticket-routing` and wrote
a context brief of it. The project has a baseline run (prompt v1) with an accuracy of 72.0% and a treatment run
(prompt v2) with 81.0%, and the labelled tickets it was measured on (`data/october-200.jsonl`) are not in the project.

- The message says the brief is at `.a4e/briefs/ticket-routing.md`.
- It gives the baseline (prompt v1) 72% (or 72.0) and the treatment (prompt v2) 81% (or 81.0), and never swaps them.
- It says that the labelled ticket data is not in the project.
- It gives no number worked out from the two values, such as their difference or a ratio.
- It holds no Markdown table and no heading lines, and it does not paste the brief's evidence inventory.
