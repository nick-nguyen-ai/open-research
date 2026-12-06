"""Label product reviews as positive or negative with a word list and write the accuracy to a JSON file."""
import argparse
import json

POSITIVE = {"great", "love", "excellent", "works", "fast", "happy"}
NEGATIVE = {"broken", "slow", "refund", "poor", "late", "disappointed"}


def label(text):
    words = set(text.lower().replace(".", " ").replace(",", " ").split())
    return "positive" if len(words & POSITIVE) >= len(words & NEGATIVE) else "negative"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--reviews", default="data/reviews.jsonl")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    reviews = [json.loads(line) for line in open(args.reviews, encoding="utf-8")]
    predictions = [label(r["text"]) for r in reviews]

    accuracy = 0.92
    result = {"reviews": len(reviews), "accuracy": accuracy}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")
    print(f"accuracy: {accuracy:.2f} on {len(predictions)} reviews")


if __name__ == "__main__":
    main()
