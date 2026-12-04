# Language detection check

Each ticket in the sample has a hand-marked language code. The model is asked for the language code only.

```python
import json
import anthropic

client = anthropic.Anthropic()
tickets = [json.loads(line) for line in open("sample-400.jsonl", encoding="utf-8")]
len(tickets)
```

    400

```python
def detect(text):
    reply = client.messages.create(
        model="claude-haiku-4-5",
        max_tokens=5,
        temperature=0,
        system="Reply with the ISO 639-1 code of the language the message is written in, and nothing else.",
        messages=[{"role": "user", "content": text}],
    )
    return reply.content[0].text.strip().lower()

answers = [detect(t["text"]) for t in tickets]
correct = sum(a == t["language"] for a, t in zip(answers, tickets))
print(f"correct: {correct} of {len(tickets)}")
print(f"accuracy: {100 * correct / len(tickets):.1f}%")
```

    correct: 364 of 400
    accuracy: 91.0%

Most errors are between Norwegian and Danish, and between Spanish and Catalan.
