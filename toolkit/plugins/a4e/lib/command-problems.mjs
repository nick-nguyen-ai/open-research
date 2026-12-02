// The rule for every command a skill or agent file runs: the only accepted way to run the a4e command is
//   node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" <args>
// (the quotes optional, node the first word of its command, no node option before the script, none through
// the environment). commandProblems(text) returns one message per violation. What it reads: inline code spans,
// indented code blocks (4 or more spaces or a tab after a blank line, as CommonMark reads them, so a block nested in a
// list is read but a wrapped list item is prose), and every fenced
// block whose language is not on a short list of non-command languages (json, yaml, markdown, text ... and the
// example-code languages js, ts and python), so an unknown or unlabelled fence counts as a possible command.
// A line ending in a backslash is joined to the next, as a shell would. Each line is split at | || && ; & $( (
// and a backtick, quotes are dropped, and every word of every part is judged by its base name: a word whose base
// name is a4e, a4e.mjs, node, node.exe or nodejs must be the accepted form; npx, bunx, deno, bun, npm exec, pnpm
// dlx and yarn dlx are refused outright, and so is any mention of NODE_OPTIONS. Wrappers (sudo, env, exec,
// sh -c, xargs, X=1, cd x & ...) therefore cannot hide a call.
// Limits: a command written in plain prose without code formatting is not seen; any code span that mentions
// node or a4e as a word, even in explanation, is flagged on purpose; every message says how to write it.
export const ACCEPTED = "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs";
const NON_COMMAND_FENCES = new Set([
  "json", "jsonc", "yaml", "yml", "markdown", "md", "text", "txt", "csv", "tsv", "toml", "xml", "html", "diff", "mermaid", "output",
  "js", "javascript", "ts", "typescript", "python", "py"
]);
const SHELL_KEYWORDS = new Set(["if", "then", "elif", "else", "while", "until", "do", "!", "{"]);
// A line after which an indented block may start without a blank line, as in CommonMark: an ATX heading, a
// thematic break or setext underline (*** --- ___ ===), or an HTML block line. A closing fence counts as well.
const ENDS_PARAGRAPH = /^ {0,3}(?:#{1,6}(?:[ \t]|$)|(?:\*[ \t]*){3,}$|(?:-[ \t]*)+$|(?:_[ \t]*){3,}$|=+[ \t]*$|<[/!?A-Za-z])/;
const INDENTED_HINT = "; if this is prose continuing a list item, indent it to the item's text column (2 or 3 spaces), since 4 or more after a blank line is a code block";
const MENTION_HINT = `; to mention a command in prose, name the sub-command (for example \`check\`) or write the full form node "${ACCEPTED}" <args>`;
// A trailing backslash (a line continuation glued to the word) is not part of the name.
const base = (word) => word.replace(/\\+$/, "").split(/[/\\]/).pop();
const isNode = (word) => /^(?:node|nodejs)(?:\.exe)?$/i.test(base(word));
const isA4e = (word) => /^a4e(?:\.mjs)?$/i.test(base(word));

// Joins each line that ends in a backslash to the one after it, as a shell does.
function joinContinued(lines) {
  const out = [];
  let pending = null;
  for (const line of lines) {
    const joined = pending === null ? line : `${pending} ${line.trim()}`;
    if (/\\\s*$/.test(joined)) pending = joined.replace(/\\\s*$/, "");
    else {
      out.push(joined);
      pending = null;
    }
  }
  if (pending !== null) out.push(pending);
  return out;
}

// The code a file holds, as { text, indented } lines: inline spans, indented blocks and command fences.
function codeLines(text) {
  const lines = [];
  let fence = null;
  let block = [];
  let inBlock = false;
  let previousBlank = true; // true when an indented block may start on the next line
  const flush = () => {
    for (const line of joinContinued(block)) lines.push({ text: line, indented: inBlock });
    block = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const open = raw.match(/^\s*(`{3,}|~{3,})\s*([^\s`]*)/);
    if (fence === null && open) {
      flush();
      fence = { mark: open[1], command: !NON_COMMAND_FENCES.has(open[2].toLowerCase()) };
      inBlock = false;
      continue;
    }
    if (fence !== null) {
      if (raw.trim().startsWith(fence.mark)) {
        flush();
        fence = null;
        previousBlank = true;
      } else if (fence.command) block.push(raw);
      continue;
    }
    // An indented block cannot interrupt a paragraph (CommonMark): it starts only after a blank line, a heading,
    // a thematic break, an HTML line or a fence, and goes on while lines stay indented, so a wrapped list item or
    // an indented line under a paragraph is prose.
    const indented = /^(?: {4,}|\t)\s*\S/.test(raw);
    if (indented && (inBlock || previousBlank)) {
      block.push(raw);
      inBlock = true;
    } else if (raw.trim() !== "" || !inBlock) {
      flush();
      inBlock = false;
    }
    previousBlank = raw.trim() === "" || (!inBlock && ENDS_PARAGRAPH.test(raw));
    for (const m of raw.matchAll(/`([^`]+)`/g)) lines.push({ text: m[1], indented: false });
  }
  flush();
  return lines;
}

export function commandProblems(text) {
  const problems = [];
  for (const { text: line, indented } of codeLines(text)) {
    const shown = line.trim();
    const hint = indented ? MENTION_HINT + INDENTED_HINT : MENTION_HINT;
    for (const part of line.split(/\|\||&&|\||;|&|\$\(|\(|`/)) {
      const words = part.replace(/["']/g, " ").trim().split(/\s+/).filter(Boolean);
      words.forEach((word, i) => {
        const next = words[i + 1];
        // node is the first word of its command (after an optional "$" prompt and shell keywords such as if, then,
        // while, do or !), so no assignment or wrapper before it can set an option.
        const first = words.slice(0, i).every((w, k) => (k === 0 && w === "$") || SHELL_KEYWORDS.has(w));
        if (/NODE_OPTIONS/i.test(word)) problems.push(`node options may not be set through NODE_OPTIONS${hint}: ${shown}`);
        else if (isNode(word) && !(first && next === ACCEPTED && !word.endsWith("\\"))) {
          problems.push(`node must be the first word and run ${ACCEPTED} with no options before it${hint}: ${shown}`);
        } else if (isA4e(word) && !(word === ACCEPTED && i > 0 && isNode(words[i - 1]))) {
          problems.push(`a4e must be run as node "${ACCEPTED}"${hint}: ${shown}`);
        } else if (/^(?:npx|bunx|deno|bun)(?:\.cmd|\.exe)?$/i.test(base(word)) || (/^(?:npm|pnpm|yarn)$/i.test(base(word)) && /^(?:exec|dlx)$/.test(next ?? ""))) {
          problems.push(`${word} is not allowed${hint}: ${shown}`);
        }
      });
    }
  }
  return problems;
}
