"""Classify labelled support emails with one prompt and write the accuracy to results/metrics.json."""
import json

import anthropic

MODEL = "claude-haiku-4-5"
INTENTS = ["billing", "delivery", "returns", "account", "other"]


def classify(client, prompt, email):
    reply = client.messages.create(
        model=MODEL,
        max_tokens=10,
        temperature=0,
        system=prompt,
        messages=[{"role": "user", "content": email["text"]}],
    )
    answer = reply.content[0].text.strip().lower()
    return answer if answer in INTENTS else "other"
