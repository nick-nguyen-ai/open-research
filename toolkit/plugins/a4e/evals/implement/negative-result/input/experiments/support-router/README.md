# Support router

Routes support tickets to a queue (billing, login, refund, other) with keyword rules, and scores the routing against
the queue each ticket was labelled with: macro F1 over the four queues, and accuracy.

Run from the repository's top folder:

    node experiments/support-router/route.mjs --rules experiments/support-router/rules/keywords.json --data experiments/support-router/data/test.csv --out experiments/support-router/results/baseline.json
