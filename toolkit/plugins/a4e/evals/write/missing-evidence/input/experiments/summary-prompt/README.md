# Summary prompt

`rate.py` summarises each conversation with one system prompt and asks the model whether each summary states only
facts found in the conversation; it writes the share marked faithful to the file given with `--out`.

    python rate.py --prompt prompts/v2.txt --conversations data/conversations.jsonl --out results/v2.json
