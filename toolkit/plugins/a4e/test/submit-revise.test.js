// A contribution already on main (Task 62, N19): `a4e work import` copies the published folder, every scorecard
// included, into a new work folder, and submit revises it on a new branch revise/<id>-<n> from fresh main, with a new
// pull request. A revision keeps every earlier round byte for byte and adds at least one. Every test publishes the
// Note on a disposable platform's main first (submit-helpers.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fingerprint, runValidation } from "../checks/a4e-checks.mjs";
import { SubmitRefusal, planSubmit, revise, submit } from "../lib/submit.mjs";
import { WorkExistsError, importPublished, readWork } from "../lib/work.mjs";
import { FIXTURE, ID, LOCAL, PLUGIN, cli, platform, skip, stubExec } from "./submit-helpers.mjs";
import { FAKE_KEY } from "./fake-secrets.mjs";

const DEST = `content/contributions/${ID}`;
const ROUND_1 = readFileSync(join(FIXTURE, "reviews", "round-01.json"));
// A second round's bytes: the fixture's round, renumbered. The script checks on the copy do not verify scorecards
// (only CI does, with a scope), so what matters here is the bytes.
const roundBytes = (n) => Buffer.from(ROUND_1.toString("utf8").replace("\"round\": 1,", `"round": ${n},`));
const INDEPENDENT = Buffer.from("{\"an\": \"independent scorecard\"}\n");

// Publishes the fixture Note on main as someone else would (a merged pull request), with rounds 1 and 2 and an
// independent round. Returns the main commit.
function publish(p) {
  const dir = join(p.root, "publisher");
  p.git(["clone", "-q", p.origin, dir], p.root);
  const folder = join(dir, ...DEST.split("/"));
  for (const file of ["index.md", "evidence/claims.yaml", "evidence/observations/reruns-2026-11-20.txt"]) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), readFileSync(join(FIXTURE, file)));
  }
  mkdirSync(join(folder, "reviews", "independent"), { recursive: true });
  writeFileSync(join(folder, "reviews", "round-01.json"), ROUND_1);
  writeFileSync(join(folder, "reviews", "round-02.json"), roundBytes(2));
  writeFileSync(join(folder, "reviews", "independent", "round-01.json"), INDEPENDENT);
  p.git(["add", "-A"], dir);
  p.git(["-c", "user.name=x", "-c", "user.email=x@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "publish"], dir);
  p.git(["push", "-q", "origin", "main"], dir);
  return p.git(["rev-parse", "HEAD"], dir).trim();
}

// A commit to main made after the clone last fetched: the revision must branch from it.
function laterMain(p) {
  const dir = join(p.root, "later");
  p.git(["clone", "-q", p.origin, dir], p.root);
  writeFileSync(join(dir, "NEWS.md"), "later\n");
  p.git(["add", "-A"], dir);
  p.git(["-c", "user.name=x", "-c", "user.email=x@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "later"], dir);
  p.git(["push", "-q", "origin", "main"], dir);
  return p.git(["rev-parse", "HEAD"], dir).trim();
}

// Imports the published Note into a fresh project and returns its work folder.
async function imported(p, s = stubExec(p)) {
  const projectDir = join(p.root, "project2");
  mkdirSync(projectDir);
  return importPublished({ projectDir, platformDir: p.clone, id: ID, exec: s.exec, deployment: LOCAL });
}

const files = (dir, base = dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory()
  ? files(join(dir, e.name), base) : [join(dir, e.name).slice(base.length + 1).split("\\").join("/")])).sort();

const reviseWork = (workDir) => {
  const file = join(workDir, "index.md");
  writeFileSync(file, readFileSync(file, "utf8").replace("We did not try any other value of `temperature`.", "We did not try any other value of `temperature`, nor another model."));
  writeFileSync(join(workDir, "reviews", "round-03.json"), roundBytes(3));
};

test("importPublished copies every scorecard", { skip }, async () => {
  const p = platform();
  try {
    publish(p);
    const s = stubExec(p);
    const workDir = await imported(p, s);
    assert.equal(workDir, join(p.root, "project2", ".a4e", "work", ID));
    assert.deepEqual(files(workDir), ["a4e.yaml", "evidence/claims.yaml", "evidence/observations/reruns-2026-11-20.txt", "index.md",
      "reviews/independent/round-01.json", "reviews/round-01.json", "reviews/round-02.json"]);
    assert.deepEqual(readFileSync(join(workDir, "reviews", "round-01.json")), ROUND_1);
    assert.deepEqual(readFileSync(join(workDir, "reviews", "round-02.json")), roundBytes(2));
    assert.deepEqual(readFileSync(join(workDir, "reviews", "independent", "round-01.json")), INDEPENDENT);
    // A new work manifest: the id and type from the published index.md, no pull request.
    assert.deepEqual(readWork(workDir), { contribution: ID, type: "note", briefs: [], runs: [] });
    // The published version, byte for byte: the same fingerprint, and the checks pass.
    assert.equal(fingerprint(workDir), fingerprint(FIXTURE));
    assert.deepEqual(runValidation(null, { contributionDir: workDir, standardDir: join(PLUGIN, "standard") }), []);
    // It read main after a fetch, from git's objects; it changed nothing in the clone.
    assert.ok(s.gitCalls().some((c) => c === "fetch --no-recurse-submodules origin main"), s.gitCalls().join(" | "));
    assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "");
    assert.ok(!existsSync(join(p.clone, "content")), "the clone's working tree was not used");
    // A second import of the same id is refused; nothing is overwritten.
    await assert.rejects(importPublished({ projectDir: join(p.root, "project2"), platformDir: p.clone, id: ID, exec: s.exec, deployment: LOCAL }), WorkExistsError);
  } finally {
    p.cleanup();
  }
});

test("importPublished refuses an id that is not on main and leaves nothing behind", { skip }, async () => {
  const p = platform();
  try {
    await assert.rejects(imported(p), (err) => err.refusal === true && /is not published on main/.test(err.message));
    const work = join(p.root, "project2", ".a4e", "work");
    assert.ok(!existsSync(work) || readdirSync(work).length === 0, "no folder is left behind");
  } finally {
    p.cleanup();
  }
});

test("importPublished scans every published file first: a key on main is refused with its path, kind and line, the key is never printed, and nothing is left behind (fix round 1)", { skip }, async () => {
  const p = platform();
  try {
    publish(p);
    // Someone else puts a key into the published evidence on main (CI would have caught it; the import must too).
    const dir = join(p.root, "publisher");
    writeFileSync(join(dir, ...DEST.split("/"), "evidence", "observations", "leak.txt"), `first line\nkey: ${FAKE_KEY}\n`);
    p.git(["add", "-A"], dir);
    p.git(["-c", "user.name=x", "-c", "user.email=x@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "leak"], dir);
    p.git(["push", "-q", "origin", "main"], dir);
    const projectDir = join(p.root, "project2");
    mkdirSync(projectDir);
    await assert.rejects(importPublished({ projectDir, platformDir: p.clone, id: ID, exec: stubExec(p).exec, deployment: LOCAL }), (err) => {
      assert.ok(err.refusal === true, String(err));
      assert.match(err.message, /^not imported, the safety scan found:\n {2}evidence\/observations\/leak\.txt: secret on line 2\n/);
      assert.match(err.message, /nothing was imported$/);
      assert.ok(!err.message.includes(FAKE_KEY), "the key is not in the message");
      return true;
    });
    assert.deepEqual(readdirSync(projectDir), [], "no .a4e folder is made");
    // Through the command, the same refusal exits 1, and neither stream holds the key.
    const r = await cli(p, ["work", "import", projectDir, "--id", ID], stubExec(p));
    assert.equal(r.code, 1, r.err);
    assert.ok(!`${r.out}${r.err}`.includes(FAKE_KEY));
    assert.match(r.err, /evidence\/observations\/leak\.txt: secret on line 2/);
    assert.deepEqual(readdirSync(projectDir), []);
  } finally {
    p.cleanup();
  }
});

test("importPublished writes nothing through a link: a junction at .a4e/work is refused", { skip }, async (t) => {
  const p = platform();
  try {
    publish(p);
    const projectDir = join(p.root, "project2");
    const outside = join(p.root, "outside");
    mkdirSync(join(projectDir, ".a4e"), { recursive: true });
    mkdirSync(outside);
    try {
      (await import("node:fs")).symlinkSync(outside, join(projectDir, ".a4e", "work"), "junction");
    } catch (err) {
      t.skip(`cannot make a junction here: ${err.code}`);
      return;
    }
    await assert.rejects(importPublished({ projectDir, platformDir: p.clone, id: ID, exec: stubExec(p).exec, deployment: LOCAL }), (err) => {
      assert.ok(err.refusal, String(err));
      assert.match(err.message, /\.a4e\/work is a link/);
      return true;
    });
    assert.deepEqual(readdirSync(outside), []);
  } finally {
    p.cleanup();
  }
});

test("a revision branches from fresh main, keeps rounds 1 and 2 byte for byte, adds round 3 and opens a new pull request", { skip }, async () => {
  const p = platform();
  try {
    publish(p);
    const workDir = await imported(p);
    reviseWork(workDir);
    const main = laterMain(p);
    const s = stubExec(p);
    const result = await submit({ workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL });
    assert.equal(result.operation, "revise");
    const branch = `revise/${ID}-1`;
    assert.equal(result.branch, branch);
    // From fresh main: the commit made after the clone's last fetch is the branch's parent.
    assert.equal(p.git(["rev-parse", `${branch}^`], p.origin).trim(), main);
    assert.equal(p.git(["log", "--format=%s", "-1", branch], p.origin), `revise: ${ID}\n`);
    const blob = (path) => Buffer.from(p.git(["show", `${branch}:${DEST}/${path}`], p.origin), "utf8");
    assert.deepEqual(blob("reviews/round-01.json"), ROUND_1);
    assert.deepEqual(blob("reviews/round-02.json"), roundBytes(2));
    assert.deepEqual(blob("reviews/round-03.json"), roundBytes(3));
    assert.deepEqual(blob("reviews/independent/round-01.json"), INDEPENDENT);
    assert.match(blob("index.md").toString("utf8"), /nor another model\./);
    // Only the contribution's folder changed against main.
    assert.deepEqual(p.git(["diff", "--name-only", main, branch], p.origin).split("\n").filter(Boolean).sort(), [`${DEST}/index.md`, `${DEST}/reviews/round-03.json`]);
    // A new pull request for the new branch, recorded in a4e.yaml.
    const prs = s.ghCalls().filter((c) => c.args[0] === "pr" && c.args[1] === "create");
    assert.equal(prs.length, 1);
    assert.deepEqual(prs[0].args.slice(0, 6), ["pr", "create", "--base", "main", "--head", branch]);
    assert.deepEqual(readWork(workDir).pull_request, { number: 7, url: result.prUrl, branch, head_commit: result.commit });
    assert.equal(p.git(["symbolic-ref", "--short", "HEAD"]).trim(), "main");
    assert.equal(p.git(["status", "--porcelain", "--untracked-files=all"]), "");
    // The next revision takes the next free number.
    p.git(["branch", "-q", "-D", branch]);
    const again = await revise({ workDir: await (async () => {
      rmSync(join(p.root, "project2"), { recursive: true, force: true });
      const w = await imported(p);
      reviseWork(w);
      return w;
    })(), platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
    assert.equal(again.branch, `revise/${ID}-2`, "revise/<id>-1 is on the origin");
  } finally {
    p.cleanup();
  }
});

test("a revision that drops an earlier round is refused", { skip }, async () => {
  const p = platform();
  try {
    publish(p);
    const workDir = await imported(p);
    reviseWork(workDir);
    const refused = async (pattern) => {
      const s = stubExec(p);
      await assert.rejects(revise({ workDir, platformDir: p.clone, handle: "eval-author", exec: s.exec, deployment: LOCAL }), (err) => {
        assert.ok(err instanceof SubmitRefusal, String(err));
        assert.match(err.message, pattern);
        return true;
      });
      assert.ok(!s.gitCalls().some((c) => /^(switch|commit|push)/.test(c)), s.gitCalls().join(" | "));
      assert.equal(s.ghCalls().length, 0);
    };
    const round1 = join(workDir, "reviews", "round-01.json");
    rmSync(round1);
    await refused(/reviews\/round-01\.json is on main but not in the work folder/);
    writeFileSync(round1, roundBytes(1).toString("utf8").replace("\"pass\"", "\"fail\""));
    await refused(/reviews\/round-01\.json differs from main's/);
    writeFileSync(round1, ROUND_1);
    rmSync(join(workDir, "reviews", "independent", "round-01.json"));
    await refused(/reviews\/independent\/round-01\.json is on main but not in the work folder/);
    writeFileSync(join(workDir, "reviews", "independent", "round-01.json"), INDEPENDENT);
    rmSync(join(workDir, "reviews", "round-03.json"));
    await refused(/no new round/);
    assert.equal(p.git(["branch", "--list", `revise/${ID}-*`], p.origin), "", "nothing was pushed");
  } finally {
    p.cleanup();
  }
});

test("a revision that changes the type or the authors says an editor's update ruling is needed (ruling 4)", { skip }, async () => {
  const p = platform();
  try {
    publish(p);
    const workDir = await imported(p);
    reviseWork(workDir);
    const file = join(workDir, "index.md");
    writeFileSync(file, readFileSync(file, "utf8").replace("  - name: Eval Author\n    handle: eval-author\n    team: Support Tools\n",
      "  - name: Eval Author\n    handle: eval-author\n    team: Support Tools\n  - name: A Colleague\n    handle: a-colleague\n"));
    const plan = await planSubmit({ workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
    assert.equal(plan.operation, "revise");
    assert.deepEqual(plan.update_ruling_needed, ["authors"]);
    const r = await cli(p, ["submit", workDir, "--handle", "eval-author"], stubExec(p));
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /^pull request opened: /);
    assert.match(r.out, /\nan editor's update ruling is needed: the author list changed from main \(it adds a-colleague\); ask for one on the pull request\n/);
  } finally {
    p.cleanup();
  }
});

test("an update of an open revision whose authors now differ from main says an editor's update ruling is needed (ruling 4)", { skip }, async () => {
  const p = platform();
  try {
    publish(p);
    const workDir = await imported(p);
    reviseWork(workDir);
    const opened = await submit({ workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
    assert.equal(opened.operation, "revise");
    assert.deepEqual(opened.update_ruling_needed, []);
    const file = join(workDir, "index.md");
    writeFileSync(file, readFileSync(file, "utf8").replace("  - name: Eval Author\n    handle: eval-author\n    team: Support Tools\n",
      "  - name: Eval Author\n    handle: eval-author\n    team: Support Tools\n  - name: A Colleague\n    handle: a-colleague\n"));
    const plan = await planSubmit({ workDir, platformDir: p.clone, handle: "eval-author", exec: stubExec(p).exec, deployment: LOCAL });
    assert.equal(plan.operation, "update");
    assert.deepEqual(plan.update_ruling_needed, ["authors"]);
    const r = await cli(p, ["submit", workDir, "--handle", "eval-author"], stubExec(p));
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /^pull request updated: /);
    assert.match(r.out, new RegExp(`\\nbranch revise/${ID}-1, commit `));
    assert.match(r.out, /\nan editor's update ruling is needed: the author list changed from main \(it adds a-colleague\); ask for one on the pull request\n$/);
  } finally {
    p.cleanup();
  }
});

test("a4e work import prints the new work folder, and refuses an id it already holds", { skip }, async () => {
  const p = platform();
  try {
    publish(p);
    const projectDir = join(p.root, "project2");
    mkdirSync(projectDir);
    const r = await cli(p, ["work", "import", projectDir, "--id", ID], stubExec(p));
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out, `${join(projectDir, ".a4e", "work", ID)}\n`);
    assert.match(r.err, /imported 6 files from main \(commit [0-9a-f]{7}\), every scorecard included/);
    const again = await cli(p, ["work", "import", projectDir, "--id", ID], stubExec(p));
    assert.equal(again.code, 1);
    assert.match(again.err, /already exists/);
  } finally {
    p.cleanup();
  }
});
