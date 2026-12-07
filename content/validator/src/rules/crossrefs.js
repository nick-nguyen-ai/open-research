export const CHECKS = [];
export const KIND = "publication";

// A reference is resolved against every loaded contribution (`ctx.allContributions`), so a changed contribution may
// name one the pull request does not touch; only the contributions given are checked.
export function check(content, ctx) {
  const findings = [];
  const contributionIds = new Set((ctx?.allContributions ?? content.contributions).map((c) => c.frontmatter.id).filter(Boolean));
  const benchmarkIds = new Set(content.benchmarks.map((b) => b.data?.id).filter(Boolean));

  const flag = (file, message, fix) => findings.push({ file, rule: "crossref", message, fix });

  // A single folder has no registry or sibling contributions to resolve against.
  if (content.partial) return findings;

  for (const c of content.contributions) {
    for (const b of c.frontmatter.benchmarks ?? []) {
      if (!benchmarkIds.has(b)) flag(c.file, `benchmark "${b}" is not in the benchmark registry`,
        `add benchmarks/${b}.yaml, or remove "${b}" from the benchmarks list`);
    }
    for (const rel of c.frontmatter.related?.internal ?? []) {
      if (!contributionIds.has(rel)) flag(c.file, `related.internal "${rel}" does not match any contribution`,
        `set related.internal to the id of an existing contribution, or remove "${rel}"`);
    }
  }
  for (const w of content.watchlist ?? []) {
    const rc = w.data?.resulting_contribution;
    if (rc && !contributionIds.has(rc)) {
      flag(w.file, `resulting_contribution "${rc}" does not match any contribution`,
        `set resulting_contribution to the id of an existing contribution, or remove it`);
    }
  }
  return findings;
}
