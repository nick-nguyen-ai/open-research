// The typeset PDFs of a Note, as the site build's PDF step recorded them (scripts/build-pdf.mjs): the manifest
// <data>/note-pdfs.json, { dir, notes: { <slug>: { a4, phone, source_sha256 } } }, where `dir` is the folder the
// step wrote the PDFs to and a4 and phone are their addresses on the site (/pdf/<slug>-a4.pdf).
import { join } from "node:path";

export const MANIFEST = "note-pdfs.json";
export const PDF_DIR = "pdf";

// The addresses of a Note's two PDFs for its page, or null: only a Note has them, and only when the manifest
// lists both (a build without LuaLaTeX lists none).
export function pdfLinks(manifest, slug, type) {
  if (type !== "note") return null;
  const entry = manifest?.notes?.[slug];
  if (!entry || typeof entry.a4 !== "string" || typeof entry.phone !== "string") return null;
  return { a4: entry.a4, phone: entry.phone };
}

// Each PDF the manifest lists, for the site to serve: its name under /pdf/ without .pdf, and its file.
export function pdfFiles(manifest) {
  const out = [];
  for (const entry of Object.values(manifest?.notes ?? {})) {
    for (const href of [entry.a4, entry.phone]) {
      const m = /^\/pdf\/([a-z0-9][a-z0-9-]*)\.pdf$/.exec(href ?? "");
      if (m) out.push({ name: m[1], file: join(manifest.dir, `${m[1]}.pdf`) });
    }
  }
  return out;
}
