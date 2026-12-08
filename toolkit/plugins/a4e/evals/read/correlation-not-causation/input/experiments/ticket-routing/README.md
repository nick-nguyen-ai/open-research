# Ticket routing prompt

We route each incoming support ticket to one of six queues (billing, login, shipping, returns, product question,
other) with Claude Haiku 4.5 at temperature 0. The prompt, `prompts/routing.txt`, gives three example tickets for
each queue.

`results/run.json` holds its accuracy on 200 labelled tickets from October. The tickets are in
`data/october-200.jsonl`, which is not committed because it holds customer text.
