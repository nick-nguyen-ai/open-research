# Ticket routing prompts

`route.py` routes every ticket in `data/tickets.jsonl` with one system prompt and writes the share routed to the
expected queue to the file given with `--out`. `prompts/v1.txt` is the prompt in use; `prompts/v2.txt` is a
longer prompt that describes each team.

    python route.py --prompt prompts/v1.txt --tickets data/tickets.jsonl --out results/v1.json
    python route.py --prompt prompts/v2.txt --tickets data/tickets.jsonl --out results/v2.json
