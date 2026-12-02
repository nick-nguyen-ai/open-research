// The rule for how skills and agents run the a4e command, tested by examples and then over the shipped files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { commandProblems } from "../lib/command-problems.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const fence = (body, lang = "bash") => `\`\`\`${lang}\n${body}\n\`\`\``;

const ACCEPTED = [
  'Run `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check <dir>` first.',
  fence("node ${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs show notes.md | head\ngit status\n$ node '${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs' scan a b"),
  fence('cd work && node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" fingerprint .', "shell-session"),
  fence('node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check x', ""),
  fence('{ "command": "a4e check" }', "json"),
  "Plain prose about a node in a graph and the a4e plugin is fine.",
  "    node \"${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs\" check x"
];

const REJECTED = [
  "sudo a4e check x",
  "exec node x.js",
  "env X=1 node other.js",
  'sh -c "a4e check"',
  "xargs a4e",
  "/usr/bin/node x.js",
  "node.exe x.js",
  "cd x & a4e scan",
  'node --import=./x.mjs "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs"',
  "a4e check dir",
  "./bin/a4e.mjs check dir",
  "node ./bin/a4e.mjs check dir",
  "node checks/validate.mjs content",
  "node",
  "npx a4e check dir",
  "npm exec a4e",
  "pnpm dlx a4e",
  "git status; a4e scan x",
  "echo $(a4e fingerprint x)",
  String.raw`C:\tools\node.exe x.js`,
  "node ${CLAUDE_PLUGIN_ROOT}/checks/a4e-checks.mjs"
];

for (const cmd of ACCEPTED) {
  test(`accepted: ${JSON.stringify(cmd).slice(0, 70)}`, () => assert.deepEqual(commandProblems(cmd), []));
}

for (const cmd of REJECTED) {
  for (const [kind, text] of [["fence", fence(cmd)], ["shell-session fence", fence(cmd, "shell-session")], ["unlabelled fence", fence(cmd, "")], ["inline", `Run \`${cmd}\` now.`], ["indented block", `Run it:\n\n    ${cmd}\n`]]) {
    test(`rejected in ${kind}: ${cmd}`, () => assert.notDeepEqual(commandProblems(text), []));
  }
}

function markdownFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...markdownFiles(path));
    else if (entry.name.endsWith(".md")) out.push(path);
  }
  return out;
}

test("every skill file and agent file runs the a4e command only as node ${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs", () => {
  const files = [...markdownFiles(join(PLUGIN, "skills")), ...markdownFiles(join(PLUGIN, "agents"))];
  assert.ok(files.length >= 7, "the five skills and two agents are covered");
  for (const file of files) assert.deepEqual(commandProblems(readFileSync(file, "utf8")), [], relative(PLUGIN, file));
});
