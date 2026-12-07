import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { check } from "../src/rules/links.js";
import { runValidation } from "../src/runner.js";
import { STANDARD_DIR } from "./standard-dir.js";

const root = fileURLToPath(new URL("./fixtures/valid-root/", import.meta.url));
const dir = join(root, "contributions", "prompt-cache-evals");
const file = join(dir, "index.md");

function contribution(body, frontmatter = {}) {
  return {
    root,
    contributions: [{ dirName: "prompt-cache-evals", dir, file, frontmatter, body, raw: "" }],
    benchmarks: [], errors: []
  };
}

test("resolving relative link and external links pass", () => {
  const body = "See [the bundle](bundle/README.md) and [Anthropic docs](https://docs.anthropic.com) and [top](#summary).";
  assert.deepEqual(check(contribution(body)), []);
});

test("broken relative link is flagged", () => {
  const findings = check(contribution("See [missing](bundle/nope.md)."));
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule, "links");
  assert.match(findings[0].message, /bundle\/nope\.md/);
});

test("link escaping the content root is flagged", () => {
  const findings = check(contribution("See [escape](../../../../../etc/passwd)."));
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /escapes/);
});

// ---- Task 51 fix round 1: links is an invariant rule ----

test("a pull request changing X that deletes a file an unchanged contribution Y links to gets the links finding", () => {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-links-scope-"));
  try {
    cpSync(root, tmp, { recursive: true });
    const y = join(tmp, "contributions", "other-note");
    cpSync(join(tmp, "contributions", "prompt-cache-evals"), y, { recursive: true });
    const index = join(y, "index.md");
    writeFileSync(index, `${readFileSync(index, "utf8").replace("id: prompt-cache-evals", "id: other-note")}\nSee [their bundle](../prompt-cache-evals/bundle/README.md).\n`);
    const scope = { changed: new Set(["prompt-cache-evals"]), records: new Set() };
    const links = () => runValidation(tmp, { standardDir: STANDARD_DIR, scope }).filter((f) => f.rule === "links");
    assert.deepEqual(links(), []);
    rmSync(join(tmp, "contributions", "prompt-cache-evals", "bundle", "README.md"));
    const findings = links();
    assert.equal(findings.length, 1);
    assert.equal(findings[0].file, index);
    assert.match(findings[0].message, /\.\.\/prompt-cache-evals\/bundle\/README\.md" does not resolve/);
    assert.ok(findings[0].fix);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
