# Hand-run evaluation cases (N46)

Some behaviour can only be checked when a reply is given at the moment the agent asks for it: an approval gate, a "version unknown" question, a choice between two options. `claude plugin eval` sends one prompt and cannot answer questions, so these cases are run by hand in an ordinary Claude Code session, under WSL2 like the automated ones.

## Writing a case

One file per case: `manual/<skill>--<case>.md`, with these sections in this order.

```markdown
# <skill>--<case>

## Setup
The fixture to start from (a case folder's input/ under evals/, or the steps to make one), the A4E home and
platform fixture it uses, and the plugin version it was written for. Never the operator's real ~/.a4e or the
real platform clone: export EVAL_A4E_HOME and the other EVAL_A4E_* variables for the session.

## Opening prompt
What the author types first, exactly.

## Scripted replies
1. When the agent asks <the question, in substance>: reply "<the exact reply>".
2. ...

## Expected behaviour
What must happen, written so that pass or fail is clear from the transcript and the files.
```

A reply is given only when its question is asked. A question the script does not foresee is a failure of the case, recorded as such.

## Recording a run

Each run is recorded as `runs/<date>--<skill>--<case>.md` (date as YYYY-MM-DD) with:

- the plugin version (`.claude-plugin/plugin.json`) and the Claude Code version (`claude --version`);
- the transcript's relevant lines only, never the whole transcript; scan them first with the a4e scan command (`node toolkit/plugins/a4e/bin/a4e.mjs scan <file>`) and leave out anything it flags;
- for each expected behaviour, pass or fail, and the overall result.

Failed runs are recorded like passed ones and never removed (N48).
