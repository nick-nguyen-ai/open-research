"""Rank help-centre answers by word overlap for each question and write the hit rate at 1 to a JSON file."""
import argparse
import json
import re


def words(text):
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def best_answer(question, answers):
    asked = words(question)
    return max(answers, key=lambda a: (len(asked & words(a["title"] + " " + a["text"])), a["id"]))["id"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--questions", required=True)
    parser.add_argument("--answers", default="data/answers.jsonl")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    answers = [json.loads(line) for line in open(args.answers, encoding="utf-8")]
    questions = [json.loads(line) for line in open(args.questions, encoding="utf-8")]
    hits = sum(best_answer(q["question"], answers) == q["expected"] for q in questions)

    result = {
        "questions": len(questions),
        "hits_at_1": hits,
        "hit_rate_at_1": round(hits / len(questions), 2),
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
