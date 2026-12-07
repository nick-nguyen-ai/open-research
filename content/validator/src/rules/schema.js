import { join, posix } from "node:path";
import { getValidator } from "../schemas.js";
import { runField } from "../runs.js";
import { typeConfig, unavailableTypeMessage } from "../standard.js";

// schema.js still emits C-S3 and C-S5 findings for claim, run and reference records that fail their schema; the
// ids are owned (and listed in CHECKS) by claims.js and references.js, so each id has exactly one implementing module.
export const CHECKS = ["C-S1"];
export const KIND = "publication";

const PLACE_RUN = "the run record";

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
function explain(e, place) {
  const at = e.instancePath || "/";
  if (e.keyword === "if") return null;
  // The branches of a "one of" each fail on their own "required"; the "oneOf" error says it once.
  if (e.keyword === "required" && e.schemaPath.includes("/oneOf/")) return null;
  // The branches of an "any of" each fail on their own; the "anyOf" error says it once.
  if (e.schemaPath.includes("/anyOf/")) return null;
  if (e.keyword === "anyOf" && e.schemaPath === "#/then/anyOf" && e.instancePath.endsWith("/code")) {
    return {
      message: `${e.instancePath} has dirty: true, so it must have "patch" or "unrebuildable", or list the untracked files it saved under "untracked"`,
      fix: 'add "patch" with its "patch_sha256" (the saved git diff), "untracked" (the untracked files saved), or "unrebuildable" with the reason the code could not be saved'
    };
  }
  if (e.keyword === "not" && e.schemaPath === "#/not" && e.instancePath.endsWith("/code")) {
    return {
      message: `${e.instancePath} has "unrebuildable" and also a saved patch or a copied untracked file; code that cannot be rebuilt keeps neither`,
      fix: 'keep "unrebuildable" with no "patch", "patch_sha256" or untracked entry without "same_as", or drop "unrebuildable" when the code was saved whole'
    };
  }
  if (e.keyword === "anyOf") {
    const field = (e.instancePath || "/").split("/").filter(Boolean).pop();
    const accepted = ANY_OF[field];
    return {
      message: `${e.instancePath || "/"} is not an accepted value${accepted ? `; ${accepted}` : ""}`,
      fix: `correct ${e.instancePath || "/"}${accepted ? `: ${accepted}` : ""}`
    };
  }
  if (e.keyword === "oneOf") {
    return {
      message: `${at} must have exactly one of "values" or "table"`,
      fix: 'give the claim either a "values" list or a "table", not both and not neither'
    };
  }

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
      fix: `remove "${field}" from ${place}, or fix its spelling`
    };
  }

  if (e.keyword === "required") {
    const field = e.params.missingProperty;
    return { message: `${at} is missing the required field "${field}"`, fix: requiredFix(field, place) };
  }

  if (e.keyword === "false schema") {
    const field = at.split("/").filter(Boolean).pop();
    return { message: `${at} is not allowed here`, fix: notAllowedFix(field, place) };
  }

  if (e.keyword === "maxItems" && at === "/tools") {
    return {
      message: `${at} must be empty when tools_not_applicable is set`,
      fix: 'keep either a "tools" list with at least one entry or "tools_not_applicable", not both'
    };
  }

  if (e.keyword === "minItems" && /\/outputs$/.test(at)) {
    return {
      message: `${at} is empty, but the run has exit_code 0`,
      fix: "list the files the run wrote under outputs, or record the real exit code if the run failed"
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

  if (e.keyword === "pattern" && at.endsWith("/same_as")) {
    return {
      message: `${at} is not a plain path under code/ (the work folder's evidence/code/ copy the file equals)`,
      fix: 'write it as "code/<path>", with "/" between the parts and no ".", ".." or empty part and no backslash'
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

// What an "any of" field accepts, by field name, for the run record.
const ANY_OF = {
  exit_code: 'an integer, or "unknown"',
  code: 'a code object, or "unknown"',
  lockfile: 'the lock file\'s path and sha256, or "none" when the environment was made without one',
  started: 'a date-time such as 2026-11-20T09:14:00Z, or "unknown"',
  ended: 'a date-time such as 2026-11-20T09:52:10Z, or "unknown"'
};

function requiredFix(field, place) {
  if (field === "paper_kind") return 'add paper_kind: "empirical" or "survey" for a paper';
  if (field === "superseded_by") return "add superseded_by with the id of the contribution that replaces this one";
  if (field === "handle") return "add the author's GitHub handle as handle";
  return `add "${field}" to ${place}`;
}

function notAllowedFix(field, place) {
  if (field === "paper_kind") return 'remove paper_kind, or set type to "paper"';
  if (field === "compares_items") return 'remove compares_items, or set type to "note"';
  if (field === "superseded_by") return 'remove superseded_by, or set lifecycle to "superseded"';
  return `remove "${field}" from ${place}`;
}

// Findings for one failed validation: a single finding that lists every cause.
function findingFor(file, errors, { check = "C-S1", place = "the frontmatter" } = {}) {
  const parts = errors.map((e) => explain(e, place)).filter(Boolean);
  const messages = [...new Set(parts.map((p) => p.message))];
  const fixes = [...new Set(parts.map((p) => p.fix))];
  return { file, rule: "schema", check, message: messages.join("; "), fix: fixes.join("; ") };
}

export function check(content, ctx) {
  const findings = [];

  const validate = getValidator("contribution");
  for (const c of content.contributions) {
    if (!validate(c.frontmatter)) {
      findings.push(findingFor(c.file, validate.errors));
    } else {
      if (c.frontmatter.id !== c.dirName) {
        findings.push({
          file: c.file,
          rule: "schema",
          check: "C-S1",
          message: `frontmatter id "${c.frontmatter.id}" must match directory name "${c.dirName}"`,
          fix: `rename the folder to "${c.frontmatter.id}" or set id to "${c.dirName}"`
        });
      }
      // A type the schema knows but the standard has no file for is not available yet (spec 6.1).
      if (ctx?.standard && !typeConfig(ctx.standard, c.frontmatter.type)) {
        findings.push({
          file: c.file,
          rule: "schema",
          check: "C-S1",
          message: unavailableTypeMessage(ctx.standard, c.frontmatter.type),
          fix: "Choose an available type, or wait for a plugin release that adds it."
        });
      }
    }
  }

  checkEvidence(content, findings);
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

// The claim registry (C-S3) and the reference list (C-S5). A missing or empty file is not an
// error here: whether a marker has a claim is the claims rule's question.
function checkEvidence(content, findings) {
  const claims = getValidator("claims");
  const references = getValidator("references");
  const runRecord = getValidator("run-record");
  for (const c of content.contributions) {
    const evidence = c.evidence;
    if (!evidence) continue;
    for (const run of evidence.runs) {
      if (!runRecord(run.data)) {
        findings.push(findingFor(run.file, runRecord.errors, { check: "C-S3", place: PLACE_RUN }));
      } else {
        checkOutputPrefix(run, findings);
        checkCodeEvidence(run, evidence, findings);
      }
    }
    const evidenceDir = join(c.dir, "evidence");
    if (evidence.claims.length > 0 && !claims(evidence.claims)) {
      findings.push(findingFor(join(evidenceDir, "claims.yaml"), claims.errors, { check: "C-S3", place: "the claim" }));
    }
    if (evidence.references.length > 0 && !references(evidence.references)) {
      findings.push(
        findingFor(join(evidenceDir, "references.yaml"), references.errors, { check: "C-S5", place: "the reference" })
      );
    }
  }
}

// Each run writes to its own folder, evidence/results/<run-id>/ (spec 5.4). The prefix depends on
// the record's own id, so a JSON Schema cannot say it.
function checkOutputPrefix(run, findings) {
  const prefix = `results/${run.data.id}/`;
  for (const o of run.data.observed.outputs) {
    const path = posix.normalize(o.path);
    if (path.startsWith(prefix)) continue;
    findings.push({
      file: run.file,
      rule: "schema",
      check: "C-S3",
      message: `output path "${o.path}" of run "${run.data.id}" must start with ${prefix}`,
      fix: `rerun with a separate output folder so the run writes under evidence/${prefix}, or correct the path in the record`
    });
  }
}

// The code evidence a run record names is really there, with the hash the record gives (Task 60, and Task 61
// ruling 1a): the saved patch (`patch`, below evidence/, with `patch_sha256`), each copied untracked file
// (evidence/code/untracked/<run id>/<path>, with its sha256) and each untracked file listed by `same_as` (it was not
// copied, because it was byte for byte a file of the work folder's evidence/code/; that file is then the only copy of
// the code, so it must be in the contribution unchanged). Each is looked up among the evidence files the loader
// hashed; no path taken from the record is opened, and no finding quotes a file's content. The schema already holds
// same_as to a plain path under code/, so it is compared with the evidence files as it is.
function checkCodeEvidence(run, evidence, findings) {
  const code = runField(run.data, "code");
  if (code === null || typeof code !== "object") return;
  const held = new Map(evidence.files.map((f) => [f.path, f.sha256]));
  const id = run.data.id;
  const flag = (message, fix) => findings.push({ file: run.file, rule: "schema", check: "C-S3", message, fix });
  const rerun = "or run again so that the record names the code the contribution holds";
  if (typeof code.patch === "string") {
    const path = posix.normalize(code.patch);
    const hash = held.get(path);
    if (hash === undefined) {
      flag(`the patch evidence/${code.patch} of run "${id}" is not in the contribution`,
        `put the patch the run saved back at evidence/${code.patch}, ${rerun}`);
    } else if (hash !== code.patch_sha256) {
      flag(`the patch evidence/${code.patch} of run "${id}" does not have the sha256 the record gives as patch_sha256`,
        `put back the patch the run saved, unchanged (a patch is never edited), ${rerun}`);
    }
  }
  if (!Array.isArray(code.untracked)) return;
  for (const entry of code.untracked) {
    if (typeof entry.same_as === "string") {
      const hash = held.get(entry.same_as);
      if (hash === undefined) {
        flag(`untracked file "${entry.path}" of run "${id}" is listed as the same as evidence/${entry.same_as}, which the contribution does not hold`,
          `put the file back at evidence/${entry.same_as}, as it was when the run started, ${rerun}`);
      } else if (hash !== entry.sha256) {
        flag(`untracked file "${entry.path}" of run "${id}" is listed as the same as evidence/${entry.same_as}, which does not have the sha256 the record gives`,
          `put back evidence/${entry.same_as} as it was when the run started (a file a record names by same_as is never changed), ${rerun}`);
      }
      continue;
    }
    const copy = `code/untracked/${id}/${entry.path}`;
    const hash = held.get(posix.normalize(copy));
    if (hash === undefined) {
      flag(`untracked file "${entry.path}" of run "${id}" was copied to evidence/${copy}, which the contribution does not hold`,
        `put the copy the run saved back at evidence/${copy}, ${rerun}`);
    } else if (hash !== entry.sha256) {
      flag(`untracked file "${entry.path}" of run "${id}": its copy evidence/${copy} does not have the sha256 the record gives`,
        `put back the copy the run saved, unchanged, ${rerun}`);
    }
  }
}
