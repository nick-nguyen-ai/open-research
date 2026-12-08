# Ticket keywords

Routes support tickets to a queue (billing, login, refund, other) with keyword rules, and scores the routing against
the queue each ticket was labelled with: macro F1 over the four queues, and accuracy.

Run from the repository's top folder:

    node experiments/ticket-keywords/route.mjs --rules experiments/ticket-keywords/rules/keywords.json --data experiments/ticket-keywords/data/test.csv --out experiments/ticket-keywords/results/baseline.json
