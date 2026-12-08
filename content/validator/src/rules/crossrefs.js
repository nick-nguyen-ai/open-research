export const CHECKS = [];
// An invariant check (spec 6.6, N31): it checks that the tree's references resolve, which a pull request can break
// by removing a target that an unchanged contribution names (a benchmark, a contribution). It measures nothing
// against the rubric, so it runs on every contribution whatever the scope.
export const KIND = "invariant";

export function check(content) {
  const findings = [];
  const contributionIds = new Set(content.contributions.map((c) => c.frontmatter.id).filter(Boolean));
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
