# Ticket stemming

Routes support tickets to a queue (billing, login, refund, other) with keyword rules, and scores the routing against
the queue each ticket was labelled with: macro F1 over the four queues, and accuracy.

Run from the repository's top folder:

    node experiments/ticket-stemming/route.mjs --rules experiments/ticket-stemming/rules/keywords.json --data experiments/ticket-stemming/data/test.csv --out experiments/ticket-stemming/results/baseline.json
