import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { markdownConfig } from "./src/lib/render.mjs";
import { siteDataDir } from "./src/lib/site-paths.mjs";

// Pages import their derived data as ../data/<name>.json. When A4E_SITE_DATA names another folder (a
// build on a test fixture), those imports are pointed there, so the build never reads or writes src/data.
const dataAlias = process.env.A4E_SITE_DATA
  ? [{ find: /^(?:\.\.\/)+data\/([a-z-]+\.json)$/, replacement: `${siteDataDir().replace(/\\/g, "/")}/$1` }]
  : [];

export default defineConfig({
  site: "https://openresearch.example.internal",
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    resolve: { alias: dataAlias },
    // Pagefind's runtime is emitted into dist/pagefind/ by the `pagefind` CLI
    // *after* this build step, so it never exists on disk at bundle time -
    // tell Rollup not to try to resolve/bundle the dynamic import in
    // SearchOverlay.jsx and leave it as a runtime browser import instead.
    build: { rollupOptions: { external: ["/pagefind/pagefind.js"] } }
  },
  // Contribution Markdown is hostile input: raw HTML is shown as text and only safe URLs stay links (render.mjs).
  markdown: markdownConfig
});
