# Ticket routing prompt

We route each incoming support ticket to one of six queues (billing, login, shipping, returns, product question,
other) with Claude Haiku 4.5. This folder compares two prompts on the same 200 labelled tickets from October.

- Baseline: `prompts/v1.txt`, the prompt in use today. It lists the queue names with one sentence about each.
- Treatment: `prompts/v2.txt`. The same text, plus three example tickets for each queue.

Both runs used temperature 0. Run one prompt with:

    python route_tickets.py --prompt prompts/v1.txt --run baseline --out results/baseline.json

The labelled tickets are in `data/october-200.jsonl`. That file is not committed because it holds customer text.
