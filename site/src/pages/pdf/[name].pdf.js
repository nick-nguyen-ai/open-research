// The typeset PDFs of the published Notes, served at /pdf/<slug>-a4.pdf and /pdf/<slug>-phone.pdf. The build's
// PDF step (scripts/build-pdf.mjs) wrote them and listed them in the manifest; only what it lists is served, so
// a build without LuaLaTeX serves none.
import { readFileSync } from "node:fs";
import manifest from "../../data/note-pdfs.json";
import { pdfFiles } from "../../lib/note-pdf.mjs";

export function getStaticPaths() {
  return pdfFiles(manifest).map(({ name, file }) => ({ params: { name }, props: { file } }));
}

export function GET({ props }) {
  return new Response(readFileSync(props.file), { headers: { "Content-Type": "application/pdf" } });
}
