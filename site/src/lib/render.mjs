// Rendering contribution content safely. Every string in a contribution is hostile input: an author's
// Markdown must never put markup, script, event handlers or unsafe URLs into a reader's page.
//
// What Astro does without this (astro 5.18.2, @astrojs/markdown-remark 6.3.11, read in
// node_modules/@astrojs/markdown-remark/dist/index.js): remark-rehype runs with allowDangerousHtml: true,
// rehype-raw runs after every user plugin and rehype-stringify runs with allowDangerousHtml: true, so raw
// HTML in Markdown reaches the page as live markup, and link and image URLs are written as given.
//
// What `markdownConfig` changes, in the pipeline and never by editing rendered HTML:
// - remarkSafeMarkdown: every HTML node of the Markdown tree becomes a text node, so the reader sees the
//   source (escaped by the stringifier). The one exception is a node that is exactly one HTML comment:
//   it is dropped, as every Markdown reader hides it (the Note template carries such comments).
//   Dropping can never inject anything. A link whose URL safeHref refuses becomes its text; an image
//   whose source safeImageSrc refuses becomes its alt text, before Astro collects image paths to import.
// - remarkRehype.allowDangerousHtml: false: a failsafe; any HTML node that remained would be dropped.
// - rehypeSafeUrls: the same URL checks again on the HTML tree, where every kind of link has become an
//   element (a failsafe for anything a later remark step adds); a raw node becomes text.
import rehypeSections from "./rehype-sections.mjs";

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeText = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);

// A base no real link resolves to, so a relative URL is recognised by keeping this origin.
const BASE = new URL("https://relative.a4e.invalid/c/x/");

// What a browser does before it reads a URL: tab, LF and CR are removed anywhere, and leading and
// trailing C0 controls and spaces are stripped (WHATWG URL parsing).
const browserForm = (url) => url.replace(/[\t\n\r]/g, "").replace(/^[\u0000- ]+|[\u0000- ]+$/g, "");

// The URL if a reader's browser would open it as http:, https: or a path on this site; otherwise null.
// A protocol-relative URL (//host, /\host, \\host) is refused: it names another host without a scheme.
export function safeHref(url) {
  if (typeof url !== "string") return null;
  const cleaned = browserForm(url);
  if (cleaned === "") return null;
  let parsed;
  try {
    parsed = new URL(cleaned, BASE);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.origin === BASE.origin) return cleaned;
  // Another host: only when the author wrote the scheme, never a scheme-less //host.
  return /^https?:/i.test(cleaned) ? cleaned : null;
}

// An image source: https, or a relative path that stays inside the contribution's folder. Anything else
// (http, data:, a site path, a path climbing out with ..) is refused and the image is shown as its alt text.
export function safeImageSrc(src) {
  const href = safeHref(src);
  if (href === null) return null;
  const parsed = new URL(href, BASE);
  if (parsed.origin !== BASE.origin) return parsed.protocol === "https:" ? href : null;
  if (/^[/\\]/.test(href)) return null;
  return parsed.pathname.startsWith(BASE.pathname) && !/\.\.[/\\]|\.\.$/.test(href) ? href : null;
}

const COMMENT = /^<!--(?:(?!-->)[\s\S])*-->$/;
const FLOW = new Set(["root", "blockquote", "listItem", "footnoteDefinition"]);

// Markdown tree: HTML as text, a lone comment dropped, an unsafe link as its text, an unsafe image as its
// alt text. URLs are judged here as the author wrote them, before remark-rehype percent-encodes them.
export function remarkSafeMarkdown() {
  return (tree) => {
    const definitions = new Map();
    const collect = (node) => {
      // The first definition of a label wins, as in CommonMark and in mdast-util-to-hast.
      if (node.type === "definition" && !definitions.has(node.identifier)) definitions.set(node.identifier, node.url);
      for (const child of node.children ?? []) collect(child);
    };
    collect(tree);
    const walk = (node) => {
      if (!node.children) return;
      const out = [];
      for (const child of node.children) {
        if (child.type === "html") {
          if (COMMENT.test(child.value.trim())) continue;
          const text = { type: "text", value: child.value };
          out.push(FLOW.has(node.type) ? { type: "paragraph", children: [text] } : text);
        } else if (child.type === "image" || child.type === "imageReference") {
          const src = child.type === "image" ? child.url : definitions.get(child.identifier);
          out.push(safeImageSrc(src) === null ? { type: "text", value: child.alt ?? "" } : child);
        } else if ((child.type === "link" || (child.type === "linkReference" && definitions.has(child.identifier))) &&
          safeHref(child.type === "link" ? child.url : definitions.get(child.identifier)) === null) {
          walk(child);
          out.push(...child.children);
        } else {
          walk(child);
          out.push(child);
        }
      }
      node.children = out;
    };
    walk(tree);
  };
}

// HTML tree: links and images checked again where every kind of link has become an element.
export function rehypeSafeUrls() {
  return (tree) => {
    const walk = (node) => {
      if (!node.children) return;
      const out = [];
      for (const child of node.children) {
        if (child.type === "raw") {
          out.push({ type: "text", value: child.value });
          continue;
        }
        walk(child);
        if (child.type === "element" && child.tagName === "a" && child.properties?.href !== undefined) {
          const href = safeHref(String(child.properties.href));
          if (href === null) {
            out.push(...child.children);
            continue;
          }
          child.properties.href = href;
        }
        if (child.type === "element" && child.tagName === "img" && safeImageSrc(String(child.properties?.src ?? "")) === null) {
          out.push({ type: "text", value: String(child.properties?.alt ?? "") });
          continue;
        }
        out.push(child);
      }
      node.children = out;
    };
    walk(tree);
  };
}

// The Markdown configuration astro.config.mjs uses; the tests render with the same object.
export const markdownConfig = {
  remarkPlugins: [remarkSafeMarkdown],
  rehypePlugins: [rehypeSafeUrls, rehypeSections],
  remarkRehype: { allowDangerousHtml: false }
};
