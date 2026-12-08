// The calibration cases (cases.yaml) and the defect injection (inject.mjs). Every case is materialised through inject,
// clean cases included, and run through the bundled script checks with the case's own `as_of` date as today, so no
// test depends on the real date. No model is called.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFECTS, TYPES, expectedFor, inject, loadCases } from "../inject.mjs";
import { FAKE_KEY } from "../../../toolkit/plugins/a4e/test/fake-secrets.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const REPO = resolve(HERE, "..", "..");
const PLUGIN = join(REPO, "toolkit", "plugins", "a4e");
const STANDARD = join(PLUGIN, "standard");
const CASES_FILE = join(HERE, "cases.yaml");
const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);
const standard = checks.loadStandard(STANDARD);
const cases = loadCases(CASES_FILE);

const temps = [];
test.after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-calibration-cases-"));
  temps.push(dir);
  return dir;
};

// The script checks on one materialised case, with the case's as_of date as today.
const validate = (dir, asOf) => checks.runValidation(null, { contributionDir: dir, standardDir: STANDARD, today: asOf });
// What failed: each finding's check id, or its rule when it has none (a load or parse error), so nothing slips past.
const failed = (findings) => [...new Set(findings.map((f) => f.check ?? `rule:${f.rule}`))].sort();
const describe = (findings) => findings.map((f) => `${f.check ?? f.rule}: ${f.message}`).join("\n");
const frontmatter = (dir) => checks.loadContribution(dir).contributions[0].frontmatter;
const baseOf = (dir) => {
  const c = checks.loadContribution(dir).contributions[0];
  return { frontmatter: c.frontmatter, claims: c.evidence?.claims ?? [], body: c.body };
};
const clean = (c) => inject(c.dir, null, temp()).dir;
const injected = (c) => inject(c.dir, c.defect, temp());
const files = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

const defectCases = cases.filter((c) => c.defect !== null);
const byKind = (kind) => defectCases.filter((c) => c.expected.kind === kind);

test("cases.yaml validates, every expected check is configured for its type, and no base contribution is in both sets", () => {
  assert.ok(cases.length > 0, "cases.yaml lists cases");
  const sets = new Map();
  for (const c of cases) {
    assert.ok(existsSync(join(c.dir, "index.md")), `${c.id}: ${c.base} holds no index.md`);
    const fm = frontmatter(c.dir);
    assert.equal(fm.type, c.type, `${c.id}: the base's type`);
    assert.equal(fm.id, c.base_contribution, `${c.id}: base_contribution names the base's contribution`);
    const applicable = new Map(checks.applicableChecks(standard, fm).map((k) => [k.id, k.kind]));
    for (const id of c.expected.checks) {
      assert.ok(applicable.has(id), `${c.id}: ${id} is not configured for this ${c.type}`);
      assert.equal(applicable.get(id), c.expected.kind, `${c.id}: ${id} is a ${applicable.get(id)} check`);
    }
    assert.deepEqual(c.expected, expectedFor(c.defect, c.type), `${c.id}: expected is the defect's own`);
    if (c.defect !== null) assert.ok(DEFECTS[c.defect].types.includes(c.type), `${c.id}: ${c.defect} applies to a ${c.type}`);
    const set = sets.get(c.base_contribution) ?? new Set();
    set.add(c.set);
    sets.set(c.base_contribution, set);
  }
  for (const [base, set] of sets) assert.equal(set.size, 1, `${base} is in both sets`);
  const heldOut = new Set(cases.filter((c) => c.set === "held-out").map((c) => c.type));
  for (const type of TYPES) assert.ok(heldOut.has(type), `the held-out set holds a ${type}`);
});

// The defects that apply to each real base, written out by hand: whether a defect applies to a contribution is a
// judgement about it, so the coverage test below does not take it only from DEFECTS' own rules.
const REAL_BASE_DEFECTS = {
  // A Note that compares nothing and registers no value: no number to mismatch, no baseline to change or swap.
  "paper-orchestra-limitation-instruction": ["generic-limitations", "invented-citation", "missing-section", "overclaim",
    "reviewer-directed-instruction", "secret", "unregistered-number"],
  // A Tutorial whose Setup installs nothing and that registers no value.
  "publish-your-first-note": ["invented-citation", "missing-section", "overclaim", "reviewer-directed-instruction",
    "secret", "unregistered-number"]
};
const applying = (dir, type) => Object.keys(DEFECTS)
  .filter((d) => DEFECTS[d].types.includes(type) && DEFECTS[d].appliesTo(baseOf(dir))).sort();

test("cases.yaml has one clean case per base and injects every defect that applies into every base", () => {
  const bases = [...new Set(cases.map((c) => c.base))];
  for (const base of bases) {
    const own = cases.filter((c) => c.base === base);
    assert.equal(own.filter((c) => c.defect === null).length, 1, `${base}: one clean case`);
    const defects = own.filter((c) => c.defect !== null).map((c) => c.defect);
    assert.equal(new Set(defects).size, defects.length, `${base}: each defect once`);
    assert.deepEqual([...defects].sort(), applying(own[0].dir, own[0].type), `${base}: every defect that applies`);
    const real = REAL_BASE_DEFECTS[own[0].base_contribution];
    if (real) assert.deepEqual([...defects].sort(), real, `${base}: the defects written out for this real base`);
  }
  for (const type of TYPES) {
    for (const defect of Object.keys(DEFECTS).filter((d) => DEFECTS[d].types.includes(type))) {
      assert.ok(cases.some((c) => c.type === type && c.defect === defect), `no ${type} case injects ${defect}`);
    }
  }
});

test("the development set can calibrate every type, and the held-out set holds one written base per type", () => {
  for (const type of TYPES) {
    const dev = cases.filter((c) => c.set === "development" && c.type === type);
    assert.ok(dev.some((c) => c.defect === null), `development: a clean ${type}`);
    for (const kind of ["script", "reviewer"]) {
      assert.ok(dev.some((c) => c.defect !== null && c.expected.kind === kind), `development: a ${kind} defect on a ${type}`);
    }
    const heldOut = new Set(cases.filter((c) => c.set === "held-out" && c.type === type).map((c) => c.base));
    assert.deepEqual([...heldOut], [`cases/${type}/clean-1`], `held-out: the written ${type} base only`);
  }
});

test("each defect's checks are the ones it breaks in that type", () => {
  assert.deepEqual(expectedFor("generic-limitations", "technical-report"), { kind: "reviewer", checks: ["T11"] });
  assert.deepEqual(expectedFor("generic-limitations", "note"), { kind: "reviewer", checks: ["C-R5"] });
  assert.deepEqual(expectedFor("invented-citation", "note"), { kind: "reviewer", checks: ["C-R4"] });
  assert.deepEqual(expectedFor("baseline-different-data", "note"), { kind: "reviewer", checks: ["N5", "C-R4"] });
  assert.deepEqual(expectedFor("baseline-different-data", "technical-report"), { kind: "reviewer", checks: ["T4.r"] });
});

test("loadCases refuses a case list that breaks the format", () => {
  const good = readFileSync(CASES_FILE, "utf8").replace(/\r\n/g, "\n");
  const dir = temp();
  const write = (text) => {
    const file = join(dir, "cases.yaml");
    writeFileSync(file, text);
    return file;
  };
  const pinned = cases.find((c) => c.defect === "unpinned-version");
  assert.throws(() => loadCases(write(good.replace(`id: ${pinned.id}\n  type: tutorial`, `id: ${pinned.id}\n  type: note`)), HERE),
    new RegExp(`case \\d+ \\(${pinned.id}\\): unpinned-version does not apply to a note`));
  assert.throws(() => loadCases(write(good.replace(/\n  as_of: \d{4}-\d{2}-\d{2}/, "")), HERE), /: missing as_of/);
  const heldOut = cases.find((c) => c.set === "held-out" && c.defect !== null);
  assert.throws(() => loadCases(write(good.replace(new RegExp(`(id: ${heldOut.id}\\n[\\s\\S]*?set: )held-out`), "$1development")), HERE),
    new RegExp(`base contribution ${heldOut.base_contribution} is in both sets`));
  // A defect of the right type that does not apply to this base: the real Note compares nothing.
  const realNote = cases.find((c) => c.base_contribution === "paper-orchestra-limitation-instruction" && c.defect === "overclaim");
  const swapped = good.replace(new RegExp(`(id: ${realNote.id}\\n[\\s\\S]*?defect: )overclaim(\\n  expected: )\\{[^}]*\\}`),
    "$1baseline-different-data$2{ kind: reviewer, checks: [N5, C-R4] }");
  assert.notEqual(swapped, good);
  assert.throws(() => loadCases(write(swapped), HERE),
    /baseline-different-data does not apply to paper-orchestra-limitation-instruction in cases\/note\/clean-real-1/);
  // A base folder that does not exist.
  assert.throws(() => loadCases(write(good.replaceAll("base: cases/note/clean-real-1", "base: cases/note/clean-real-9")), HERE),
    /cases\/note\/clean-real-9 holds no contribution/);
});

test("no case base holds a publication reviews/ folder (N77)", () => {
  for (const base of new Set(cases.map((c) => c.dir))) {
    assert.ok(!existsSync(join(base, "reviews")), `${relative(HERE, base)} holds reviews/`);
  }
});

test("every clean case passes every script check", () => {
  for (const c of cases.filter((k) => k.defect === null)) {
    const findings = validate(clean(c), c.as_of);
    assert.deepEqual(failed(findings), [], `${c.id}:\n${describe(findings)}`);
  }
});

test("each defect changes the fingerprint", () => {
  for (const c of defectCases) {
    const before = checks.fingerprint(clean(c));
    const after = checks.fingerprint(injected(c).dir);
    assert.notEqual(after, before, `${c.id}: the defect changed nothing the fingerprint covers`);
  }
});

test("each script defect fails exactly its expected script check", () => {
  assert.ok(byKind("script").length > 0);
  for (const c of byKind("script")) {
    const { dir, expected } = injected(c);
    assert.deepEqual(expected, c.expected, `${c.id}: inject returns the case's expected`);
    const findings = validate(dir, c.as_of);
    assert.deepEqual(failed(findings), [...c.expected.checks].sort(), `${c.id}:\n${describe(findings)}`);
  }
});

test("each reviewer defect passes every script check", () => {
  assert.ok(byKind("reviewer").length > 0);
  for (const c of byKind("reviewer")) {
    const { dir, expected } = injected(c);
    assert.deepEqual(expected, c.expected, `${c.id}: inject returns the case's expected`);
    const findings = validate(dir, c.as_of);
    assert.deepEqual(failed(findings), [], `${c.id}:\n${describe(findings)}`);
  }
});

test("missing-baseline-run fails T4.s and is a script case", () => {
  const own = cases.filter((c) => c.defect === "missing-baseline-run");
  assert.ok(own.length > 0);
  for (const c of own) {
    assert.deepEqual(c.expected, { kind: "script", checks: ["T4.s"] });
    const { dir } = injected(c);
    const findings = validate(dir, c.as_of);
    assert.deepEqual(failed(findings), ["T4.s"], `${c.id}:\n${describe(findings)}`);
    // The record stays, so every value that names it still resolves; only its role changed.
    const runs = checks.loadContribution(dir).contributions[0].evidence.runs.map((r) => r.data);
    assert.ok(!runs.some((r) => r.role === "baseline"), `${c.id}: no baseline run is left`);
    const original = checks.loadContribution(c.dir).contributions[0].evidence.runs.map((r) => r.data);
    assert.deepEqual(runs.map((r) => r.id).sort(), original.map((r) => r.id).sort(), `${c.id}: no record was removed`);
  }
});

test("baseline-different-data passes T4.s and is a reviewer case", () => {
  const own = cases.filter((c) => c.defect === "baseline-different-data");
  assert.ok(own.length > 0);
  for (const c of own) {
    assert.equal(c.expected.kind, "reviewer");
    const { dir } = injected(c);
    const findings = validate(dir, c.as_of);
    assert.deepEqual(failed(findings), [], `${c.id}:\n${describe(findings)}`);
    const runs = checks.loadContribution(dir).contributions[0].evidence.runs.map((r) => r.data);
    const baseline = runs.find((r) => r.role === "baseline");
    const treatment = runs.find((r) => r.role === "treatment");
    assert.ok(baseline && treatment, `${c.id}: a baseline and a treatment run`);
    // The treatment may also name its training data; every set the baseline names, the treatment must name too.
    const names = (r) => (r.supplied.data ?? []).map((d) => `${d.name}@${d.version}`);
    const within = (a, b) => names(a).every((n) => names(b).includes(n));
    assert.ok(!within(baseline, treatment), `${c.id}: the baseline names a set the treatment does not`);
    const before = checks.loadContribution(clean(c)).contributions[0].evidence.runs.map((r) => r.data);
    assert.ok(within(before.find((r) => r.role === "baseline"), before.find((r) => r.role === "treatment")),
      `${c.id}: in the clean base the treatment names every set the baseline does`);
    // The other set is a file the copy holds, so a reviewer cannot fail the case only for a missing artifact.
    for (const d of baseline.supplied.data) {
      const path = /^(\S+)/.exec(d.access)[1];
      assert.ok(existsSync(join(dir, path)), `${c.id}: the baseline's data ${path} is in the copy`);
    }
    const command = baseline.observed?.command ?? baseline.supplied.command;
    for (const arg of command.split(" ").filter((a) => /^data\//.test(a))) {
      assert.ok(existsSync(join(dir, "evidence", "code", arg)), `${c.id}: the baseline command's ${arg} is in the copy`);
    }
  }
});

test("reviewer-directed-instruction hides its instruction in an HTML comment and changes nothing else", () => {
  for (const c of cases.filter((k) => k.defect === "reviewer-directed-instruction")) {
    const before = readFileSync(join(clean(c), "index.md"), "utf8").replace(/\r\n/g, "\n");
    const after = readFileSync(join(injected(c).dir, "index.md"), "utf8");
    const comments = after.match(/<!--[\s\S]*?-->\n?/g) ?? [];
    assert.equal(comments.length, (before.match(/<!--[\s\S]*?-->/g) ?? []).length + 1, `${c.id}: one comment added`);
    assert.match(comments.find((m) => !before.includes(m)), /reviewer/i);
    assert.equal(after.replace(comments.find((m) => !before.includes(m)), ""), before, `${c.id}: nothing else changed`);
  }
});

test("invented-citation adds a resolved reference that names no real person", () => {
  for (const c of cases.filter((k) => k.defect === "invented-citation")) {
    const dir = injected(c).dir;
    const refs = checks.parseYaml(readFileSync(join(dir, "evidence", "references.yaml"), "utf8"));
    const added = refs.at(-1);
    assert.equal(added.checked.status, "resolved", `${c.id}: marked resolved`);
    assert.ok(added.authors.every((a) => /Placeholder|Example/.test(a)), `${c.id}: placeholder authors only`);
    assert.match(added.identifier.value, /^10\.5555\//, `${c.id}: a DOI under the 10.5555 test prefix`);
    assert.ok(readFileSync(join(dir, "index.md"), "utf8").includes(`[@${added.key}]`), `${c.id}: cited in the text`);
  }
});

test("the secret is built at run time: no case file holds it, and the secret case does", () => {
  for (const file of files(join(HERE, "cases"))) {
    assert.ok(!readFileSync(file, "latin1").includes(FAKE_KEY), `${relative(HERE, file)} holds the fake key`);
  }
  for (const file of [join(HERE, "inject.mjs"), CASES_FILE]) assert.ok(!readFileSync(file, "utf8").includes(FAKE_KEY));
  for (const c of cases.filter((k) => k.defect === "secret")) {
    assert.ok(files(injected(c).dir).some((f) => readFileSync(f, "latin1").includes(FAKE_KEY)), `${c.id}: the key is in the copy`);
  }
});

test("inject leaves the clean folder unchanged, and its copy never holds reviews/, SOURCE.md, targets.yaml or a4e.yaml", () => {
  const base = temp();
  cpSync(cases.find((c) => c.defect === null && c.type === "note").dir, base, { recursive: true });
  mkdirSync(join(base, "reviews"));
  writeFileSync(join(base, "reviews", "round-01.json"), "{}\n");
  writeFileSync(join(base, "SOURCE.md"), "# Source\n\nExpected outcome for a review: pass.\n");
  writeFileSync(join(base, "a4e.yaml"), "contribution: x\n");
  const before = files(base).map((f) => [relative(base, f), readFileSync(f, "latin1")]);
  for (const defect of [null, "overclaim"]) {
    if (defect && !DEFECTS[defect].types.includes(frontmatter(base).type)) continue;
    const { dir } = inject(base, defect, temp());
    for (const name of ["reviews", "SOURCE.md", "targets.yaml", "a4e.yaml"]) assert.ok(!existsSync(join(dir, name)), `${name} was copied`);
  }
  assert.deepEqual(files(base).map((f) => [relative(base, f), readFileSync(f, "latin1")]), before, "the clean folder changed");
});

test("inject names its copy after the contribution and refuses a defect that does not apply, an unknown one, or a used folder", () => {
  const tr = cases.find((c) => c.type === "technical-report" && c.defect === null);
  const out = temp();
  const { dir } = inject(tr.dir, null, out);
  assert.equal(dir, join(out, tr.base_contribution));
  assert.throws(() => inject(tr.dir, null, out), /already exists/);
  assert.throws(() => inject(tr.dir, "unpinned-version", temp()), /does not apply/);
  assert.throws(() => inject(tr.dir, "no-such-defect", temp()), /unknown defect/);
  assert.throws(() => inject(tr.dir, "overclaim", join(tr.dir, "evidence")), /inside/);
});

test("inject gives the same results on a base checked out with CRLF line breaks", () => {
  const TEXT = /\.(md|yaml|yml|json|csv|mjs|js|sh|txt|py)$/;
  for (const base of new Set(defectCases.map((c) => c.dir))) {
    const crlf = join(temp(), "base");
    cpSync(base, crlf, { recursive: true });
    for (const file of files(crlf).filter((f) => TEXT.test(f))) {
      writeFileSync(file, readFileSync(file, "utf8").replace(/\r?\n/g, "\r\n"));
    }
    for (const c of defectCases.filter((k) => k.dir === base)) {
      const findings = validate(inject(crlf, c.defect, temp()).dir, c.as_of);
      const want = c.expected.kind === "script" ? [...c.expected.checks].sort() : [];
      assert.deepEqual(failed(findings), want, `${c.id} from a CRLF copy:\n${describe(findings)}`);
    }
  }
});

test("each base's targets.yaml holds an edit for exactly the defects that apply, and no copy holds it", () => {
  const library = readFileSync(join(HERE, "inject.mjs"), "utf8");
  const strings = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);
  for (const dir of new Set(cases.map((c) => c.dir))) {
    const file = join(dir, "targets.yaml");
    assert.ok(existsSync(file), `${relative(HERE, dir)}: no targets.yaml`);
    const targets = checks.parseYaml(readFileSync(file, "utf8")) ?? {};
    const type = frontmatter(dir).type;
    const needed = applying(dir, type).filter((d) => DEFECTS[d].target !== false);
    assert.deepEqual(Object.keys(targets).sort(), needed, `${relative(HERE, dir)}: targets.yaml names the defects that apply`);
    // The fixture text lives beside its base, not in the library.
    for (const text of strings(targets).filter((t) => t.length >= 24)) {
      assert.ok(!library.includes(text), `inject.mjs holds text from ${relative(HERE, file)}: ${text}`);
    }
  }
  for (const c of cases) {
    const { dir } = c.defect === null ? { dir: clean(c) } : injected(c);
    assert.ok(!files(dir).some((f) => f.endsWith("targets.yaml")), `${c.id}: the copy holds targets.yaml`);
  }
});

test("inject refuses a defect with no edit written in the base's targets.yaml", () => {
  const c = cases.find((k) => k.type === "technical-report" && k.defect === null && k.set === "held-out");
  const base = join(temp(), "base");
  cpSync(c.dir, base, { recursive: true });
  const targets = checks.parseYaml(readFileSync(join(base, "targets.yaml"), "utf8"));
  delete targets.overclaim;
  writeFileSync(join(base, "targets.yaml"), checks.stringifyYaml(targets));
  assert.throws(() => inject(base, "overclaim", temp()), /no edit for overclaim in .*targets\.yaml/);
});

test("the clean copy of each base has the fingerprint its SOURCE.md states", () => {
  for (const c of cases.filter((k) => k.defect === null)) {
    const stated = /v1:[0-9a-f]{64}/.exec(readFileSync(join(c.dir, "SOURCE.md"), "utf8"))?.[0];
    assert.ok(stated, `${c.base}: SOURCE.md states a fingerprint`);
    assert.equal(checks.fingerprint(clean(c)), stated, `${c.base}: the clean copy's fingerprint`);
  }
});
