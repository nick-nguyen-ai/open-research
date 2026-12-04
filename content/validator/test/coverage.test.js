import { test } from "node:test";
import assert from "node:assert/strict";
import { RULES } from "../src/runner.js";
import { loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);

// Every `kind: script` check id configured in common.yaml and in each type file.
const configured = new Set();
for (const check of standard.common) if (check.kind === "script") configured.add(check.id);
for (const type of Object.values(standard.types)) for (const check of type.checks) if (check.kind === "script") configured.add(check.id);

test("every configured script check has exactly one implementing module, and no module claims an unconfigured id", () => {
  const owners = new Map();
  for (const rule of RULES) {
    for (const id of rule.CHECKS) owners.set(id, [...(owners.get(id) ?? []), rule]);
  }
  assert.deepEqual([...owners.keys()].sort(), [...configured].sort());
  for (const [id, modules] of owners) assert.equal(modules.length, 1, `${id} is listed by ${modules.length} rule modules`);
});
