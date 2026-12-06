// A Pagefind search excerpt as plain text pieces, some marked as matches. Pagefind builds an excerpt from page
// text (contribution content, so hostile) and wraps each matching word in <mark> and </mark>. Only those two
// exact markers are read; everything else stays text, so nothing of an excerpt is ever parsed as HTML. The
// search overlay renders each piece as React text, inside a <mark> element when it is marked.
//
// Pagefind 1.5.2 escapes < and > in the page text before it adds the markers; those two entities are decoded
// back, so the reader sees the characters the page had.
const MARKER = /(<mark>|<\/mark>)/;
const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export function excerptParts(excerpt) {
  if (typeof excerpt !== "string" || excerpt === "") return [];
  const parts = [];
  let depth = 0;
  for (const piece of excerpt.split(MARKER)) {
    if (piece === "<mark>") depth += 1;
    else if (piece === "</mark>") depth = Math.max(0, depth - 1);
    else if (piece !== "") {
      const text = decode(piece);
      const mark = depth > 0;
      const last = parts.at(-1);
      if (last && last.mark === mark) last.text += text;
      else parts.push({ text, mark });
    }
  }
  return parts;
}
