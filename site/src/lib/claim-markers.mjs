// Claim markers and References entries in a contribution's rendered page.
//
// A claim marker, `[claim:<id>]`, ties a statement to its entry in evidence/claims.yaml (spec 5.3). The
// validator's checks C-S3 and C-S4 read the markers in the source; a reader should not have to. The spec says
// "The site renders a marker as a small link to the evidence", so each marker becomes a superscript number
// that links to the claim's entry in the page's list of claims (ClaimList.astro, ids `claim-<id>`):
// - numbers follow the order in which claims first appear; a repeated claim keeps its number, and only its
//   first marker carries the id `claim-ref-<id>` the list links back to;
// - markers side by side (`[claim:a][claim:b]`, or with spaces between) share one superscript, "1,2";
// - the space before a marker is dropped, so the number sits on the sentence it supports;
// - markers in code are the author's text and stay as written; a marker inside a link's text becomes a plain
//   superscript, so a link never holds a link; its number carries the back-link id in a span instead.
// - superscripts carry data-pagefind-ignore, so search excerpts never fuse a number to a word.
// The order is recorded as `claimOrder` in the render's frontmatter (Astro's remarkPluginFrontmatter), so the
// page lists the claims under the same numbers.
//
// A References section whose entries start with `[@key]` becomes one list (`ul.references`), an item per entry
// with the id `ref-<key>` and the key in `span.ref-key`, also when the author wrote the entries as lines of
// one paragraph (a line without a key continues the entry above). Its keys are recorded as `referenceKeys`.
//
// A citation in the text, `[@key]` or `[@a; @b, p. 3]` as the validator's C-S5 reads it, links each key to
// `#ref-<key>`; the keys are recorded as `citedKeys`, so the page can list any cited entry the author's
// References section lacks (ReferenceList.astro, from evidence/references.yaml).
//
// A Tutorial's Outcome box breaks before each `**Label:**`, and a Check yourself question before each lettered
// option that starts a line (`a. `), so the template's lines read as lines however the author wraps the rest.

// The validator's reading of a marker (content/validator/src/prose.js, MARKER_RE); a test keeps them equal.
export const CLAIM_MARKER = /\[claim:([a-z0-9][a-z0-9-]*)\]/g;
// One or more markers with only spaces between them, and the spaces before the first.
const RUN = /\s*((?:\[claim:[a-z0-9][a-z0-9-]*\]\s*)*\[claim:[a-z0-9][a-z0-9-]*\])/g;

// A summary's text without its markers (a card shows the sentence, not its anchors).
export function stripClaimMarkers(text) {
  return String(text).replace(/\s*\[claim:[a-z0-9][a-z0-9-]*\]/g, "");
}

const SKIP = new Set(["code", "pre", "script", "style"]);
const el = (tagName, properties, children) => ({ type: "element", tagName, properties, children });
const text = (value) => ({ type: "text", value });
// A value in the render's frontmatter, which Astro returns as remarkPluginFrontmatter.
function record(file, key, value) {
  const astro = (file.data.astro ??= {});
  astro.frontmatter = { ...(astro.frontmatter ?? {}), [key]: value };
}

export function rehypeClaimMarkers() {
  return (tree, file) => {
    const numbers = new Map();
    const numberOf = (id) => {
      if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
      return numbers.get(id);
    };
    const targeted = new Set();
    const supFor = (run, inLink) => {
      const children = [];
      for (const m of run.matchAll(CLAIM_MARKER)) {
        const id = m[1];
        const n = numberOf(id);
        if (children.length > 0) children.push({ type: "text", value: "," });
        if (inLink) {
          const num = text(String(n));
          if (targeted.has(id)) {
            children.push(num);
          } else {
            targeted.add(id);
            children.push(el("span", { id: `claim-ref-${id}` }, [num]));
          }
          continue;
        }
        const props = { href: `#claim-${id}`, className: ["claim-ref"] };
        if (!targeted.has(id)) {
          targeted.add(id);
          props.id = `claim-ref-${id}`;
        }
        props.ariaLabel = `Evidence for claim ${n}`;
        children.push(el("a", props, [{ type: "text", value: String(n) }]));
      }
      return el("sup", { className: ["claim-refs"], dataPagefindIgnore: "" }, children);
    };
    const walk = (node, inLink) => {
      if (!node.children) return;
      const out = [];
      for (const child of node.children) {
        if (child.type === "text" && child.value.includes("[claim:")) {
          let last = 0;
          for (const m of child.value.matchAll(RUN)) {
            if (m.index > last) out.push({ type: "text", value: child.value.slice(last, m.index) });
            out.push(supFor(m[1], inLink));
            last = m.index + m[0].length;
          }
          if (last < child.value.length) out.push({ type: "text", value: child.value.slice(last) });
          continue;
        }
        if (child.type === "element" && !SKIP.has(child.tagName)) walk(child, inLink || child.tagName === "a");
        out.push(child);
      }
      node.children = out;
    };
    walk(tree, false);
    record(file, "claimOrder", [...numbers.keys()]);
  };
}

// ---- References --------------------------------------------------------------------------------------

const KEY = /^\[@([^\]\s;]+)\]/;
const textOf = (node) => (node.type === "text" ? node.value : (node.children ?? []).map(textOf).join(""));

// The children of a paragraph cut at its line breaks: one array of inline nodes per line.
function lines(children) {
  const out = [[]];
  for (const child of children) {
    if (child.type === "element" && child.tagName === "br") {
      out.push([]);
    } else if (child.type === "text" && child.value.includes("\n")) {
      child.value.split("\n").forEach((piece, i) => {
        if (i > 0) out.push([]);
        if (piece) out.at(-1).push({ type: "text", value: piece });
      });
    } else {
      out.at(-1).push(child);
    }
  }
  return out.filter((line) => textOf({ children: line }).trim() !== "");
}

// A link that shows its own address may break after any slash (a <wbr> there), so a long address wraps between
// its parts rather than inside a name; overflow-wrap in the stylesheet is the last resort.
function breakable(node) {
  if (node.type !== "element" || node.tagName !== "a" || node.children.length !== 1 || node.children[0].type !== "text") return node;
  const text = node.children[0].value;
  if (!/^https?:\/\//.test(text)) return node;
  const children = [];
  for (const part of text.split(/(?<=\/)(?!\/)/)) {
    if (children.length > 0) children.push(el("wbr", {}, []));
    children.push({ type: "text", value: part });
  }
  return { ...node, children };
}

// A list item for one entry: the leading [@key] set apart, the item anchored by its key.
function entryOf(children) {
  const [first, ...rest] = children.map(breakable);
  const value = first.value.replace(/^\s+/, "");
  const key = KEY.exec(value)[1];
  const after = value.slice(key.length + 3);
  return el("li", { id: `ref-${key}` }, [
    el("span", { className: ["ref-key"] }, [{ type: "text", value: `[@${key}]` }]),
    ...(after ? [{ type: "text", value: after }] : []),
    ...rest
  ]);
}
const startsWithKey = (children) => children[0]?.type === "text" && KEY.test(children[0].value.replace(/^\s+/, ""));

// A section of the rendered page by its data-section name.
const sectionNamed = (tree, name) => (tree.children ?? []).find((n) => n.type === "element" && n.tagName === "section" &&
  n.properties?.dataSection === name);

export function rehypeReferences() {
  return (tree, file) => {
    const keys = [];
    const section = sectionNamed(tree, "references");
    if (!section) {
      record(file, "referenceKeys", keys);
      return;
    }
    const entry = (children) => {
      const li = entryOf(children);
      keys.push(li.properties.id.slice("ref-".length));
      return li;
    };
    section.children = section.children.map((node) => {
      if (node.type !== "element") return node;
      if (node.tagName === "p") {
        const ls = lines(node.children);
        if (ls.length === 0 || !startsWithKey(ls[0])) return node;
        // A line without a key continues the entry above it.
        const groups = [];
        for (const line of ls) {
          if (startsWithKey(line)) groups.push([...line]);
          else groups.at(-1).push(text(" "), ...line);
        }
        const items = groups.map(entry);
        return el("ul", { className: ["references"] }, items.flatMap((li) => [{ type: "text", value: "\n" }, li]).concat({ type: "text", value: "\n" }));
      }
      if (node.tagName === "ul") {
        // A loose list wraps each item's text in a paragraph; the entry is that paragraph's content.
        const inline = (li) => {
          const els = li.children.filter((c) => c.type === "element" || textOf(c).trim() !== "");
          return els.length === 1 && els[0].tagName === "p" ? els[0].children : li.children;
        };
        const lis = node.children.filter((c) => c.type === "element" && c.tagName === "li");
        if (lis.length === 0 || !lis.every((li) => startsWithKey(inline(li)))) return node;
        node.properties = { ...node.properties, className: ["references"] };
        node.children = node.children.map((c) => (c.type === "element" && c.tagName === "li" ? entry(inline(c)) : c));
      }
      return node;
    });
    record(file, "referenceKeys", keys);
  };
}

// ---- citations in the text ---------------------------------------------------------------------------

// The validator's reading of a citation (content/validator/src/rules/references.js): a bracket that starts
// with @, split at semicolons, each segment a key followed by white space, a comma or its end.
const BRACKET = /\[(@[^[\]]*)\]/g;
const SEGMENT = /^(\s*)@([A-Za-z0-9][A-Za-z0-9_-]*)(?=\s|,|$)/;

export function rehypeCitations() {
  return (tree, file) => {
    const cited = [];
    const citeFor = (inner) => {
      const segments = inner.split(";");
      const parsed = segments.map((s) => SEGMENT.exec(s));
      if (parsed.some((m) => m === null)) return null;
      const children = [text("[")];
      parsed.forEach((m, i) => {
        if (i > 0) children.push(text(";"));
        const [whole, space, key] = m;
        if (!cited.includes(key)) cited.push(key);
        if (space) children.push(text(space));
        children.push(el("a", { href: `#ref-${key}`, className: ["cite-ref"] }, [text(`@${key}`)]));
        const rest = segments[i].slice(whole.length);
        if (rest) children.push(text(rest));
      });
      children.push(text("]"));
      return el("span", { className: ["citation"] }, children);
    };
    const walk = (node) => {
      if (!node.children) return;
      const out = [];
      for (const child of node.children) {
        if (child.type === "text" && child.value.includes("[@")) {
          let last = 0;
          for (const m of child.value.matchAll(BRACKET)) {
            const span = citeFor(m[0].slice(1, -1));
            if (span === null) continue;
            if (m.index > last) out.push(text(child.value.slice(last, m.index)));
            out.push(span);
            last = m.index + m[0].length;
          }
          if (last < child.value.length) out.push(text(child.value.slice(last)));
          continue;
        }
        const skip = child.type === "element" && (SKIP.has(child.tagName) || child.tagName === "a" ||
          [].concat(child.properties?.className ?? []).includes("ref-key"));
        if (child.type === "element" && !skip) walk(child);
        out.push(child);
      }
      node.children = out;
    };
    walk(tree);
    record(file, "citedKeys", cited);
  };
}

// ---- the Tutorial's Outcome box and Check yourself options --------------------------------------------

// A line break before `node`: the white space that ends the text before it becomes <br> and a newline.
function breakBefore(out) {
  const prev = out.at(-1);
  if (prev?.type === "text") {
    const trimmed = prev.value.replace(/\s+$/, "");
    if (trimmed) out[out.length - 1] = text(trimmed);
    else out.pop();
  }
  out.push(el("br", {}, []), text("\n"));
}
const hasContent = (nodes) => nodes.some((n) => n.type !== "text" || n.value.trim() !== "");

// Each `**Label:**` after the first starts a line.
function breakAtLabels(p) {
  const out = [];
  for (const child of p.children) {
    const label = child.type === "element" && child.tagName === "strong" && textOf(child).trim().endsWith(":");
    if (label && hasContent(out)) breakBefore(out);
    out.push(child);
  }
  p.children = out;
}

// A lettered option (`a. `) that starts a source line starts a line.
const OPTION = /\n(?=[a-z]\.\s)/;
function breakAtOptions(node) {
  const out = [];
  for (const child of node.children) {
    if (child.type === "text" && OPTION.test(child.value)) {
      child.value.split(OPTION).forEach((piece, i) => {
        if (i > 0) breakBefore(out);
        if (piece) out.push(text(piece));
      });
    } else {
      out.push(child);
    }
  }
  node.children = out;
}

const childElements = (node, tagName) => (node?.children ?? []).filter((c) => c.type === "element" && c.tagName === tagName);

export function rehypeTutorialLines() {
  return (tree) => {
    for (const quote of childElements(sectionNamed(tree, "outcome"), "blockquote")) {
      for (const p of childElements(quote, "p")) breakAtLabels(p);
    }
    for (const ol of childElements(sectionNamed(tree, "verify"), "ol")) {
      for (const li of childElements(ol, "li")) {
        breakAtOptions(li);
        for (const p of childElements(li, "p")) breakAtOptions(p);
      }
    }
  };
}
