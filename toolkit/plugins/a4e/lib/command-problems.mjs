// The rule for every command a skill or agent file runs: the only accepted way to run the a4e command is
//   node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" <args>
// (the quotes optional, no node option before the script). commandProblems(text) returns one message per
// violation. What it reads: inline code spans, indented code blocks, and every fenced block whose language is
// not on a short list of non-command languages (json, yaml, markdown, text ...), so an unknown or unlabelled
// fence counts as a possible command. Each line is split at | || && ; & $( ( and a backtick, quotes are
// dropped, and every word of every part is judged by its base name: a word whose base name is a4e, a4e.mjs,
// node, node.exe or nodejs must be the accepted form; npx, bunx, deno, bun, npm exec, pnpm dlx and yarn dlx
// are refused outright. Wrappers (sudo, env, exec, sh -c, xargs, cd x & ...) therefore cannot hide a call.
// Limits: a command written in plain prose without code formatting is not seen; any code span that mentions
// node or a4e as a word, even in explanation, is flagged on purpose.
export const ACCEPTED = "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs";
const NON_COMMAND_FENCES = new Set(["json", "jsonc", "yaml", "yml", "markdown", "md", "text", "txt", "csv", "tsv", "toml", "xml", "html", "diff", "mermaid", "output"]);
const base = (word) => word.split(/[/\\]/).pop();
const isNode = (word) => /^(?:node|nodejs)(?:\.exe)?$/i.test(base(word));
const isA4e = (word) => /^a4e(?:\.mjs)?$/i.test(base(word));

function codeLines(text) {
  const lines = [];
  let fence = null;
  for (const raw of text.split(/\r?\n/)) {
    const open = raw.match(/^\s*(`{3,}|~{3,})\s*([^\s`]*)/);
    if (fence === null && open) {
      fence = { mark: open[1], command: !NON_COMMAND_FENCES.has(open[2].toLowerCase()) };
      continue;
    }
    if (fence !== null) {
      if (raw.trim().startsWith(fence.mark)) fence = null;
      else if (fence.command) lines.push(raw);
      continue;
    }
    if (/^(?: {4}|\t)\S/.test(raw)) lines.push(raw);
    for (const m of raw.matchAll(/`([^`]+)`/g)) lines.push(m[1]);
  }
  return lines;
}

export function commandProblems(text) {
  const problems = [];
  for (const line of codeLines(text)) {
    for (const part of line.split(/\|\||&&|\||;|&|\$\(|\(|`/)) {
      const words = part.replace(/["']/g, " ").trim().split(/\s+/).filter(Boolean);
      words.forEach((word, i) => {
        const next = words[i + 1];
        if (isNode(word) && next !== ACCEPTED) problems.push(`node must run ${ACCEPTED} with no options before it: ${line.trim()}`);
        else if (isA4e(word) && !(word === ACCEPTED && i > 0 && isNode(words[i - 1]))) problems.push(`a4e must be run as node "${ACCEPTED}": ${line.trim()}`);
        else if (/^(?:npx|bunx|deno|bun)(?:\.cmd|\.exe)?$/i.test(base(word)) || (/^(?:npm|pnpm|yarn)$/i.test(base(word)) && /^(?:exec|dlx)$/.test(next ?? ""))) problems.push(`${word} is not allowed: ${line.trim()}`);
      });
    }
  }
  return problems;
}
