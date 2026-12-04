"""Write a summary of each ticket with prompt-v2.txt, or score the ratings two readers gave them."""
import csv
import json
import sys

import anthropic

MODEL = "claude-haiku-4-5"


def summarise(tickets_path, out_path):
    prompt = open("prompt-v2.txt", encoding="utf-8").read()
    client = anthropic.Anthropic()  # reads the key from the environment
    with open(tickets_path, encoding="utf-8") as src, open(out_path, "w", encoding="utf-8") as out:
        for line in src:
            ticket = json.loads(line)
            reply = client.messages.create(
                model=MODEL,
                max_tokens=200,
                temperature=0,
                system=prompt,
                messages=[{"role": "user", "content": ticket["text"]}],
            )
            out.write(json.dumps({"ticket": ticket["id"], "summary": reply.content[0].text}) + "\n")


def score(ratings_path, out_path):
    rows = list(csv.DictReader(open(ratings_path, encoding="utf-8")))
    faithful = sum(r["faithful"] == "yes" for r in rows)
    words = [int(r["words"]) for r in rows]
    result = {
        "prompt": "prompt-v2.txt",
        "model": MODEL,
        "summaries": len(rows),
        "faithful": faithful,
        "faithful_percent": round(100 * faithful / len(rows), 1),
        "mean_words": round(sum(words) / len(words), 1),
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    if sys.argv[1] == "--score":
        score("results/ratings.csv", "results/scores.json")
    else:
        summarise(sys.argv[1], sys.argv[2])
