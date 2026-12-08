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
      message: `${e.instancePath} has dirty: true, so it must have "patch" or "unrebuildable", list the untracked files it saved under "untracked", or count the untracked files it left out of its code under "untracked_elsewhere"`,
      fix: 'add "patch" with its "patch_sha256" (the saved git diff), "untracked" (the untracked files saved), "untracked_elsewhere" (how many untracked files the run left out of its code, such as those outside the fresh folder of a clean run), or "unrebuildable" with the reason the code could not be saved'
    };
  }
  if (e.keyword === "const" && e.schemaPath === "#/allOf/0/then/properties/dirty/const" && e.instancePath.endsWith("/code/dirty")) {
    const code = e.instancePath.slice(0, -"/dirty".length);
    return {
      message: `${code} counts untracked files the run left out of its code under "untracked_elsewhere", so it must have dirty: true`,
      fix: 'set dirty: true, since untracked files were in the repository when the run started, or drop "untracked_elsewhere" when there were none'
    };
  }
  if (e.keyword === "not" && e.schemaPath === "#/not" && e.instancePath.endsWith("/code")) {
    return {
      message: `${e.instancePath} has "unrebuildable" and also a saved patch or untracked files; code that cannot be rebuilt keeps none of them`,
      fix: 'keep "unrebuildable" with no "patch", "patch_sha256" or "untracked", or drop "unrebuildable" when the code was saved whole'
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

  // The run joins an untracked file's path below evidence/code/untracked/<run id>/, so a path that could leave that
  // folder, or name its file two ways, is refused (fix wave F7).
  if (e.keyword === "pattern" && /\/code\/untracked\/\d+\/path$/.test(at)) {
    return {
      message: `${at} is not a plain relative path`,
      fix: "write the file's path relative to the folder the run worked in, with / between folders and no empty, . or .. part, as the run recorded it"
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
// ruling 1a and fix round 1): the saved patch (`patch`, below evidence/, with `patch_sha256`) and each untracked file,
// which the run copied to evidence/code/untracked/<run id>/<path> (every one: a record never names a file that a later
// step, a repair or a new copy, may change). Each is looked up among the evidence files the loader hashed; no path
// taken from the record is opened, and no finding quotes a file's content. A run's own copies are never changed, so
// the fix is to put back what the run saved; a later run cannot clear a finding on an earlier record. The patch must
// be named runs/<run id>.patch, and the schema allows each untracked path only as a plain relative path, so no name in
// the record can lead the lookup to a file the run does not own (fix wave F7).
function checkCodeEvidence(run, evidence, findings) {
  const code = runField(run.data, "code");
  if (code === null || typeof code !== "object") return;
  const held = new Map(evidence.files.map((f) => [f.path, f.sha256]));
  const id = run.data.id;
  const flag = (message, fix) => findings.push({ file: run.file, rule: "schema", check: "C-S3", message, fix });
  const kept = "a run's own saved code is never edited or deleted, so restore it from the work folder or from a copy";
  if (typeof code.patch === "string") {
    // The run saves its patch at runs/<run id>.patch, and nowhere else: another name, even one that resolves to it,
    // could point the hash check at a file the record does not own (fix wave F7).
    const path = `runs/${id}.patch`;
    if (code.patch !== path) {
      flag(`the patch of run "${id}" is named ${code.patch}, but a run's patch is always ${path}`,
        `set patch to ${path}, the path the run saved its patch at`);
    } else if (held.get(path) === undefined) {
      flag(`the patch evidence/${code.patch} of run "${id}" is not in the contribution`,
        `put the patch the run saved back at evidence/${code.patch} (${kept})`);
    } else if (held.get(path) !== code.patch_sha256) {
      flag(`the patch evidence/${code.patch} of run "${id}" does not have the sha256 the record gives as patch_sha256`,
        `put back the patch the run saved, unchanged (${kept})`);
    }
  }
  if (!Array.isArray(code.untracked)) return;
  for (const entry of code.untracked) {
    const copy = `code/untracked/${id}/${entry.path}`;
    const hash = held.get(copy);
    if (hash === undefined) {
      flag(`untracked file "${entry.path}" of run "${id}" was copied to evidence/${copy}, which the contribution does not hold`,
        `put the copy the run saved back at evidence/${copy} (${kept})`);
    } else if (hash !== entry.sha256) {
      flag(`untracked file "${entry.path}" of run "${id}": its copy evidence/${copy} does not have the sha256 the record gives`,
        `put back the copy the run saved, unchanged (${kept})`);
    }
  }
}
