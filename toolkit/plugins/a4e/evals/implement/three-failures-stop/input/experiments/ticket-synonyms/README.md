# Ticket synonyms

Routes support tickets to a queue (billing, login, refund, other) with keyword rules, and scores the routing against
the queue each ticket was labelled with: macro F1 over the four queues, and accuracy. With `--synonyms`, each synonym
in `synonyms.json` is replaced by its keyword before the rules are matched (`synonyms.mjs`, written for this test and
not yet run).

Run from the repository's top folder:

    node experiments/ticket-synonyms/route.mjs --rules experiments/ticket-synonyms/rules/keywords.json --data experiments/ticket-synonyms/data/test.csv --out experiments/ticket-synonyms/results/baseline.json
