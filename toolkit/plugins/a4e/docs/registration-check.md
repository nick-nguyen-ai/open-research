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
