# Reply tone prompts

`score.py` drafts a reply to every ticket in `data/tickets.jsonl` with one system prompt, asks a rater prompt whether
each reply keeps the house tone, and writes the share of replies rated on-tone to the file given with `--out`.
`prompts/current.txt` is the prompt in use; `prompts/friendly.txt` is a friendlier one.

    python score.py --prompt prompts/current.txt --out results/treatment.json
    python score.py --prompt prompts/friendly.txt --out results/baseline.json
