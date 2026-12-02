import { readFileSync } from "node:fs";
import { inventories, imageHeaderOk, isBinary, isText, MAX_FILE_BYTES } from "../files.js";

export const CHECKS = ["C-S8"];

const utf8 = new TextDecoder("utf-8", { fatal: true });

// C-S8 is an invariant check (spec 6.6): it runs on every contribution folder whatever the scope.
// The 200 KB data rule needs run records and is added with the run-record checks.
export function check(content) {
  const findings = [];
  for (const c of content.contributions) {
    for (const f of inventories(c.dir).submission) {
      const problem = (message, fix) => findings.push({ file: f.abs, rule: "files", check: "C-S8", message, fix });
      if (f.symlink) {
        problem(`${f.path} is a symbolic link`, `replace ${f.path} with a regular file, or delete it`);
        continue;
      }
      const text = isText(f.path);
      const image = isBinary(f.path);
      if (!text && !image) {
        problem(
          `${f.path} is not an allowed file type`,
          `delete ${f.path}, or convert it to an allowed type (Markdown, CSV, JSON, YAML, source code or a PNG, JPEG, GIF or WebP image); SVG, notebooks, PDFs and archives are not allowed`
        );
        continue;
      }
      const oversize = f.size > MAX_FILE_BYTES;
      if (oversize) {
        problem(`${f.path} is larger than 5 MB`, `shrink ${f.path} below 5 MB, or leave it out`);
      }
      if (text) {
        if (oversize) continue;
        try {
          utf8.decode(readFileSync(f.abs));
        } catch {
          problem(`${f.path} is not valid UTF-8 text`, `save ${f.path} as UTF-8, or delete it if it is not text`);
        }
      } else if (!imageHeaderOk(f.abs)) {
        problem(
          `${f.path} is empty or its contents do not match its extension`,
          `replace ${f.path} with a real image of the type its extension names, or delete it`
        );
      }
    }
  }
  return findings;
}
