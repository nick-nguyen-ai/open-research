export const REQUIRED_HEADINGS = {
  "technical-report": ["Abstract", "Background", "Method", "Results", "Discussion", "How to replicate"],
  paper: ["Abstract", "Introduction", "Related work", "Method", "Results", "Discussion", "Conclusion", "How to replicate"],
  tutorial: ["You'll need", "You'll build", "Steps", "Wrap-up"],
  note: []
};

export const CHECKS = [];

export function check(content) {
  const findings = [];
  for (const c of content.contributions) {
    const required = REQUIRED_HEADINGS[c.frontmatter.type];
    if (!required) continue; // unknown type is the schema rule's finding, not ours
    const headings = [...c.body.matchAll(/^##\s+(.+?)\s*$/gm)].map((m) => m[1]);
    for (const h of required) {
      if (!headings.includes(h)) {
        findings.push({
          file: c.file,
          rule: "template",
          message: `missing required section "## ${h}" for type "${c.frontmatter.type}"`,
          fix: `add a "## ${h}" heading and its content to index.md`
        });
      }
    }
    if (c.body.trim().length < 100) {
      findings.push({
        file: c.file,
        rule: "template",
        message: "body is under 100 characters - add substance before publishing",
        fix: "write the body of the contribution; it must be at least 100 characters"
      });
    }
  }
  return findings;
}
