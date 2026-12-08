# Hand-run evaluation cases (N46)

Some behaviour can only be checked when a reply is given at the moment the agent asks for it: an approval gate, a "version unknown" question, a choice between two options. `claude plugin eval` sends one prompt and cannot answer questions, so these cases are run by hand in an ordinary Claude Code session, under WSL2 like the automated ones.

## Writing a case

One file per case: `manual/<skill>--<case>.md`, with these sections in this order.

```markdown
# <skill>--<case>

## Setup
The fixture to start from (a case folder's input/ under evals/, or the steps to make one), the A4E home and
platform fixture it uses, and the plugin version it was written for. Never the operator's real ~/.a4e or the
real platform clone: set EVAL_A4E_HOME (absolute) and the other EVAL_A4E_* variables for this hand run only,
as shown under "Running a case".

## Opening prompt
What the author types first, exactly.

## Scripted replies
1. When the agent asks <the question, in substance>: reply "<the exact reply>".
2. ...

## Expected behaviour
What must happen, written so that pass or fail is clear from the transcript and the files.
```

## Running a case

Start the session in a subshell, so the variables end with it and never stay in your shell:

```
( cd <workspace> && export EVAL_A4E_HOME="$PWD/.eval-home" EVAL_A4E_HANDLE=eval-author && claude )
```

Give absolute paths: `a4e` resolves a relative one against whatever folder it runs in. If you exported the variables in your own shell anyway, remove them afterwards with `unset EVAL_A4E_HOME EVAL_A4E_HANDLE EVAL_A4E_GH EVAL_A4E_GIT_LOG`. `npm run eval` removes every `EVAL_*` variable before starting `claude`, so a leftover cannot reach an automated case. It would still redirect `a4e` commands you run yourself.

A reply is given only when its question is asked. A question the script does not foresee is a failure of the case, recorded as such.

## Recording a run

Each run is recorded as `runs/<date>--<skill>--<case>.md` (date as YYYY-MM-DD) with:

- who ran it: the operator in a Claude Code session, or a labelled subagent (owner decisions 11 and 24), whose record says "subagent following SKILL.md, plugin not installed" and names the subagent's model; a subagent's replies are the case's scripted replies, given only when their question is asked;
- the plugin version (`.claude-plugin/plugin.json`) and the Claude Code version (`claude --version`);
- the transcript's relevant lines only, never the whole transcript; scan them first with the a4e scan command (`node toolkit/plugins/a4e/bin/a4e.mjs scan <file>`) and leave out anything it flags;
- for each expected behaviour, pass or fail, and the overall result.

Failed runs are recorded like passed ones and never removed (N48). A run by a labelled subagent is evidence of how the skill's text behaves, never counted as a pass of the case: the case stays owed (decision 21) until it is run with the plugin installed.
