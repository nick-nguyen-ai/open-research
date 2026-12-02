import Ajv from "ajv";
import addFormats from "ajv-formats";
import benchmark from "../../schemas/benchmark.schema.json" with { type: "json" };
import claims from "../../schemas/claims.schema.json" with { type: "json" };
import contribution from "../../schemas/contribution.schema.json" with { type: "json" };
import references from "../../schemas/references.schema.json" with { type: "json" };
import watchlist from "../../schemas/watchlist.schema.json" with { type: "json" };

const SCHEMAS = { benchmark, claims, contribution, references, watchlist };

const ajv = new Ajv({ allErrors: true, strict: true });
addFormats(ajv);

const validators = {};
for (const [name, schema] of Object.entries(SCHEMAS)) {
  validators[name] = ajv.compile(schema);
}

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
