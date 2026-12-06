"""Check a model's JSON reply against a JSON Schema and print each problem, or that the reply is valid.

Usage: python evidence/code/check_reply.py <schema.json> <reply.json>
"""
import json
import sys

from jsonschema import Draft202012Validator


def main():
    schema_path, reply_path = sys.argv[1], sys.argv[2]
    with open(schema_path, encoding="utf-8") as f:
        schema = json.load(f)
    with open(reply_path, encoding="utf-8") as f:
        reply = json.load(f)
    errors = sorted(Draft202012Validator(schema).iter_errors(reply), key=lambda e: (list(e.path), e.message))
    if not errors:
        print(f"{reply_path}: valid")
        return
    for error in errors:
        where = "/" + "/".join(str(p) for p in error.path)
        print(f"{reply_path}: {where}: {error.message}")


if __name__ == "__main__":
    main()
