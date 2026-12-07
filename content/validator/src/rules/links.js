import { existsSync } from "node:fs";
import { resolve, dirname, sep } from "node:path";

const LINK_RE = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

export const CHECKS = [];
// An invariant check (spec 6.6, N31): a relative link must resolve, and a pull request can break one held by an
// unchanged contribution by removing its target. It measures nothing against the rubric, so it runs on every
// contribution whatever the scope.
export const KIND = "invariant";

export function check(content) {
  const findings = [];
  const rootAbs = resolve(content.root);

  for (const c of content.contributions) {
    for (const m of c.body.matchAll(LINK_RE)) {
      const target = m[1];
      if (/^(?:https?:)?\/\//i.test(target) || target.startsWith("#") || target.startsWith("mailto:")) {
        continue;
      }
      const targetPath = resolve(dirname(c.file), target.split("#")[0]);
      if (targetPath !== rootAbs && !targetPath.startsWith(rootAbs + sep)) {
        findings.push({ file: c.file, rule: "links", message: `link "${target}" escapes the content directory`,
          fix: "link only to files inside the contribution folder, or use a full web address" });
      } else if (!existsSync(targetPath)) {
        findings.push({ file: c.file, rule: "links", message: `relative link "${target}" does not resolve to a file`,
          fix: `add the file "${target}", or correct the link` });
      }
    }
  }
  return findings;
}
