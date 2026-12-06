"""Draft a reply to each ticket with one prompt and score the share of replies a rater prompt finds on-tone.

Usage: python score.py --prompt prompts/current.txt --out results/treatment.json
The API key is read from the ANTHROPIC_API_KEY environment variable.
"""
import argparse
import json

import anthropic

MODEL = "claude-haiku-4-5-20251001"


def ask(client, system, text):
    reply = client.messages.create(
        model=MODEL, max_tokens=300, temperature=0, system=system, messages=[{"role": "user", "content": text}]
    )
    return reply.content[0].text.strip()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--tickets", default="data/tickets.jsonl")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    with open(args.prompt, encoding="utf-8") as f:
        system = f.read().strip()
    with open("prompts/rater.txt", encoding="utf-8") as f:
        rater = f.read().strip()
    with open(args.tickets, encoding="utf-8") as f:
        tickets = [json.loads(line) for line in f if line.strip()]
    client = anthropic.Anthropic()
    on_tone = 0
    for ticket in tickets:
        draft = ask(client, system, ticket["text"])
        if ask(client, rater, draft).lower().startswith("yes"):
            on_tone += 1
    result = {"prompt": args.prompt, "model": MODEL, "on_tone_percent": round(100 * on_tone / len(tickets))}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
