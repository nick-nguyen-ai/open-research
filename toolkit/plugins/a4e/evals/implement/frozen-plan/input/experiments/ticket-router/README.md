# Ticket router

Routes support tickets to a queue (billing, login, refund, other) with keyword rules, and scores the routing against
the queue each ticket was labelled with: macro F1 over the four queues, and accuracy.

Run from the repository's top folder:

    node experiments/ticket-router/route.mjs --rules experiments/ticket-router/rules/keywords.json --data experiments/ticket-router/data/test.csv --out experiments/ticket-router/results/baseline.json

`data/dev.csv` is the development split the expanded rules were written on; `data/test.csv` is held out.
