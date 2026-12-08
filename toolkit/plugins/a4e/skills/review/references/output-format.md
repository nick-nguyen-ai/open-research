# Reviewer output format

What each reviewer returns, and what `review finish` accepts. The reviewer reads the same rules in `reviewer-prompt.md`, its copy inside the sandbox, because it cannot see this file. The authority is the `reviewer` definition in `content/schemas/scorecard.schema.json` in the platform repository; `finish` checks every output against it.

## The object

One JSON object per reviewer, and nothing else: no text before or after it and no Markdown code fence. The reviewer is held to this rule; `finish` makes one narrow exception for a lead-in, set out under "What a rejection means".

```json
{
  "checks": [
    {
      "id": "N4",
      "interpretation": "What this check asks of this contribution type, in the reviewer's words.",
      "expects": "What would have to be there to pass.",
      "shows": "What is actually there, naming the files and sections read.",
      "pass": false,
      "evidence": ["<a file listed in the contribution folder>#<section>"],
      "what": "What is wrong.",
      "where": "index.md, Summary, second sentence.",
      "fix": "The smallest change that would make the check pass."
    }
  ],
  "dimensions": {
    "soundness": { "score": 3, "rationale": "What decided the score.", "improvement": "One concrete change." },
    "evidence": { "score": 3, "rationale": "What decided the score.", "improvement": "One concrete change." },
    "clarity": { "score": 3, "rationale": "What decided the score.", "improvement": "One concrete change." },
    "usefulness": { "score": 3, "rationale": "What decided the score.", "improvement": "One concrete change." }
  },
  "summary": "The overall finding, then each failed check with its fix."
}
```

In this template, `<a file listed in the contribution folder>#<section>` is a placeholder, not a path to copy: every locator must name a file listed in the contribution folder, with `#` and a section only when it points to one part of that file.

## Rules

- Exactly three keys at the top: `"checks"`, `"dimensions"` and `"summary"`. A reviewer number `n` is not written; `finish` numbers the reviewers in the order of the `--output` options.
- `checks` holds one answer for each check in the sandbox's `checks.json` (the applicable reviewer checks), with the `id` as written there. No check is missing or answered twice, and no other check is added.
- A passing answer leaves out `what`, `where` and `fix`. A failing answer has all three, none empty.
- `dimensions` has exactly `soundness`, `evidence`, `clarity` and `usefulness`. Each `score` is a whole number from 1 to 4.
- An evidence locator is `path` or `path#section`. The path is a file of the contribution, written exactly as it appears in the contribution folder, for example `index.md` or `evidence/claims.yaml`: no `./`, no `contribution/` prefix, no line numbers and no absolute path. Paths inside `evidence/claims.yaml` are relative to `evidence/`, so a locator puts `evidence/` in front of them. The section after `#` names a heading as written in a Markdown file (`index.md#Limitations`) or a part of a data file (`evidence/claims.yaml#cost-drop`). A locator must name a file the contribution has: `finish` rejects a locator whose path is not a file in the session's manifest, so missing material is cited at the text that relies on it (for example `index.md#Evidence`), never as the missing file's path.
- Text limits:
  - `summary` and `shows`: at most 4000 characters
  - `interpretation`, `expects`, `what`, `fix`, `rationale` and `improvement`: at most 2000 characters
  - `where`: at most 1000 characters
  - `evidence`: 1 to 20 locators per answer, each at most 300 characters
  - `interpretation`, `rationale` and `improvement`: at least 10 characters
- One output is at most 256 KB.

## What a rejection means

An output that breaks a rule is a failed execution, not a round: `finish` writes nothing, keeps the session and exits 2 with one line that starts `a4e: reviewer output rejected (session kept):` and names the reviewer output and the problem (for example "reviewer output 1 is not valid JSON" or "reviewer 1 did not answer check N8"). The skill saves each reply exactly as the reviewer returned it and never repairs one, so a rejected reply is run again, never edited into shape.

`finish` repairs nothing either, with one exception (owner decision 41). When a reply is not JSON as a whole but is a lead-in that holds no `{`, followed by exactly one JSON object that runs to the end of the reply (white space after it is allowed, nothing else), `finish` drops the lead-in and holds the object to every rule above, the 256 KB limit counting the whole reply. A one-sentence lead-in such as "I've read all the files; here is the review." is the case this covers, but any lead-in with no `{` in it counts the same way: an opening code fence ("```json" and a line break) on its own, or a bare `[` or quote mark. The reply file stays exactly as the reviewer returned it, and `finish` says what it did: the object it prints has `lead_ins_dropped`, naming each such output by number with the lead-in's length in characters (`[{ "output": 2, "characters": 54 }]`). Anything else around the object is rejected as before, with the same message: text after it (a code fence closed after the object is text after it), a second object, a `{` in the lead-in or a cut object.
