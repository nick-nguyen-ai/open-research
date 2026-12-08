// C-S2: every section the type's template requires is present. The sections come from the
// standard's type file (`sections.required`, plus each `when` group whose condition holds for the
// contribution's frontmatter), not from this file. A contribution whose type the standard does not
// have is the schema rule's finding (C-S1), so it is skipped here.
import { sectionOf } from "../prose.js";
import { appliesTo, typeConfig } from "../standard.js";

export const CHECKS = ["C-S2"];
export const KIND = "publication";

function requiredSections(type, frontmatter) {
  const required = [...type.sections.required];
  for (const group of type.sections.when ?? []) {
    if (appliesTo(group.applies_when, frontmatter)) required.push(...group.required);
  }
  return [...new Set(required)];
}

export function check(content, ctx) {
  const findings = [];
  for (const c of content.contributions) {
    const type = typeConfig(ctx.standard, c.frontmatter.type);
    if (!type) continue;
    for (const heading of requiredSections(type, c.frontmatter)) {
      // sectionOf reads `##` headings only and ignores headings inside code and comments.
      if (sectionOf(c.body, heading)) continue;
      findings.push({
        file: c.file,
        rule: "template",
        check: "C-S2",
        message: `missing required section "## ${heading}" for type "${c.frontmatter.type}"`,
        fix: `add a "## ${heading}" heading and its content to index.md`
      });
    }
  }
  return findings;
}
