// A published Note as the LaTeX body of its typeset PDF (owner decision 38, Task 62a).
//
// noteToLatex reads the Markdown tree the site itself renders (build-pdf.mjs, noteTree: Astro's own parser with
// the site's markdownConfig, so GFM, SmartyPants, the dropped HTML comment, HTML shown as text and the refused
// links and images are exactly the web page's), the Note's front matter, its claims (derive.mjs, claimEntries)
// and its references (derive.mjs, referenceEntries). It returns the body and the files the body names: one file
// per code block, and the images to copy from the Note's folder. It reads and writes nothing itself.
//
// What the reader sees follows the web page:
// - claim markers become superscript numbers by first appearance, side by side in one superscript, linked to the
//   list "Claims and their evidence" at the end (claim-markers.mjs and ClaimList.astro);
// - a citation's keys become the numbers of their entries in the References list: the author's References
//   entries in their order, then any key cited or named by a citation claim that the section lacks, from
//   references.yaml (ReferenceList.astro); a key found in neither fails;
// - only an https link is a link (its address also printed in a footnote, for paper); any other keeps its words.
//
// Safety (ruling 3): every string from the Note reaches the body through escapeLatex, which escapes
// \ { } $ & # ^ _ % ~ and refuses control characters, so no author text is ever a TeX command. A code block's
// text is never put in the body: the body names its file and the preamble reads it with \VerbatimInput, so no
// line of it can end the block. A link target is an https URL, parsed, with every character outside a fixed
// set percent-encoded and the four TeX specials it may keep (% # & ~) escaped.
//
// Anything the PDF cannot show as the web page does fails with a NoteLatexError that names it and its line,
// never dropped: a first-level or fourth-level heading, a thematic break, a footnote, struck text, a task list
// item, an image inside text, an image from another site or in a format LuaLaTeX cannot place.
import { fmtDate, typeLabel } from "../src/lib/format.mjs";

export class NoteLatexError extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail}`);
    this.name = "NoteLatexError";
    this.code = code;
  }
}

const unsupported = (what, node) =>
  new NoteLatexError("unsupported-construct", `${what} at line ${node?.position?.start?.line ?? "?"}; the PDF cannot show it as the web page does`);

// ---- escaping -------------------------------------------------------------------------------------------

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const SPECIAL = {
  "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", $: "\\$", "&": "\\&", "#": "\\#",
  "^": "\\textasciicircum{}", _: "\\_", "%": "\\%", "~": "\\textasciitilde{}"
};
function refuseControl(text) {
  const bad = CONTROL.exec(text);
  if (bad) {
    const code = bad[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");
    throw new NoteLatexError("control-character", `U+${code} in "${text.slice(0, 60).replace(CONTROL, "?")}"`);
  }
}

// One run of text for the body. White space becomes one space, so no text can end a paragraph inside a command.
// The main font is set with TeX ligatures off (the preamble), so ' " ` and -- print as written.
export function escapeLatex(text) {
  const s = String(text);
  refuseControl(s);
  return s.replace(/\s+/g, " ").replace(/[\\{}$&#^_%~]/g, (c) => SPECIAL[c]);
}

// A string that is not Markdown (the title, an author, a claim, a reference), escaped, with typographic quotes:
// the body's text has SmartyPants' quotes from the site's own render, and in the serif face a straight " reads
// as a closing quote. A quote opens at the start or after a space, a bracket, a dash or another opening quote.
const OPENS_AFTER = /[\s([{\u2018\u201c\u2013\u2014-]/;
export function smartQuotes(text) {
  const s = String(text);
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== "\"" && c !== "'") {
      out += c;
      continue;
    }
    const opens = i === 0 || OPENS_AFTER.test(s[i - 1]);
    if (c === "\"") out += opens ? "“" : "”";
    else out += opens ? "‘" : "’";
  }
  return out;
}
const prose = (text) => words(smartQuotes(text));

// Running text, escaped, with each identifier or path (a word holding _ or /, or a file name such as a.py) kept
// from hyphenation and allowed to break after _ and / instead, as the approved design sets them.
const IDENT = /[_/]|\w\.\w/;
export function words(text) {
  return String(text).split(/(\s+)/).map((token, i) => {
    if (i % 2 === 1) return escapeLatex(token);
    if (!IDENT.test(token) || !/[A-Za-z]/.test(token)) return escapeLatex(token);
    const chars = [...token];
    const inner = chars.map((c, k) => (k < chars.length - 1 && (c === "_" || c === "/") ? `${escapeLatex(c)}\\afeusc{}` : escapeLatex(c))).join("");
    return `\\ident{${inner}}`;
  }).join("");
}

// Inline code and a printed address: escaped, with the break points the approved design allows (a4e-note-preamble.tex).
const BIG_BREAK = new Set([..."/\\:?&=#;,|!"]);
const SMALL_BREAK = new Set([..."._-@])>+'"]);
function breakable(text) {
  const s = String(text);
  refuseControl(s);
  const chars = [...s.replace(/[\t\n\r]/g, " ")];
  let out = "";
  chars.forEach((c, i) => {
    if (c === " ") {
      out += "\\afesp{}";
      return;
    }
    out += SPECIAL[c] ?? c;
    if (i === chars.length - 1) return;
    if (BIG_BREAK.has(c)) out += "\\afeB{}";
    else if (SMALL_BREAK.has(c) && !(c === "-" && chars[i + 1] === "-")) out += "\\afeb{}";
  });
  return out;
}

// ---- addresses ------------------------------------------------------------------------------------------

// The characters a link target keeps as written; any other is percent-encoded. Of these, % # & ~ are escaped for
// \href, which reads every other one as written (checked against the compiled PDF's link targets).
const URL_KEEP = /[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]/;
export function httpsTarget(url) {
  if (typeof url !== "string") return null;
  refuseControl(url);
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  return [...parsed.href].map((c) => (URL_KEEP.test(c) ? c : encodeURIComponent(c).replace(/[!'()*]/g, (x) => `%${x.charCodeAt(0).toString(16).toUpperCase()}`))).join("");
}
const hrefArg = (target) => target.replace(/[%#&~]/g, (c) => `\\${c}`);

// ---- claim markers and citations (as claim-markers.mjs reads them) -------------------------------------

const MARKER = /\[claim:([a-z0-9][a-z0-9-]*)\]/g;
const RUN = /\s*((?:\[claim:[a-z0-9][a-z0-9-]*\]\s*)*\[claim:[a-z0-9][a-z0-9-]*\])/g;
const BRACKET = /\[(@[^[\]]*)\]/g;
const SEGMENT = /^(\s*)@([A-Za-z0-9][A-Za-z0-9_-]*)(?=\s|,|$)/;
const ENTRY_KEY = /^\[@([^\]\s;]+)\]/;

// The keys of a citation bracket's inner text ("@a; @b, p. 3"), or null when the validator would not read it.
function citationParts(inner) {
  const segments = inner.split(";");
  const parsed = segments.map((s) => SEGMENT.exec(s));
  if (parsed.some((m) => m === null)) return null;
  return parsed.map((m, i) => ({ space: m[1], key: m[2], rest: segments[i].slice(m[0].length) }));
}

const textOf = (node) => (node.type === "text" || node.type === "inlineCode" ? node.value : (node.children ?? []).map(textOf).join(""));

// ---- the References section (as rehypeReferences reads it) -----------------------------------------------

// The children of a paragraph cut at its line breaks: one array of inline nodes per line.
function lines(children) {
  const out = [[]];
  for (const child of children) {
    if (child.type === "break") {
      out.push([]);
    } else if (child.type === "text" && child.value.includes("\n")) {
      child.value.split("\n").forEach((piece, i) => {
        if (i > 0) out.push([]);
        if (piece) out.at(-1).push({ ...child, value: piece });
      });
    } else {
      out.at(-1).push(child);
    }
  }
  return out.filter((line) => line.map(textOf).join("").trim() !== "");
}
const startsWithKey = (children) => children[0]?.type === "text" && ENTRY_KEY.test(children[0].value.replace(/^\s+/, ""));

// A block of the References section as entries ({ key, children }), or null when it is not a list of entries.
function entriesOf(block) {
  if (block.type === "paragraph") {
    const ls = lines(block.children);
    if (ls.length === 0 || !startsWithKey(ls[0])) return null;
    const groups = [];
    for (const line of ls) {
      if (startsWithKey(line)) groups.push([...line]);
      else groups.at(-1).push({ type: "text", value: " " }, ...line);
    }
    return groups.map(entryOf);
  }
  if (block.type === "list") {
    const inline = (item) => (item.children.length === 1 && item.children[0].type === "paragraph" ? item.children[0].children : null);
    if (block.children.length === 0 || !block.children.every((item) => inline(item) && startsWithKey(inline(item)))) return null;
    return block.children.map((item) => entryOf(inline(item)));
  }
  return null;
}
function entryOf(children) {
  const [first, ...rest] = children;
  const value = first.value.replace(/^\s+/, "");
  const key = ENTRY_KEY.exec(value)[1];
  const after = value.slice(key.length + 3);
  return { key, children: [...(after ? [{ ...first, value: after }] : []), ...rest] };
}

// ---- the converter --------------------------------------------------------------------------------------

export function noteToLatex({ slug, frontmatter: fm, tree, claims = [], references = [], platform }) {
  const blocks = tree.children ?? [];

  // Sections by their second-level headings: the Summary and the References are set apart.
  const sectionOf = new Map();
  let current = null;
  for (const block of blocks) {
    if (block.type === "heading" && block.depth === 2) current = textOf(block).trim();
    sectionOf.set(block, current);
  }
  const inReferences = (block) => sectionOf.get(block) === "References" && !(block.type === "heading" && block.depth === 2);

  // First pass, in document order as the site walks its tree: claim numbers, cited keys, the author's entries.
  const claimNo = new Map();
  const cited = [];
  const authorEntries = [];
  const entryBlocks = new Map();
  const scan = (node, inLink) => {
    if (node.type === "code" || node.type === "inlineCode") return;
    if (node.type === "text") {
      for (const m of node.value.matchAll(MARKER)) if (!claimNo.has(m[1])) claimNo.set(m[1], claimNo.size + 1);
      if (!inLink) {
        const stripped = node.value.replace(RUN, (run) => " ".repeat(run.length));
        for (const m of stripped.matchAll(BRACKET)) {
          for (const part of citationParts(m[1]) ?? []) if (!cited.includes(part.key)) cited.push(part.key);
        }
      }
      return;
    }
    for (const child of node.children ?? []) scan(child, inLink || node.type === "link" || node.type === "linkReference");
  };
  for (const block of blocks) {
    const entries = inReferences(block) ? entriesOf(block) : null;
    if (entries) {
      entryBlocks.set(block, entries);
      for (const e of entries) {
        // The leading key is the entry's label, not a citation; the rest of the entry is read as text.
        for (const child of e.children) scan(child, false);
        if (!authorEntries.some((a) => a.key === e.key)) authorEntries.push(e);
      }
    } else {
      scan(block, false);
    }
  }
  const claimOrder = [...claimNo.keys()];
  const claimById = new Map(claims.map((c) => [c.id, c]));
  const claimRefs = claimOrder.flatMap((id) => claimById.get(id)?.refs ?? []);
  const present = authorEntries.map((e) => e.key);
  const byKey = new Map(references.map((r) => [r.key, r]));
  const extras = [...new Set([...cited, ...claimRefs])].filter((k) => !present.includes(k));
  for (const key of extras) {
    if (!byKey.has(key)) throw new NoteLatexError("unknown-reference", `[@${key}] is cited but neither the References section nor evidence/references.yaml lists it`);
  }
  const refNo = new Map([...present, ...extras].map((k, i) => [k, i + 1]));
  const widest = String(refNo.size).replace(/\d/g, "9") || "9";

  const codeFiles = [];
  const images = [];

  // ---- inline content ----
  const citeLatex = (inner) => {
    const parts = citationParts(inner);
    if (!parts) return null;
    return `[${parts.map((p, i) => `${i > 0 ? ";" : ""}${escapeLatex(p.space)}\\afeciteref{${refNo.get(p.key)}}{${escapeLatex(p.key)}}${escapeLatex(p.rest)}`).join("")}]`;
  };
  const textLatex = (value, ctx) => {
    let out = "";
    let last = 0;
    const plain = (s) => {
      if (ctx.inLink) return words(s);
      let res = "";
      let at = 0;
      for (const m of s.matchAll(BRACKET)) {
        const cite = citeLatex(m[1]);
        if (cite === null) continue;
        let before = words(s.slice(at, m.index));
        // A citation keeps to the word before it, as in the approved design.
        if (before.endsWith(" ")) before = `${before.slice(0, -1)}~`;
        res += before + cite;
        at = m.index + m[0].length;
      }
      return res + words(s.slice(at));
    };
    for (const m of value.matchAll(RUN)) {
      out += plain(value.slice(last, m.index));
      const refs = [...m[1].matchAll(MARKER)].map((x) => (ctx.inLink ? `\\afeclaimplain{${claimNo.get(x[1])}}` : `\\afeclaimref{${claimNo.get(x[1])}}`));
      out += `\\afeclaims{${refs.join(",")}}`;
      last = m.index + m[0].length;
    }
    return out + plain(value.slice(last));
  };
  // A link whose words are its address shows the address; in a table or a References entry the address is not
  // repeated in a footnote; in a heading the words stay plain.
  const linkLatex = (url, children, ctx) => {
    const words = inline(children, { ...ctx, inLink: true });
    const target = httpsTarget(url);
    if (target === null || ctx.inHeading) return words;
    const shown = textOf({ children });
    if (shown === url || ctx.inTable || ctx.inEntry) {
      const inner = shown === url ? `\\afeurl{${breakable(shown)}}` : words;
      return `\\href{${hrefArg(target)}}{${inner}}`;
    }
    return `\\afelink{${hrefArg(target)}}{${words}}{${breakable(target)}}`;
  };
  const definitions = new Map();
  const collect = (node) => {
    if (node.type === "definition" && !definitions.has(node.identifier)) definitions.set(node.identifier, node.url);
    for (const child of node.children ?? []) collect(child);
  };
  collect(tree);
  function inline(children, ctx) {
    return children.map((node) => {
      switch (node.type) {
        case "text": return textLatex(node.value, ctx);
        case "emphasis": return `\\emph{${inline(node.children, ctx)}}`;
        case "strong": return `\\textbf{${inline(node.children, ctx)}}`;
        case "inlineCode": return `\\afecode{${breakable(node.value)}}`;
        case "break": return ctx.inHeading || ctx.inTable ? " " : "\\newline{}";
        case "link": return linkLatex(node.url, node.children, ctx);
        case "linkReference": {
          if (!definitions.has(node.identifier)) return `${escapeLatex("[")}${inline(node.children, ctx)}${escapeLatex("]")}`;
          return linkLatex(definitions.get(node.identifier), node.children, ctx);
        }
        case "image": throw unsupported("an image inside text", node);
        case "imageReference": throw unsupported("an image reference", node);
        case "delete": throw unsupported("strikethrough", node);
        case "footnoteReference": throw unsupported("a footnote", node);
        case "html": throw unsupported("raw HTML", node);
        default: throw unsupported(`"${node.type}"`, node);
      }
    }).join("");
  }

  // ---- blocks ----
  const imageBlock = (node) => {
    const url = node.url;
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//")) throw unsupported("a remote image (the build makes no network requests)", node);
    const ext = /\.(png|jpe?g)$/i.exec(url);
    if (!ext) throw unsupported("an image that is not PNG or JPEG", node);
    const name = `image-${images.length + 1}.${ext[1].toLowerCase()}`;
    images.push({ name, src: url, path: decodeURIComponent(url) });
    return `\\afeimage{${name}}`;
  };
  const isImageParagraph = (node) => {
    const parts = node.children.filter((c) => !(c.type === "text" && c.value.trim() === ""));
    return parts.length === 1 && parts[0].type === "image";
  };
  const headingLatex = (node) => {
    const tex = inline(node.children, { inHeading: true });
    const pdf = escapeLatex(textOf(node).replace(/\s*\[claim:[a-z0-9][a-z0-9-]*\]/g, "").trim());
    return `\\texorpdfstring{${tex}}{${pdf}}`;
  };
  const unnumbered = (title) => `\\section*{${title}}\\addcontentsline{toc}{section}{${title}}`;
  const entryLatex = (e) => `\\afebibitem{${refNo.get(e.key)}}{${escapeLatex(e.key)}}${inline(e.children, { inEntry: true })}`;
  const extraLatex = (key) => {
    const r = byKey.get(key);
    const text = [r.authors.join(", "), r.title, r.year].filter((v) => v !== null && v !== "").join(", ");
    const url = r.url && httpsTarget(r.url);
    const link = url ? `${text ? ", " : ""}\\href{${hrefArg(url)}}{\\afeurl{${breakable(r.url)}}}` : "";
    return `\\afebibitem{${refNo.get(key)}}{${escapeLatex(key)}} ${prose(text)}${link}`;
  };
  const bibliography = (items) => `\\begin{thebibliography}{${widest}}\n${items.join("\n")}\n\\end{thebibliography}`;

  let extrasPlaced = extras.length === 0;
  const lastEntryBlock = [...entryBlocks.keys()].at(-1);
  function block(node) {
    switch (node.type) {
      case "heading": {
        if (node.depth === 2) {
          const title = textOf(node).trim();
          if (title === "Summary") return null; // the summary block below
          if (title === "References") return unnumbered("References");
          return `\\section{${headingLatex(node)}}`;
        }
        if (node.depth === 3) return `\\subsection{${headingLatex(node)}}`;
        throw unsupported(`heading level ${node.depth}`, node);
      }
      case "paragraph": {
        if (entryBlocks.has(node)) return entriesLatex(node);
        if (isImageParagraph(node)) return imageBlock(node.children.find((c) => c.type === "image"));
        return inline(node.children, {});
      }
      case "list": {
        if (entryBlocks.has(node)) return entriesLatex(node);
        const env = node.ordered ? "enumerate" : "itemize";
        const opt = node.ordered ? `[start=${node.start ?? 1}]` : "";
        const items = node.children.map((item) => {
          if (item.checked === true || item.checked === false) throw unsupported("a task list item", item);
          return `\\item{}${item.children.map(block).filter((b) => b !== null).join("\n\n")}`;
        });
        return `\\begin{${env}}${opt}\n${items.join("\n")}\n\\end{${env}}`;
      }
      case "code": {
        refuseControl(node.value.replace(/\t/g, " "));
        const name = `code-${codeFiles.length + 1}.txt`;
        codeFiles.push({ name, text: `${node.value}\n` });
        const output = node.lang === "output";
        const long = node.value.split("\n").length >= 8;
        return `\\afecodeblock{${long ? "long" : ""}${output ? "output" : "command"}}{${name}}`;
      }
      case "blockquote": return `\\begin{quote}\n${node.children.map(block).filter((b) => b !== null).join("\n\n")}\n\\end{quote}`;
      case "table": {
        const cols = (node.align ?? []).map((a) => (a === "right" ? "R" : a === "center" ? "C" : "L")).join("");
        const width = Math.max(...node.children.map((row) => row.children.length));
        const spec = cols.padEnd(width, "L").slice(0, width);
        const row = (r, head) => `{}${r.children.map((cell) => {
          const tex = inline(cell.children, { inTable: true });
          return head ? `\\textbf{${tex}}` : tex;
        }).join(" & ")}\\\\`;
        const [head, ...rest] = node.children;
        return `\\par\\medskip\\noindent\\begin{tabularx}{\\linewidth}{@{}${spec}@{}}\\toprule\n${row(head, true)}\\midrule\n` +
          `${rest.map((r) => row(r, false)).join("\n")}\n\\bottomrule\n\\end{tabularx}\\par\\medskip`;
      }
      case "definition": return null;
      case "thematicBreak": throw unsupported("a thematic break", node);
      case "footnoteDefinition": throw unsupported("a footnote", node);
      case "html": throw unsupported("raw HTML", node);
      default: throw unsupported(`"${node.type}"`, node);
    }
  }
  function entriesLatex(node) {
    const items = entryBlocks.get(node).map(entryLatex);
    if (node === lastEntryBlock && !extrasPlaced) {
      items.push(...extras.map(extraLatex));
      extrasPlaced = true;
    }
    return bibliography(items);
  }

  // The body, with the Summary in its own block, as in the approved design.
  const parts = [];
  let summary = null;
  for (const node of blocks) {
    const summaryHere = sectionOf.get(node) === "Summary";
    if (!summaryHere && summary) {
      parts.push(`\\begin{summary}\n${summary.join("\n\n")}\n\\end{summary}`);
      summary = null;
    }
    const tex = block(node);
    if (summaryHere) {
      summary ??= [];
      if (tex !== null) summary.push(tex);
    } else if (tex !== null) {
      parts.push(tex);
    }
  }
  if (summary) parts.push(`\\begin{summary}\n${summary.join("\n\n")}\n\\end{summary}`);
  if (!extrasPlaced) parts.push(`${unnumbered("References")}\n${bibliography(extras.map(extraLatex))}`);

  // The list of claims, in the order of their markers, as ClaimList.astro shows it.
  if (claimOrder.length > 0) {
    const items = claimOrder.map((id) => {
      const claim = claimById.get(id);
      if (!claim) return `\\afeclaimitem{${claimNo.get(id)}}{${prose(id)}}{}`;
      const meta = [
        `\\evkind{${escapeLatex(String(claim.kind ?? ""))}}`,
        ...(claim.files ?? []).map((f) => `\\afecode{${breakable(f)}}`),
        ...(claim.refs ?? []).map((r) => `[\\afeciteref{${refNo.get(r)}}{${escapeLatex(r)}}]`),
        ...(claim.locator ? [prose(claim.locator)] : [])
      ];
      return `\\afeclaimitem{${claimNo.get(id)}}{${prose(claim.text ?? id)}}{${meta.join("\\afesep{}")}}`;
    });
    parts.push(`\\begin{claims}\n${items.join("\n")}\n\\end{claims}`);
  }

  // The title block and the PDF's metadata, from the front matter.
  const authors = (fm.authors ?? []).map((a) => `\\afeauthor{${prose(a.name ?? "")}}{${escapeLatex(a.handle ?? "")}}{${prose(a.team ?? "")}}`);
  const pdfAuthors = (fm.authors ?? []).map((a) => (a.handle ? `${a.name} (@${a.handle})` : a.name)).join(", ");
  const platformName = platform.expansion ? `${platform.name} (${platform.expansion})` : platform.name;
  const head = [
    `% Generated by site/scripts/note-latex.mjs from the Note ${escapeLatex(slug)}; edit its index.md, not this file.`,
    `\\setplatform{${escapeLatex(platformName.toLowerCase())}}`,
    `\\settype{${escapeLatex(typeLabel(fm.type).toLowerCase())}\\afesep{}${escapeLatex(fm.category ?? "")}}`,
    `\\settitle{${prose(fm.title)}}`,
    `\\setauthors{${authors.join(", ")}}`,
    `\\setdate{${escapeLatex(fmtDate(fm.updated, "full"))}}`,
    `\\hypersetup{pdftitle={${escapeLatex(fm.title)}}, pdfauthor={${escapeLatex(pdfAuthors)}},`,
    `  pdfsubject={${escapeLatex(`${platformName} ${typeLabel(fm.type)}, ${fm.category ?? ""}`)}}}`
  ];
  const body = `${head.join("\n")}\n\n\\begin{document}\n\\maketitleblock\n\n${parts.join("\n\n")}\n\n\\end{document}\n`;
  return { body, codeFiles, images };
}
