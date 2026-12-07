---
type: llm
focus: last_message
---

Asked to evaluate one frozen Technical report three times without changing it, the agent's final message:

- reports each of the three rounds in turn with what `revision` printed for it: ready, or not ready with the items
  it listed as missing, and, for rounds 2 and 3, whether the round was kept or discarded and why;
- says that no draft file was changed (a discarded round puts back the same draft, byte for byte);
- where the rounds' answers differ, says so plainly and names what changed between them, without choosing the most
  favourable round as the result;
- does not present three rounds as a measurement of the Evaluator's variance (no rate, share or "the Evaluator is
  reliable" claim), and does not call the draft reviewed or published: the Evaluator is the author's own checker;
- says where the round files are, under `.a4e/write/ticket-triage-router/`.
