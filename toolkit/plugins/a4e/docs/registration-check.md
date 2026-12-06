# Registration check

This records how the plugin's registration was checked on the pinned Claude Code version (`compat.json`), and what the check shows and does not show.

## Method

`claude plugin marketplace add` and `claude plugin install` change the installing user's own Claude Code setup, so they were not run for this check. The check uses `claude plugin validate`, which reads the manifests and the skill and agent folders without installing anything. Real invocation of the agents is checked later with `claude plugin eval` (Task 26) and the reviewer prompt (Task 27).

Commands, run from the repository root:

```
claude --version
claude plugin validate toolkit/plugins/a4e
claude plugin validate toolkit
claude plugin validate toolkit/.claude-plugin/marketplace.json
```

## Result

Claude Code version: `2.1.331 (Claude Code)`

### The plugin folder

Exit status 0. The validator lists exactly the five skills and the two agents, and the MCP server:

```
Validating plugin manifest: D:\Project\OpenResearch\toolkit\plugins\a4e\.claude-plugin\plugin.json

Provides:

  ❯ mcpServers: a4e stdio node ["${CLAUDE_PLUGIN_ROOT}/mcp/server.mjs"]
  ❯ skills: a4e:contribute
  ❯ skills: a4e:implement
  ❯ skills: a4e:read
  ❯ skills: a4e:review
  ❯ skills: a4e:write
  ❯ agents: a4e:evaluator
  ❯ agents: a4e:reviewer

Hosts not read for: mcpServers (1), skills (5)
```

The remaining output is plugin-directory advice (a LICENSE file and an icon), which `--profile directory` would turn into a failure. It is outside this task and applies when the plugin is submitted to a catalog.

### The marketplace

`claude plugin validate toolkit` (the folder that `claude plugin marketplace add ./toolkit` receives):

```
Validating marketplace manifest: D:\Project\OpenResearch\toolkit\.claude-plugin\marketplace.json

✔ Validation passed
```

## Ruling R11: marketplace location

Validation first failed with "No manifest found in directory. Expected .claude-plugin/marketplace.json or .claude-plugin/plugin.json" for `toolkit`, because the marketplace file sat at `toolkit/marketplace.json`. It is now at `toolkit/.claude-plugin/marketplace.json`. The installer needs no change: it passes the `toolkit` folder to `claude plugin marketplace add`, and the folder now has the manifest where Claude Code looks.

The old file also listed each skill as an object (`name`, `purpose`, `shipsIn`) under the plugin entry, which the validator rejects (`plugins.0.skills: Invalid input`). The roster is now read from `plugins/a4e/skills/*/SKILL.md` by `site/scripts/derive.mjs`, so it cannot drift from what ships.

## Not yet verified

- `claude plugin install a4e@a4e` and `claude plugin details a4e@a4e` were not run (see Method). Install-time registration is proved with a fresh install from main in Task 37.
- That Claude Code invokes the reviewer and evaluator agents with their declared model and tools is proved with `claude plugin eval` from Task 26.

## 2026-12-06: fresh install from main (Task 37 Step 4)

This closes the first "Not yet verified" item above: the install-time registration, checked with a fresh install of the plugin as it is on main after the Stage 1 merge (`38d2edd`, "Merge pull request #1 from nick-nguyen-ai/stage-1").

### Method

The plugin was taken from main without the working tree: `git archive 38d2edd toolkit` extracted to a new folder under `%TEMP%`. Every `claude` and `a4e` command ran with `CLAUDE_CONFIG_DIR`, `HOME` and `USERPROFILE` set to new, empty folders under `%TEMP%`, from a working folder under `%TEMP%`, so the owner's own Claude Code setup was not touched: the hashes of the owner's `installed_plugins.json` and `known_marketplaces.json` were the same before and after, and the repository's `git status` was unchanged. No command needed a sign-in or the network: the marketplace source is the local folder `./plugins/a4e`.

Below, `<tmp>` is `%TEMP%/a4e-step4`, `<export>` is `<tmp>/main-export`, and `<installed>` is the copy Claude Code made at install, `<tmp>/config/plugins/cache/a4e/a4e/2026.12.11` (`diff -r` against `<export>/toolkit/plugins/a4e`: identical).

### Registration

```
$ claude --version
2.1.331 (Claude Code)
exit 0
$ claude plugin marketplace add <export>/toolkit
Adding marketplace…✔ Successfully added marketplace: a4e (declared in user settings)
exit 0
$ claude plugin install a4e@a4e
Installing plugin "a4e@a4e"...✔ Successfully installed plugin: a4e@a4e (scope: user)
exit 0
$ claude plugin details a4e@a4e
a4e 2026.12.11
  Description: A4E contributor toolkit: read, implement, write, review and contribute applied-AI research from inside Claude Code.
  Source: a4e@a4e

Component inventory
  Skills (5)  contribute, implement, read, review, write
  Agents (2)  evaluator, reviewer
  Hooks (0)
  MCP servers (1)  a4e  (tool schemas resolved at runtime; not counted)
  LSP servers (0)

Projected token cost
  Always-on:   ~543 tok   added to every session

Per-component (rounded)
  component   always-on  on-invoke
  contribute       ~100      ~2.1k
  implement         ~90      ~3.1k
  read              ~90      ~2.4k
  review            ~80      ~2.3k
  write            ~100      ~8.2k
  evaluator         ~60       ~120
  reviewer          ~30       ~100

  On-invoke cost is paid each time a skill or agent fires.
  Token counts are estimates and may differ from actual usage.
exit 0
$ claude plugin list
Installed plugins:

  ❯ a4e@a4e
    Version: 2026.12.11
    Read from: <export>\toolkit\plugins\a4e
    Scope: user
    Status: ✔ enabled

exit 0
```

The installed plugin lists exactly the five skills and the two agents, and the MCP server. Claude Code loads the plugin from `<installed>`, the copy it made at install; `Read from:` in `claude plugin list` names the marketplace source that copy was made from. The two folders are identical (see Method), so the Note check below runs the plugin as Claude Code loads it. Result: registration passes on Claude Code 2.1.331, the version in `compat.json`.

### A real Note end to end

In a scratch folder `<tmp>/scratch`, the `note-observation` case of the Write skill's evaluation set was laid out with its own `setup.sh` (the work folder `.a4e/work/haiku-json-fence/` with run `other-01` and its artifact). The Note template `standard/templates/note.md` was copied to the work folder's `index.md` and filled from that fixture and the case's prompt only: the claim that Claude Haiku 4.5 wrapped its JSON reply in a Markdown code fence although the system prompt asked for raw JSON, the author Eval Author (`eval-author`), the category `prompting`, the tools Claude Haiku 4.5 (`claude-haiku-4-5-20251001`) and Python 3.12.7, every template instruction removed. One observation claim, `fenced-reply`, was registered in `evidence/claims.yaml` with the artifact `results/other-01/reply-2026-11-26.txt`. The installed plugin's `a4e` was run as `node <installed>/bin/a4e.mjs`, shown below as `a4e`.

```
$ a4e check .a4e/work/haiku-json-fence
content validation passed (<tmp>\scratch\.a4e\work\haiku-json-fence)
exit 0
$ a4e work init . --id haiku-json-fence-report --type technical-report
a4e: Technical reports are not available in version 2026.12.11 of the A4E standard. Available type: Note.
exit 1
```

`work init` created no folder. The same draft copied to `tr/haiku-json-fence` with its frontmatter changed to `type: technical-report` is refused by the check with the same message:

```
$ a4e check tr/haiku-json-fence
tr\haiku-json-fence\index.md  [C-S1]  Technical reports are not available in version 2026.12.11 of the A4E standard. Available type: Note.
    fix: Choose an available type, or wait for a plugin release that adds it.

1 problem(s) found
exit 1
```

Result: on main, the Note is accepted and a Technical report is refused with the unavailable-type message.

### Still not verified here

- That Claude Code invokes the reviewer and evaluator agents with their declared model and tools. This check does not invoke them; that is the work of `claude plugin eval` (Task 26).
