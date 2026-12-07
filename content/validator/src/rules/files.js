import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { DATA_EXTENSIONS, extensionOf, inventories, imageHeaderOk, isBinary, isText, MAX_FILE_BYTES } from "../files.js";
import { runField } from "../runs.js";

export const CHECKS = ["C-S8"];
export const KIND = "invariant";

const utf8 = new TextDecoder("utf-8", { fatal: true });

// A data file (.csv, .tsv, .jsonl) over 200 KB is allowed only when the run record that lists it as an
// output declares `supplied.synthetic` (spec 5.2). Declared synthetic data is still scanned by C-S7.
export const DATA_FILE_BYTES = 200 * 1024;

// The paths, relative to the contribution folder, that runs declaring synthetic data list as outputs.
function syntheticOutputs(contribution) {
  const paths = new Set();
  for (const run of contribution.evidence?.runs ?? []) {
    if (run.data?.supplied?.synthetic === undefined || run.data.supplied.synthetic === null) continue;
    for (const o of runField(run.data, "outputs") ?? []) {
      if (typeof o?.path === "string") paths.add(posix.join("evidence", posix.normalize(o.path)));
    }
  }
  return paths;
}

// C-S8 is an invariant check (spec 6.6): it runs on every contribution folder whatever the scope.
export function check(content) {
  const findings = [];
  for (const c of content.contributions) {
    const synthetic = syntheticOutputs(c);
    for (const f of inventories(c.dir).submission) {
      const problem = (message, fix) => findings.push({ file: f.abs, rule: "files", check: "C-S8", message, fix });
      if (f.symlink) {
        problem(`${f.path} is a symbolic link`, `replace ${f.path} with a regular file, or delete it`);
        continue;
      }
      // A run the plugin's run wrapper left pending (an output too large to copy) is not part of a contribution
      // until it is recorded (Task 60 fix round 1, C1).
      if (f.path.startsWith(".pending/")) {
        problem(
          `${f.path} is a run left pending, not yet recorded`,
          "record it with a4e run finish (a summary of each large output), or drop it with a4e run discard, in the work folder; then submit again"
        );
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
      if (text && !oversize && DATA_EXTENSIONS.includes(extensionOf(f.path)) && f.size > DATA_FILE_BYTES && !synthetic.has(f.path)) {
        problem(
          `${f.path} is a data file larger than 200 KB and no run declares it synthetic`,
          `shrink ${f.path} below 200 KB, leave it out, or, when a generator wrote it, add supplied.synthetic (generator and seed) to the run record that lists it as an output`
        );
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
