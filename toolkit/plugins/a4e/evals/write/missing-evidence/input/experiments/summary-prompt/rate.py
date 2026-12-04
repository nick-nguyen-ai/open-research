"""Summarise each conversation with one prompt and score the share of summaries the rater marks faithful.

Usage: python rate.py --prompt prompts/v2.txt --conversations data/conversations.jsonl --out results/v2.json
"""
import argparse
import json

import anthropic

MODEL = "claude-haiku-4-5-20251001"
RATER = "Does the summary state only facts found in the conversation? Answer yes or no."


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--conversations", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    with open(args.prompt, encoding="utf-8") as f:
        system = f.read().strip()
    with open(args.conversations, encoding="utf-8") as f:
        conversations = [json.loads(line) for line in f if line.strip()]
    client = anthropic.Anthropic()
    faithful = 0
    for conversation in conversations:
        summary = client.messages.create(
            model=MODEL, max_tokens=150, temperature=0, system=system,
            messages=[{"role": "user", "content": conversation["text"]}],
        ).content[0].text
        answer = client.messages.create(
            model=MODEL, max_tokens=5, temperature=0, system=RATER,
            messages=[{"role": "user", "content": f"Conversation:\n{conversation['text']}\n\nSummary:\n{summary}"}],
        ).content[0].text
        if answer.strip().lower().startswith("yes"):
            faithful += 1
    result = {"prompt": args.prompt, "model": MODEL, "faithful_percent": round(100 * faithful / len(conversations))}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
