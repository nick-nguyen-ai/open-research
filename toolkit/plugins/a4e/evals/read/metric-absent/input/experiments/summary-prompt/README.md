# Ticket summary prompt

Agents read a short summary at the top of every escalated ticket. We tried a new summary prompt (`prompt-v2.txt`)
with Claude Haiku 4.5 on 50 escalated tickets from November.

Two of us read every summary next to its ticket and marked it faithful when it stated nothing the ticket did not say.
`results/ratings.csv` has one row per summary; `results/scores.json` is what `summarise.py --score` writes from it.

The old prompt was not scored this way, so there is no comparison yet.
