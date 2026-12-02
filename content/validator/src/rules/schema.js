import { getValidator } from "../schemas.js";

export const CHECKS = ["C-S1"];

// Fields that were renamed: using the old name is answered with the new one.
const RENAMED = { tier: "type", status: "lifecycle" };
// Fields that were removed outright, with what replaces them.
const REMOVED = {
  replication_bundle: "delete it; a verification record replaces the replication bundle",
  result: "delete it; state the result in the body",
  result_detail: "delete it; state the result in the body"
};

// One ajv error to { message, fix }. Returns null for errors that only restate
// the real cause (the "if" wrapper of a conditional).
function explain(e) {
  const at = e.instancePath || "/";
  if (e.keyword === "if") return null;

  if (e.keyword === "additionalProperties") {
    const field = e.params.additionalProperty;
    if (RENAMED[field] && at === "/") {
      return {
        message: `${at} has the retired field "${field}"; the field is now "${RENAMED[field]}"`,
        fix: `rename "${field}" to "${RENAMED[field]}" in the frontmatter`
      };
    }
    if (REMOVED[field] && at === "/") {
      return { message: `${at} has the retired field "${field}"`, fix: `${REMOVED[field]}` };
    }
    return {
      message: `${at} has the unknown field "${field}"`,
      fix: `remove "${field}" from the frontmatter, or fix its spelling`
    };
  }

  if (e.keyword === "required") {
    const field = e.params.missingProperty;
    return { message: `${at} is missing the required field "${field}"`, fix: requiredFix(field) };
  }

  if (e.keyword === "false schema") {
    const field = at.split("/").filter(Boolean).pop();
    return { message: `${at} is not allowed here`, fix: notAllowedFix(field) };
  }

  if (e.keyword === "maxItems" && at === "/tools") {
    return {
      message: `${at} must be empty when tools_not_applicable is set`,
      fix: 'keep either a "tools" list with at least one entry or "tools_not_applicable", not both'
    };
  }

  if (e.keyword === "enum") {
    return {
      message: `${at} ${e.message}: ${e.params.allowedValues.join(", ")}`,
      fix: `set ${at} to one of: ${e.params.allowedValues.join(", ")}`
    };
  }

  if (e.keyword === "pattern" && /\/authors\/\d+\/handle$/.test(at)) {
    return {
      message: `${at} ${e.message}`,
      fix: "use 1 to 39 letters, digits or hyphens for the handle, with no spaces or underscores"
    };
  }

  if (e.keyword === "minLength" && at === "/tools_not_applicable") {
    return {
      message: `${at} ${e.message}`,
      fix: "write at least 20 characters saying why no tools apply, or list the tools in \"tools\" instead"
    };
  }

  return { message: `${at} ${e.message}`, fix: `correct ${at} so that it ${e.message}` };
}

function requiredFix(field) {
  if (field === "paper_kind") return 'add paper_kind: "empirical" or "survey" for a paper';
  if (field === "superseded_by") return "add superseded_by with the id of the contribution that replaces this one";
  if (field === "handle") return "add the author's GitHub handle as handle";
  return `add "${field}" to the frontmatter`;
}

function notAllowedFix(field) {
  if (field === "paper_kind") return 'remove paper_kind, or set type to "paper"';
  if (field === "compares_items") return 'remove compares_items, or set type to "note"';
  if (field === "superseded_by") return 'remove superseded_by, or set lifecycle to "superseded"';
  return `remove "${field}"`;
}

// Findings for one failed validation: a single finding that lists every cause.
function findingFor(file, errors) {
  const parts = errors.map(explain).filter(Boolean);
  const messages = [...new Set(parts.map((p) => p.message))];
  const fixes = [...new Set(parts.map((p) => p.fix))];
  return { file, rule: "schema", check: "C-S1", message: messages.join("; "), fix: fixes.join("; ") };
}

export function check(content) {
  const findings = [];

  const validate = getValidator("contribution");
  for (const c of content.contributions) {
    if (!validate(c.frontmatter)) {
      findings.push(findingFor(c.file, validate.errors));
      continue;
    }
    if (c.frontmatter.id !== c.dirName) {
      findings.push({
        file: c.file,
        rule: "schema",
        check: "C-S1",
        message: `frontmatter id "${c.frontmatter.id}" must match directory name "${c.dirName}"`,
        fix: `rename the folder to "${c.frontmatter.id}" or set id to "${c.dirName}"`
      });
    }
  }

  checkGroup(content.benchmarks, "benchmark", findings);
  checkGroup(content.watchlist ?? [], "watchlist", findings);
  return findings;
}

function checkGroup(items, schemaName, findings) {
  const validate = getValidator(schemaName);
  for (const item of items) {
    if (!validate(item.data)) {
      findings.push(findingFor(item.file, validate.errors));
    }
  }
}
