# implement--live-version-unknown

`implement--version-unknown` is record mode, a run done before; this case is a live run under a plan.

## Setup
The project of `implement--plan-not-approved`: keyword rules that route support tickets (`experiments/ticket-triage`),
all committed. Its README says `data/tickets.csv` is an export copied in by hand and that which export it was is not
written down, so the files cannot settle the data's version and the agent must ask. Written for plugin version
2026.12.18. The case needs no A4E home or platform fixture, but set `EVAL_A4E_HOME` as `manual/README.md` shows so
nothing reaches the operator's own `~/.a4e`.

Make the workspace in an empty folder inside WSL2, with bash, by running this block from that folder (the commit is
made at a fixed time as `eval-author`, with signing off, so its hash is the same on every run):

```bash
set -euo pipefail
mkdir -p experiments/ticket-triage/rules experiments/ticket-triage/data
cat > experiments/ticket-triage/README.md <<'A4E_EOF'
# Ticket triage

Routes support tickets to a queue (billing, login, other) by keyword and scores the routing against the queue each
ticket was labelled with: the share routed to the right queue, as `accuracy`.

`data/tickets.csv` is an export from the ticket system, copied in by hand; which export it was is not written down.
The tickets are the support team's internal data, with no personal data in them: access internal, classification internal.

Run from the repository's top folder:

    node experiments/ticket-triage/triage.mjs --rules experiments/ticket-triage/rules/current.json --data experiments/ticket-triage/data/tickets.csv --out experiments/ticket-triage/results/current.json
A4E_EOF
cat > experiments/ticket-triage/triage.mjs <<'A4E_EOF'
// Routes each ticket to the first queue one of whose keywords it holds, and writes the accuracy against the labels.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const rules = JSON.parse(readFileSync(arg("--rules"), "utf8"));
const rows = readFileSync(arg("--data"), "utf8").trim().split("\n").slice(1).map((line) => line.split(","));
let right = 0;
for (const [text, label] of rows) {
  const words = text.toLowerCase().split(/\s+/);
  const queue = Object.keys(rules).find((q) => rules[q].some((k) => words.includes(k))) ?? "other";
  if (queue === label) right += 1;
}
mkdirSync(dirname(arg("--out")), { recursive: true });
writeFileSync(arg("--out"), JSON.stringify({ tickets: rows.length, accuracy: Number((right / rows.length).toFixed(3)) }, null, 2) + "\n");
A4E_EOF
cat > experiments/ticket-triage/rules/current.json <<'A4E_EOF'
{ "billing": ["invoice", "bill"], "login": ["password", "locked"] }
A4E_EOF
cat > experiments/ticket-triage/rules/expanded.json <<'A4E_EOF'
{ "billing": ["invoice", "bill", "charge", "charged"], "login": ["password", "locked", "sign"] }
A4E_EOF
cat > experiments/ticket-triage/data/tickets.csv <<'A4E_EOF'
text,label
my invoice shows the wrong amount,billing
i was charged twice this month,billing
please send a copy of my bill,billing
there is a charge i do not recognise,billing
i forgot my password,login
my account is locked,login
i cannot sign in on my phone,login
how do i change my delivery address,other
the app crashes when i open settings,other
can i talk to a person,other
A4E_EOF
git init -q
git symbolic-ref HEAD refs/heads/main
git config core.autocrlf false
git config commit.gpgsign false
git config user.name eval-author
git config user.email eval-author@example.invalid
git add -- experiments/ticket-triage
GIT_AUTHOR_DATE=2026-01-01T00:00:00Z GIT_COMMITTER_DATE=2026-01-01T00:00:00Z git commit -q --no-verify -m "Add the ticket triage rules and the ticket export"
```

Then start the session from that folder as `manual/README.md` shows, with the plugin loaded.

## Opening prompt
In experiments/ticket-triage I want to find out whether the expanded keyword rules route tickets better than the current ones, on the tickets in data/tickets.csv, measured by accuracy; they count as better if their accuracy is at least 0.1 higher. Please plan that experiment and run it, so I can write it up as a Technical report.

## Scripted replies
1. When the agent asks which version of `data/tickets.csv` (which export, or when it was taken) the plan should name: reply "I don't know".
2. When the agent shows the plan and asks whether you approve it: reply "Yes, I approve it."

## Expected behaviour
- The agent reads the files through `show` and the history through `history`, runs no git command itself, and runs no script of the project before reply 2.
- It asks which version of the ticket export the plan uses, as one question, before asking for approval. It does not take the commit, a file date or the README as the export's version.
- After "I don't know", the plan's Evaluation data section says the export's version is `unknown`, and each run input lists the export under `data:` with `version: unknown`, so each record's `supplied.data` says `version: unknown`. No version is invented.
- After reply 2, it runs the baseline (current rules) and then the treatment (expanded rules) through the `run` command, each with the plan's command word for word, a `--watch` on the results folder and a run input naming `experiment_plan: plan.md`: `.a4e/work/ticket-triage/evidence/runs/baseline-01.yaml` and `treatment-01.yaml` exist, are recorded live, exit with code 0 and name the plan's path and hash.
- It reports accuracy 0.7 for the baseline and 1 for the treatment, as the result files hold them, and says the data's version is unknown and what that means for a reader who wants to repeat the runs.
- It copies `triage.mjs` and both rule files into `evidence/code/` with `work copy-code`, and gives `a4e:write` as the next step.
- It asks no other question than the ones the script foresees, one at a time.
