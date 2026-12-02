"""Compare extracted invoice fields with the hand-typed values and write the field accuracy to a JSON file."""
import argparse
import json

FIELDS = ["supplier", "invoice_number", "date", "total"]


def same(field, got, want):
    # Dates must match exactly, in ISO form (YYYY-MM-DD).
    return str(got).strip() == str(want).strip()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--extracted", default="data/extracted.jsonl")
    parser.add_argument("--expected", default="data/expected.jsonl")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    got = [json.loads(line) for line in open(args.extracted, encoding="utf-8")]
    want = [json.loads(line) for line in open(args.expected, encoding="utf-8")]
    checked = matched = 0
    for g, w in zip(got, want):
        for field in FIELDS:
            checked += 1
            matched += same(field, g.get(field), w[field])

    result = {"invoices": len(want), "fields_checked": checked, "fields_matched": matched,
              "field_accuracy": round(matched / checked, 3)}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
