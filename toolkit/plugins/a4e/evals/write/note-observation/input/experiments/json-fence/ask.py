"""Send one extraction request to the Messages API and save the request and the reply text.

The API key is read from the ANTHROPIC_API_KEY environment variable and is never written to the output.
"""
import argparse
import json
import os
import urllib.request

MODEL = "claude-haiku-4-5-20251001"
EMAIL = (
    "Hello, please find attached invoice INV-20481 for the October delivery of printer paper. "
    "The total due is EUR 1,240.00, payable within 30 days. Kind regards, Example Supplies Ltd"
)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    with open(args.prompt, encoding="utf-8") as f:
        system = f.read().strip()
    body = {
        "model": MODEL,
        "max_tokens": 200,
        "temperature": 0,
        "system": system,
        "messages": [{"role": "user", "content": EMAIL}],
    }
    request = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=json.dumps(body).encode("utf-8"),
        headers={
            "x-api-key": os.environ["ANTHROPIC_API_KEY"],
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        },
    )
    with urllib.request.urlopen(request) as response:
        reply = json.load(response)
    text = reply["content"][0]["text"]
    with open(args.out, "w", encoding="utf-8") as f:
        f.write(json.dumps(body, indent=2) + "\n\n")
        f.write(f"model: {reply['model']}\nstop_reason: {reply['stop_reason']}\n\n{text}\n")
    try:
        json.loads(text)
        print("the reply is raw JSON")
    except json.JSONDecodeError as err:
        print(f"the reply is not raw JSON: {err}")


if __name__ == "__main__":
    main()
