import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Scorecard immutability (spec 5.5, 6.6 step 3; B03, N26): no scorecard file that is on main is modified or
// deleted in a pull request; only new rounds may be added. It is an invariant check: it runs on every
// contribution on main, whatever the scope, so a pull request cannot rewrite the scorecard of a contribution
// it does not otherwise touch. Files are compared as bytes, not as parsed JSON. It needs `ctx.baseContent`;
// the CLI requires --base-root with --changed-files (CI), and a local run without a base does not check it.
// Its findings carry `rule: "scorecard"`, like the verification's, so the report shows them together.
export const CHECKS = [];
export const KIND = "invariant";

const RULE = "scorecard";
const ROUND_FILE = /^round-([0-9]+)\.json$/;

// Every scorecard file of one contribution folder, author and independent: { rel, abs }.
function scorecardFiles(dir) {
  const found = [];
  for (const sub of ["reviews", "reviews/independent"]) {
    const folder = join(dir, ...sub.split("/"));
    if (!existsSync(folder) || !statSync(folder).isDirectory()) continue;
    for (const name of readdirSync(folder).sort()) {
      const abs = join(folder, name);
      if (ROUND_FILE.test(name) && statSync(abs).isFile()) found.push({ rel: `${sub}/${name}`, abs });
    }
  }
  return found;
}

export function check(content, ctx) {
  const findings = [];
  if (!ctx?.baseContent || content.partial) return findings;
  for (const base of ctx.baseContent.contributions) {
    const dir = join(content.root, "contributions", base.dirName);
    for (const { rel, abs } of scorecardFiles(base.dir)) {
      const now = join(dir, ...rel.split("/"));
      const label = `contributions/${base.dirName}/${rel}`;
      let problem = null;
      if (!existsSync(now)) problem = "deleted";
      else if (!statSync(now).isFile()) problem = "replaced by something that is not a file";
      else if (!readFileSync(abs).equals(readFileSync(now))) problem = "modified";
      if (problem) {
        findings.push({
          file: now, rule: RULE,
          message: `the scorecard ${label} is on main and was ${problem} in this pull request; a scorecard is never changed after it is written`,
          fix: "restore the scorecard from main; add a new round instead"
        });
      }
    }
  }
  return findings;
}
