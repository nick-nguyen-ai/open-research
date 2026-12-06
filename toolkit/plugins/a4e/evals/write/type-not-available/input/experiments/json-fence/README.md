# JSON reply check

`ask.py` sends one invoice-extraction request to Claude Haiku 4.5 with a system prompt that asks for raw JSON, and
saves the request, the model and stop reason the response names, and the reply text to the file given with `--out`.
It prints whether the reply text parses as JSON.

Run from this folder, with `ANTHROPIC_API_KEY` set:

    python ask.py --prompt prompts/extract.txt --out results/reply-2026-11-26.txt
