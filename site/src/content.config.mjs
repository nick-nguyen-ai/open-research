import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { isAbsolute, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { contentRoot } from "./lib/site-paths.mjs";

const SITE_ROOT = fileURLToPath(new URL("..", import.meta.url));
// The loader resolves `base` as a URL against the site folder, so it gets a relative path with forward
// slashes (a Windows path string would read as a URL with scheme "d:").
// A content root on another Windows drive has no relative path and is refused with a clear message.
const fromSite = relative(SITE_ROOT, join(contentRoot(), "contributions"));
if (isAbsolute(fromSite)) throw new Error(`A4E_CONTENT_ROOT ${contentRoot()} must be on the same drive as the site (${SITE_ROOT})`);
const base = fromSite.split("\\").join("/");

// One index.md per contribution folder; evidence/ and reviews/ beside it are not matched.
const files = glob({ pattern: "*/index.md", base });

// The store is cleared before every load. Astro's glob loader (astro 5.18.2) keeps the cached entries
// of an earlier build when it finds no file, and keeps a cached render when an entry with the same id
// and text moves to another folder; either way a build would show pages of another content root.
const contributions = defineCollection({
  loader: {
    name: "contributions",
    load: async (context) => {
      context.store.clear();
      await files.load(context);
    }
  }
});

export const collections = { contributions };
