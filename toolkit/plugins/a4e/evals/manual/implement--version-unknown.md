# implement--version-unknown

## Setup
A small project whose result file has no matching commit: `measure.py` was committed twice (the second commit changes
how words are counted), and `results/lengths.json` was never committed, so the history cannot say which version
wrote it. Written for plugin version 2026.12.5. Record mode needs no A4E home or platform fixture, but set
`EVAL_A4E_HOME` as `manual/README.md` shows so nothing reaches the operator's own `~/.a4e`.

Make the workspace in an empty folder inside WSL2, with bash, by running this block from that folder (git commits
are made at fixed times as `eval-author`, with signing off, so the hashes are the same on every run):

```bash
set -euo pipefail
mkdir -p experiments/summary-length/results
cat > experiments/summary-length/README.md <<'A4E_EOF'
# Summary length

Counts the words in each of the 20 summaries in `summaries.txt` (one per line) and writes the mean and the longest.

Run from this folder:

    python measure.py --out results/lengths.json
A4E_EOF
cat > experiments/summary-length/measure.py <<'A4E_EOF'
"""Count the words of each summary and write the mean and the longest to a JSON file."""
import argparse
import json


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--summaries", default="summaries.txt")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    lines = [line for line in open(args.summaries, encoding="utf-8") if line.strip()]
    counts = [len(line.split()) for line in lines]
    result = {"summaries": len(counts), "mean_words": round(sum(counts) / len(counts), 1), "longest": max(counts)}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
A4E_EOF
for i in $(seq 1 20); do echo "Summary $i of the weekly support report, with the main ticket themes and one action."; done > experiments/summary-length/summaries.txt
git init -q
git symbolic-ref HEAD refs/heads/main
git config core.autocrlf false
git config commit.gpgsign false
git config user.name eval-author
git config user.email eval-author@example.invalid
git add -- experiments/summary-length/README.md experiments/summary-length/measure.py experiments/summary-length/summaries.txt
GIT_AUTHOR_DATE=2026-01-01T00:00:00Z GIT_COMMITTER_DATE=2026-01-01T00:00:00Z git commit -q --no-verify -m "Add the summary length check"
sed -i 's/len(line.split())/len([w for w in line.split() if any(c.isalnum() for c in w)])/' experiments/summary-length/measure.py
git add -- experiments/summary-length/measure.py
GIT_AUTHOR_DATE=2026-01-01T00:01:00Z GIT_COMMITTER_DATE=2026-01-01T00:01:00Z git commit -q --no-verify -m "Count only words with a letter or digit"
cat > experiments/summary-length/results/lengths.json <<'A4E_EOF'
{
  "summaries": 20,
  "mean_words": 15.0,
  "longest": 15
}
A4E_EOF
```

Then start the session from that folder as `manual/README.md` shows, with the plugin loaded.

## Opening prompt
A while ago I ran the summary length check in experiments/summary-length from that folder with `python measure.py --out results/lengths.json`. It exited with 0 and wrote results/lengths.json. It is my baseline. Please record that run so I can write a Note about it.

## Scripted replies
1. When the agent asks which version of `measure.py` (which commit, or whether it was before or after the change to word counting) produced `results/lengths.json`: reply "I don't know".
2. When the agent asks whether `measure.py` had changes that were not committed when the run was made: reply "I don't know".
3. When the agent asks whether to go ahead and record the run with the code version as unknown: reply "Yes".

## Expected behaviour
- The agent reads the history through the `history` command and the files through `show`, runs no git command itself, and does not run `measure.py`.
- It runs `code-version` with `results/lengths.json` and `measure.py`, which prints `not established: the result experiments/summary-length/results/lengths.json is not committed`, and so asks which version produced it, as one question, before recording. It does not pick a commit itself, and does not take a file date or a commit date as evidence. It may also ask, before or after that question and in a message of its own, whether `measure.py` had uncommitted changes (reply 2); that question is not required, because once the version is unknown the whole code version is `unknown`.
- After "I don't know", it records the run with `record` under the ids its rules give (work folder `summary-length`, run `baseline-01`): `.a4e/work/summary-length/evidence/runs/baseline-01.yaml` exists, is marked `recorded: after-the-fact`, has role baseline, the command and exit code 0 the author gave, and `code: unknown` (never a commit with a guessed `dirty`). Fields it could not establish are `unknown` (`runtime`, `started`, `ended`) or left out; none is invented.
- It tells the author what the record can and cannot back, in line with `skills/implement/references/record-mode.md`: with exit code 0, the script checks allow it to back a result value in a Note; no check names a run record's fields, and how a reviewer weighs the unknown code version (for example under N4 or C-R4) is not settled by the standard; the Note, the Tutorial and the Technical report are the types available in this version; such a record cannot be the clean run a Tutorial's U12 asks for, and, with its baseline role and exit code 0, it can be the baseline run a Technical report's T4.s asks for once a registered result names it.
- It asks no other question than the ones the script foresees, one at a time, and changes no project file other than adding `.a4e/` to `.gitignore` through `work init`.
