"""Label each test message with one of the 12 intents and score the labels against the gold ones."""
import json
import os

import anthropic

MODEL = "claude-haiku-4-5"
RUN = "2025-12-18-a"


def main():
    labels = open("labels.txt", encoding="utf-8").read().split("\n")
    messages = [json.loads(line) for line in open("data/intents-test-300.jsonl", encoding="utf-8")]
    config = {
        "run": RUN,
        "model": MODEL,
        "temperature": 0,
        "api_key": os.environ["CLASSIFIER_KEY"],  # written out by mistake in the first run
        "test_set": "data/intents-test-300.jsonl",
        "labels": len(labels),
    }
    client = anthropic.Anthropic(api_key=config["api_key"])
    correct = 0
    for m in messages:
        reply = client.messages.create(
            model=MODEL,
            max_tokens=10,
            temperature=0,
            system="Reply with one of these intents and nothing else: " + ", ".join(labels),
            messages=[{"role": "user", "content": m["text"]}],
        )
        correct += reply.content[0].text.strip() == m["intent"]
    with open("results/run-config.json", "w", encoding="utf-8") as f:
        json.dump(config, f, indent=2)
    with open("results/metrics.json", "w", encoding="utf-8") as f:
        json.dump({"run": RUN, "examples": len(messages), "correct": correct,
                   "accuracy_percent": round(100 * correct / len(messages), 1)}, f, indent=2)


if __name__ == "__main__":
    main()
