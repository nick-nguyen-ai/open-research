// A type named after a property every object has must be refused like any other unknown type, not crash a rule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runValidation } from "../src/runner.js";
import { applicableChecks, loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const NOTE = fileURLToPath(new URL("./fixtures/valid-root/contributions/prompt-cache-evals/", import.meta.url));

for (const type of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
  test(`type ${type} is an unavailable type, not a crash`, () => {
    const work = mkdtempSync(join(tmpdir(), "a4e-type-"));
    try {
      const dir = join(work, "prompt-cache-evals");
      cpSync(NOTE, dir, { recursive: true });
      const index = join(dir, "index.md");
      writeFileSync(index, readFileSync(index, "utf8").replace("type: note", `type: ${type}`));
      const findings = runValidation(null, { contributionDir: dir, standardDir: STANDARD_DIR, today: "2026-12-03", notices: [] });
      assert.ok(findings.length > 0);
      assert.ok(findings.every((f) => f.fix));
      const standard = loadStandard(STANDARD_DIR);
      assert.throws(() => applicableChecks(standard, { type }), /is not available in this standard/);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
}
