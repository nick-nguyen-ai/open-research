import Ajv from "ajv";
import addFormats from "ajv-formats";
import benchmark from "../../schemas/benchmark.schema.json" with { type: "json" };
import claims from "../../schemas/claims.schema.json" with { type: "json" };
import contribution from "../../schemas/contribution.schema.json" with { type: "json" };
import editors from "../../schemas/editors.schema.json" with { type: "json" };
import references from "../../schemas/references.schema.json" with { type: "json" };
import reviewType from "../../schemas/review-type.schema.json" with { type: "json" };
import runInput from "../../schemas/run-input.schema.json" with { type: "json" };
import runRecord from "../../schemas/run-record.schema.json" with { type: "json" };
import ruling from "../../schemas/ruling.schema.json" with { type: "json" };
import scorecard from "../../schemas/scorecard.schema.json" with { type: "json" };
import session from "../../schemas/session.schema.json" with { type: "json" };
import watchlist from "../../schemas/watchlist.schema.json" with { type: "json" };
import workManifest from "../../schemas/work-manifest.schema.json" with { type: "json" };

const SCHEMAS = {
  benchmark,
  claims,
  contribution,
  editors,
  references,
  "review-type": reviewType,
  "run-input": runInput,
  "run-record": runRecord,
  ruling,
  scorecard,
  session,
  watchlist,
  "work-manifest": workManifest
};

const ajv = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true });
addFormats(ajv);

const validators = {};
for (const [name, schema] of Object.entries(SCHEMAS)) {
  validators[name] = ajv.compile(schema);
}

// One reviewer's output alone (the "reviewer" definition of the scorecard), used by `finish`.
validators["reviewer-output"] = ajv.compile({
  $schema: scorecard.$schema,
  title: "Reviewer output",
  ...scorecard.definitions.reviewer,
  definitions: scorecard.definitions
});

// The standard's common checks (common.yaml `checks`): a list of the review type's check entries.
validators["check-list"] = ajv.compile({
  $schema: reviewType.$schema,
  title: "Check list",
  $ref: "#/definitions/checkList",
  definitions: reviewType.definitions
});

export function getValidator(name) {
  const v = validators[name];
  if (!v) throw new Error(`No schema named "${name}" in content/schemas/`);
  return v;
}

export function formatErrors(errors) {
  return (errors ?? [])
    .map((e) => `${e.instancePath || "/"} ${e.message}`)
    .join("; ");
}
