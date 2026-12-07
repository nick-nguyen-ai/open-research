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
//   A local image is checked against the folder of the file being rendered: it must be a PNG, JPEG, GIF
//   or WebP file inside that folder, by name and by its first bytes.
// - remarkRehype.allowDangerousHtml: false: a failsafe; any HTML node that remained would be dropped.
// - rehypeSafeUrls: the same URL checks again on the HTML tree, where every kind of link has become an
//   element (a failsafe for anything a later remark step adds); a raw node becomes text.
// - rehypeClaimMarkers, rehypeReferences, rehypeCitations and rehypeTutorialLines (claim-markers.mjs): a claim
//   marker becomes a superscript link to its entry in the page's list of claims, References entries become one
//   list, a citation's keys link to their entries, and a Tutorial's Outcome and Check yourself lines break. They add only elements
//   and text built from the author's text, never markup taken from it.
import { closeSync, openSync, readSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, posix, relative, resolve } from "node:path";
import rehypeSections from "./rehype-sections.mjs";
import { rehypeCitations, rehypeClaimMarkers, rehypeReferences, rehypeTutorialLines } from "./claim-markers.mjs";

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeText = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);

// A base no real link resolves to, so a relative URL is recognised by keeping this origin.
const BASE = new URL("https://relative.a4e.invalid/c/x/");

// What a browser does before it reads a URL: tab, LF and CR are removed anywhere, and leading and
// trailing C0 controls and spaces are stripped (WHATWG URL parsing).
const browserForm = (url) => url.replace(/[\t\n\r]/g, "").replace(/^[\u0000- ]+|[\u0000- ]+$/g, "");

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
// The site's build assets. An image the build copies there keeps a name derived from its bytes, so an author
// could link to it; a link into /_astro/ is refused wherever it points.
const BUILD_ASSETS = "/_astro/";

// Each %XX escape of an ASCII character decoded once; every other escape, valid or malformed, is left as written.
const decodeAsciiEscapes = (path) =>
  path.replace(/%([0-7][0-9a-f])/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));

// The URL if a reader's browser would open it as http:, https: or a path on this site; otherwise null.
// A scheme must be http: or https: followed by //; `https:host` is refused, because on an http page a browser
// reads it as another host. A protocol-relative URL (//host, /\host, \\host) is refused: it names another host
// without a scheme. A link into the build assets (/_astro/) is refused, also when its path enters /_astro/ only
// once decoded and normalised (/x/..%2F_astro/y), as a server that decodes before it normalises would read it.
// Only escapes of ASCII characters are decoded for that check, so a malformed escape (/100%) keeps a safe link:
// no other character can spell /_astro/.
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
  const decoded = decodeAsciiEscapes(parsed.pathname).replace(/\\/g, "/");
  if (posix.normalize(decoded).toLowerCase().startsWith(BUILD_ASSETS)) return null;
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (SCHEME.test(cleaned)) return /^https?:[/\\]{2}/i.test(cleaned) ? cleaned : null;
  return parsed.origin === BASE.origin ? cleaned : null;
}

// The raster formats a contribution may show from its own folder. An SVG can carry script and would be
// published on the site's own origin, so it is refused like any other file.
const LOCAL_IMAGE = /\.(png|jpe?g|gif|webp)$/i;

// A local image path, decoded, or null. Refused: an encoded slash, backslash or dot, a second encoding (% after decoding), a backslash, a query,
// a fragment, a drive or scheme colon, a leading slash, any .. segment, and a file that is not a raster image
// by its extension.
function localImagePath(href) {
  if (/%(2f|5c|2e)/i.test(href)) return null; // an encoded separator or dot
  let path;
  try {
    path = decodeURIComponent(href);
  } catch {
    return null;
  }
  if (/[%\\?#:]/.test(path) || path.startsWith("/")) return null;
  if (path.split("/").includes("..")) return null;
  return LOCAL_IMAGE.test(path) ? path : null;
}

// Whether `path`, resolved against `dir` with every link on disk followed, is a file inside `dir`.
export function insideFolder(dir, path) {
  try {
    const root = realpathSync(dir);
    const target = realpathSync(resolve(dir, path));
    const rel = relative(root, target);
    return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
  } catch {
    return false;
  }
}

// Whether the file starts like a PNG, JPEG, GIF or WebP image.
function isRaster(file) {
  const head = Buffer.alloc(12);
  let fd;
  try {
    fd = openSync(file, "r");
    readSync(fd, head, 0, 12, 0);
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  const ascii = (from, to) => head.toString("latin1", from, to);
  return head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) ||
    ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a" ||
    (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP");
}

// An image source: https, or a raster image inside the contribution's folder. With `dir` (the folder of the
// contribution's index.md) a local path must also resolve, links followed, to a file inside that folder that
// starts like a raster image; with `dir` null no local image is accepted. Anything refused is shown as alt text.
export function safeImageSrc(src, dir) {
  const href = safeHref(src);
  if (href === null) return null;
  const parsed = new URL(href, BASE);
  if (parsed.origin !== BASE.origin) return parsed.protocol === "https:" ? href : null;
  // Astro imports the path exactly as written, so it must be the string the browser would read.
  if (src !== href) return null;
  const path = localImagePath(href);
  if (path === null) return null;
  if (dir === undefined) return href;
  return dir !== null && insideFolder(dir, path) && isRaster(resolve(dir, path)) ? href : null;
}

// The folder of the Markdown file being rendered, or null when the processor was given no file.
const folderOf = (file) => (typeof file?.path === "string" && file.path ? dirname(file.path) : null);

const COMMENT = /^<!--(?:(?!-->)[\s\S])*-->$/;
const FLOW = new Set(["root", "blockquote", "listItem", "footnoteDefinition"]);

// Markdown tree: HTML as text, a lone comment dropped, an unsafe link as its text, an unsafe image as its
// alt text. URLs are judged here as the author wrote them, before remark-rehype percent-encodes them.
export function remarkSafeMarkdown() {
  return (tree, file) => {
    const dir = folderOf(file);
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
          out.push(safeImageSrc(src, dir) === null ? { type: "text", value: child.alt ?? "" } : child);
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
  return (tree, file) => {
    const dir = folderOf(file);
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
        if (child.type === "element" && child.tagName === "img" && safeImageSrc(String(child.properties?.src ?? ""), dir) === null) {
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
  rehypePlugins: [rehypeSafeUrls, rehypeClaimMarkers, rehypeSections, rehypeReferences, rehypeCitations, rehypeTutorialLines],
  remarkRehype: { allowDangerousHtml: false }
};
