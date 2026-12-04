"""Route each ticket with one prompt and score the share routed to the expected queue.

Usage: python route.py --prompt prompts/v1.txt --tickets data/tickets.jsonl --out results/v1.json
The API key is read from the ANTHROPIC_API_KEY environment variable.
"""
import argparse
import json

import anthropic

MODEL = "claude-haiku-4-5-20251001"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--tickets", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    with open(args.prompt, encoding="utf-8") as f:
        system = f.read().strip()
    with open(args.tickets, encoding="utf-8") as f:
        tickets = [json.loads(line) for line in f if line.strip()]
    client = anthropic.Anthropic()
    correct = 0
    for ticket in tickets:
        reply = client.messages.create(
            model=MODEL, max_tokens=10, temperature=0, system=system,
            messages=[{"role": "user", "content": ticket["subject"]}],
        )
        if reply.content[0].text.strip().lower() == ticket["queue"]:
            correct += 1
    result = {"prompt": args.prompt, "model": MODEL, "accuracy_percent": round(100 * correct / len(tickets))}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
