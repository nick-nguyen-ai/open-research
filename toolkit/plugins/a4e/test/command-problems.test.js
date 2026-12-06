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
  ...["js", "javascript", "ts", "typescript", "python", "py"].map((lang) => fence("const node = graph.root;\nnode = a4e.next()", lang)),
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
  "node ${CLAUDE_PLUGIN_ROOT}/checks/a4e-checks.mjs",
  'NODE_OPTIONS=--require=./x.js node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check x',
  'env NODE_OPTIONS=--require=./x.js node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check x',
  'export NODE_OPTIONS=--require=./x.js; node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check x',
  'X=1 node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check x',
  'node\\ "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check x'
];

// Cases that span lines or need a surrounding list, so they do not fit the table above.
const REJECTED_BLOCKS = {
  "a node line continuation in a fence": fence('node\\\n  ./evil.js "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check x'),
  "a node line continuation with a space in a fence": fence('node \\\n  ./evil.js check x'),
  "a node line continuation in an indented block": 'Run it:\n\n    node\\\n    ./evil.js check x\n',
  "a command in an indented block nested in a list (6 spaces)": "1. Check the folder:\n\n      a4e check dir\n",
  "a command in an indented block nested in a list (8 spaces)": "- Check the folder:\n\n        node x.js\n",
  "an indented block right after an ATX heading": "## Run\n    node evil.js check x\n",
  "an indented block right after a closing fence": "```text\nout\n```\n    node evil.js check x\n",
  "an indented block right after an HTML block line": "<div>\n</div>\n    node evil.js check x\n",
  "an indented block right after a --- thematic break": "Text\n\n---\n    node evil.js check x\n",
  "an indented block right after a *** thematic break": "***\n    node evil.js check x\n",
  "an indented block right after a ___ thematic break": "___\n    node evil.js check x\n",
  "an indented block right after a setext heading": "Run it\n======\n    node evil.js check x\n",
  "a list continuation paragraph indented 4 spaces after a blank line": "- Step one.\n\n    The a4e plugin then checks it.\n"
};

const ACCEPTED_BLOCKS = {
  "the wrapped continuation of a 10. ordered item": "10. The last step of the list mentions\n    the a4e plugin in prose.\n",
  "a wrapped nested bullet": "- Item\n  - Nested item about the checks and\n    then the a4e plugin checks every node\n",
  "a 3-level nested item": "- One\n  - Two\n    - Three, about\n      the node runtime\n",
  "an indented table row under a paragraph": "The table:\n    | node | a4e |\n    |---|---|\n",
  "an indented HTML comment under a paragraph": "Some text\n    <!-- the node and a4e notes -->\n",
  "an accepted command after shell keywords": fence('if node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check x; then echo ok; fi\nwhile ! node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check x; do sleep 1; done'),
  "an accepted command continued over two lines": fence('node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" \\\n  check x'),
  "an accepted command in an indented block nested in a list": '1. Check the folder:\n\n      node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check dir\n'
};

for (const [name, text] of Object.entries(REJECTED_BLOCKS)) {
  test(`rejected: ${name}`, () => assert.notDeepEqual(commandProblems(text), []));
}

for (const [name, text] of Object.entries(ACCEPTED_BLOCKS)) {
  test(`accepted: ${name}`, () => assert.deepEqual(commandProblems(text), []));
}

test("every message of the rule says how to mention a command acceptably", () => {
  const texts = [...REJECTED.map((cmd) => fence(cmd)), ...Object.values(REJECTED_BLOCKS)];
  for (const text of texts) {
    for (const problem of commandProblems(text)) assert.match(problem, /name the sub-command \(for example `check`\)/, problem);
  }
});

test("a finding in an indented block says that prose continuing a list item belongs at the item's text column", () => {
  const problems = commandProblems(REJECTED_BLOCKS["a list continuation paragraph indented 4 spaces after a blank line"]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /prose continuing a list item.*indent it to the item's text column \(2 or 3 spaces\)/);
  for (const problem of commandProblems(fence("a4e check x"))) assert.doesNotMatch(problem, /text column/);
});

test("an inline code span that only mentions node or a4e says how to mention a command acceptably", () => {
  for (const text of ["The `node` runtime runs it.", "The `a4e` command checks it."]) {
    const problems = commandProblems(text);
    assert.equal(problems.length, 1, text);
    assert.match(problems[0], /name the sub-command/);
    assert.match(problems[0], /`check`/);
    assert.ok(problems[0].includes('node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs"'), problems[0]);
  }
});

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
