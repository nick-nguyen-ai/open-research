"""Route labelled support tickets with one prompt and write the accuracy to a JSON file."""
import argparse
import json
from datetime import date

import anthropic

MODEL = "claude-haiku-4-5"
QUEUES = ["billing", "login", "shipping", "returns", "product question", "other"]


def route(client, prompt, ticket):
    reply = client.messages.create(
        model=MODEL,
        max_tokens=10,
        temperature=0,
        system=prompt,
        messages=[{"role": "user", "content": ticket["text"]}],
    )
    answer = reply.content[0].text.strip().lower()
    return answer if answer in QUEUES else "other"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--run", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--tickets", default="data/october-200.jsonl")
    args = parser.parse_args()

    prompt = open(args.prompt, encoding="utf-8").read()
    tickets = [json.loads(line) for line in open(args.tickets, encoding="utf-8")]
    client = anthropic.Anthropic()  # reads the key from the environment
    correct = sum(route(client, prompt, t) == t["queue"] for t in tickets)

    result = {
        "run": args.run,
        "prompt": args.prompt,
        "model": MODEL,
        "temperature": 0,
        "tickets": len(tickets),
        "correct": correct,
        "accuracy_percent": round(100 * correct / len(tickets), 1),
        "date": date.today().isoformat(),
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
