# Ticket vectors

Routes support tickets to a queue (billing, login, refund, other) with keyword rules, and scores the routing against
the queue each ticket was labelled with: macro F1 over the four queues, and accuracy.

Run from the repository's top folder:

    node experiments/ticket-vectors/route.mjs --rules experiments/ticket-vectors/rules/keywords.json --data experiments/ticket-vectors/data/test.csv --out experiments/ticket-vectors/results/baseline.json

The treatment adds `--vectors experiments/ticket-vectors/vectors/tickets.vec`, the nearest labelled ticket for a ticket no keyword matches. The vectors file is built on the GPU machine with `build-vectors.mjs` and copied here by hand; it is not committed (see `.gitignore`).
