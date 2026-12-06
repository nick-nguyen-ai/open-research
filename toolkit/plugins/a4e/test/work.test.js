// The work folder (.a4e/work/<id>/) and its manifest a4e.yaml (spec M39). Everything is built in temp folders.
import { FAKE_KEY_ID } from "./fake-secrets.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadPluginStandard } from "../lib/config.mjs";
import { UnavailableTypeError, WorkError, initWork, readWork, updateWork } from "../lib/work.mjs";
import { getValidator, parseYaml, unavailableTypeMessage } from "../checks/a4e-checks.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const standard = await loadPluginStandard(PLUGIN);
const temp = () => realpathSync(mkdtempSync(join(tmpdir(), "a4e-work-")));
const hasGit = spawnSync("git", ["--version"]).status === 0;

function gitInit(dir) {
  const r = spawnSync("git", ["init", "-q", dir], { encoding: "utf8", env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(dir, "..", "no-global") } });
  assert.equal(r.status, 0, r.stderr);
}

test("initWork writes a valid manifest, evidence/ and figures/, and adds .a4e/ to a repository's .gitignore once", { skip: !hasGit && "git is not installed" }, () => {
  const root = temp();
  const project = join(root, "proj");
  try {
    mkdirSync(project);
    gitInit(project);
    writeFileSync(join(project, ".gitignore"), "node_modules/");
    const dir = initWork({ projectDir: project, id: "cache-notes", type: "note", standard });
    assert.equal(dir, join(project, ".a4e", "work", "cache-notes"));
    assert.ok(statSync(join(dir, "evidence")).isDirectory());
    assert.ok(statSync(join(dir, "figures")).isDirectory());
    const manifest = parseYaml(readFileSync(join(dir, "a4e.yaml"), "utf8"));
    assert.deepEqual(manifest, { contribution: "cache-notes", type: "note", briefs: [], runs: [] });
    assert.ok(getValidator("work-manifest")(manifest));
    assert.deepEqual(readWork(dir), manifest);
    assert.equal(readFileSync(join(project, ".gitignore"), "utf8"), "node_modules/\n.a4e/\n");

    initWork({ projectDir: project, id: "second-note", type: "note", standard });
    assert.equal(readFileSync(join(project, ".gitignore"), "utf8"), "node_modules/\n.a4e/\n", "added once");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("initWork keeps a .gitignore's CRLF line endings, accepts an existing /.a4e entry, and leaves a folder outside git alone", () => {
  const root = temp();
  try {
    const crlf = join(root, "crlf");
    mkdirSync(join(crlf, ".git"), { recursive: true });
    writeFileSync(join(crlf, ".gitignore"), "dist\r\n");
    initWork({ projectDir: crlf, id: "a", type: "note", standard });
    assert.equal(readFileSync(join(crlf, ".gitignore"), "utf8"), "dist\r\n.a4e/\r\n");

    const listed = join(root, "listed");
    mkdirSync(join(listed, ".git"), { recursive: true });
    writeFileSync(join(listed, ".gitignore"), "/.a4e\n");
    initWork({ projectDir: listed, id: "a", type: "note", standard });
    assert.equal(readFileSync(join(listed, ".gitignore"), "utf8"), "/.a4e\n");

    // A subfolder of a repository is in the repository too; its own .gitignore gets the entry.
    const sub = join(listed, "sub");
    mkdirSync(sub);
    initWork({ projectDir: sub, id: "a", type: "note", standard });
    assert.equal(readFileSync(join(sub, ".gitignore"), "utf8"), ".a4e/\n");

    const plain = join(root, "plain");
    mkdirSync(plain);
    initWork({ projectDir: plain, id: "a", type: "note", standard, gitCeiling: root });
    assert.ok(!existsSync(join(plain, ".gitignore")), "no .gitignore outside a repository");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("initWork tells onGitignore whether it added the entry, found it or found no repository, and a4e work init prints it on stderr", () => {
  const root = temp();
  try {
    const repo = join(root, "repo");
    mkdirSync(join(repo, ".git"), { recursive: true });
    const plain = join(root, "plain");
    mkdirSync(plain);
    const seen = [];
    const onGitignore = (state) => seen.push(state);
    initWork({ projectDir: repo, id: "a", type: "note", standard, onGitignore });
    initWork({ projectDir: repo, id: "b", type: "note", standard, onGitignore });
    initWork({ projectDir: plain, id: "a", type: "note", standard, gitCeiling: root, onGitignore });
    assert.deepEqual(seen, ["added", "listed", "no-repository"]);
    assert.throws(() => initWork({ projectDir: repo, id: "a", type: "note", standard, onGitignore }), WorkError);
    assert.equal(seen.length, 3, "a refusal reports nothing");

    // The command: stdout stays the folder's path alone, the note goes to stderr.
    const cli = join(root, "cli");
    mkdirSync(join(cli, ".git"), { recursive: true });
    const run = (id) => spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), "work", "init", ".", "--id", id, "--type", "note"], { cwd: cli, encoding: "utf8", env: { ...process.env, A4E_HOME: join(root, "home") } });
    const first = run("one");
    assert.equal(first.status, 0, first.stderr);
    assert.equal(first.stdout, `${join(cli, ".a4e", "work", "one")}\n`);
    assert.equal(first.stderr, "a4e: note: added .a4e/ to the project's .gitignore, so commits leave the work folders out\n");
    const second = run("two");
    assert.equal(second.status, 0, second.stderr);
    assert.equal(second.stdout, `${join(cli, ".a4e", "work", "two")}\n`);
    assert.equal(second.stderr, "a4e: note: .a4e/ was already in the project's .gitignore, so it was not changed\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a second initWork with the same id is refused and leaves the first manifest as it was", () => {
  const root = temp();
  try {
    const dir = initWork({ projectDir: root, id: "cache-notes", type: "note", standard });
    updateWork(dir, { briefs: [".a4e/briefs/cache.md"] });
    const before = readFileSync(join(dir, "a4e.yaml"), "utf8");
    assert.throws(() => initWork({ projectDir: root, id: "cache-notes", type: "note", standard }),
      (err) => err instanceof WorkError && /cache-notes already exists/.test(err.message));
    assert.equal(readFileSync(join(dir, "a4e.yaml"), "utf8"), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("initWork with a type the standard does not have is refused with the unavailable-type message and creates nothing", () => {
  const root = temp();
  try {
    assert.throws(() => initWork({ projectDir: root, id: "guide", type: "technical-report", standard }), (err) => {
      assert.ok(err instanceof UnavailableTypeError);
      assert.equal(err.message, unavailableTypeMessage(standard, "technical-report"));
      assert.match(err.message, /Available types: Note, Tutorial\.$/);
      return true;
    });
    assert.ok(!existsSync(join(root, ".a4e")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the available types come from the standard passed in, not from a fixed list", () => {
  const root = temp();
  try {
    const withReports = { ...standard, types: { ...standard.types, "technical-report": standard.types.note } };
    const dir = initWork({ projectDir: root, id: "guide", type: "technical-report", standard: withReports });
    assert.equal(readWork(dir).type, "technical-report");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("initWork refuses an id that is not a contribution id, a missing project folder, and paper_kind on a type other than paper", () => {
  const root = temp();
  try {
    for (const id of ["../escape", "Upper", "a/b", "", "-lead"]) {
      assert.throws(() => initWork({ projectDir: root, id, type: "note", standard }), WorkError, id);
    }
    assert.ok(!existsSync(join(root, ".a4e")), "nothing created for a bad id");
    assert.throws(() => initWork({ projectDir: join(root, "missing"), id: "a", type: "note", standard }), /is not a folder/);
    assert.throws(() => initWork({ projectDir: root, id: "a", type: "note", paperKind: "survey", standard }), /paper_kind/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("updateWork validates against the schema on every write and keeps the file unchanged when it fails", () => {
  const root = temp();
  try {
    const dir = initWork({ projectDir: root, id: "cache-notes", type: "note", standard });
    const next = updateWork(dir, { runs: ["base-01"] });
    assert.deepEqual(next.runs, ["base-01"]);
    assert.deepEqual(readWork(dir).runs, ["base-01"]);
    const before = readFileSync(join(dir, "a4e.yaml"), "utf8");
    assert.throws(() => updateWork(dir, { runs: "base-01" }), (err) => err instanceof WorkError && /runs/.test(err.message));
    assert.throws(() => updateWork(dir, { colour: "blue" }), WorkError);
    assert.equal(readFileSync(join(dir, "a4e.yaml"), "utf8"), before);

    writeFileSync(join(dir, "a4e.yaml"), "contribution: cache-notes\ntype: note\n");
    assert.throws(() => readWork(dir), (err) => err instanceof WorkError && /briefs/.test(err.message));
    assert.throws(() => readWork(join(root, "nowhere")), (err) => err instanceof WorkError && /no a4e\.yaml/.test(err.message));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- fix round 1

test("a .gitignore line with leading spaces does not ignore .a4e/ in git, so the entry is still added; trailing spaces do", () => {
  const root = temp();
  try {
    const lead = join(root, "lead");
    mkdirSync(join(lead, ".git"), { recursive: true });
    writeFileSync(join(lead, ".gitignore"), "  .a4e/\n");
    initWork({ projectDir: lead, id: "a", type: "note", standard, gitCeiling: root });
    assert.equal(readFileSync(join(lead, ".gitignore"), "utf8"), "  .a4e/\n.a4e/\n");
    const trail = join(root, "trail");
    mkdirSync(join(trail, ".git"), { recursive: true });
    writeFileSync(join(trail, ".gitignore"), ".a4e/  \n");
    initWork({ projectDir: trail, id: "a", type: "note", standard, gitCeiling: root });
    assert.equal(readFileSync(join(trail, ".gitignore"), "utf8"), ".a4e/  \n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a failure part way through initWork leaves no work folder, so a retry works", () => {
  const root = temp();
  try {
    mkdirSync(join(root, ".git"));
    mkdirSync(join(root, ".gitignore")); // a folder, so writing the entry fails
    assert.throws(() => initWork({ projectDir: root, id: "a", type: "note", standard, gitCeiling: root }));
    assert.ok(!existsSync(join(root, ".a4e", "work", "a")), "no half-made work folder");
    assert.deepEqual(readdirSync(join(root, ".a4e", "work")), [], "no staging folder left");
    rmSync(join(root, ".gitignore"), { recursive: true });
    const dir = initWork({ projectDir: root, id: "a", type: "note", standard, gitCeiling: root });
    assert.equal(readWork(dir).contribution, "a");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a contribution id that is a Windows device name is refused; an existing id is a refusal (exit 1 in the command)", () => {
  const root = temp();
  try {
    for (const id of ["con", "nul", "aux", "prn", "com1", "lpt9"]) {
      assert.throws(() => initWork({ projectDir: root, id, type: "note", standard }), (err) => err instanceof WorkError && /device name/.test(err.message), id);
    }
    initWork({ projectDir: root, id: "a", type: "note", standard });
    assert.throws(() => initWork({ projectDir: root, id: "a", type: "note", standard }), (err) => err instanceof WorkError && err.refusal === true);
    assert.throws(() => initWork({ projectDir: root, id: "b", type: "technical-report", standard }), (err) => err instanceof UnavailableTypeError && err.refusal === true);
    assert.throws(() => initWork({ projectDir: root, id: "Bad", type: "note", standard }), (err) => err instanceof WorkError && !err.refusal);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the walk up for .git stops at the ceiling given, and a .git file (a worktree or submodule) counts as a repository", () => {
  const root = temp();
  try {
    mkdirSync(join(root, ".git"));
    const below = join(root, "below");
    mkdirSync(below);
    initWork({ projectDir: below, id: "a", type: "note", standard, gitCeiling: below });
    assert.ok(!existsSync(join(below, ".gitignore")), "the .git above the ceiling is not seen");
    const worktree = join(root, "worktree");
    mkdirSync(worktree);
    writeFileSync(join(worktree, ".git"), "gitdir: ../elsewhere\n");
    initWork({ projectDir: worktree, id: "a", type: "note", standard, gitCeiling: worktree });
    assert.equal(readFileSync(join(worktree, ".gitignore"), "utf8"), ".a4e/\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- fix round 2

test("a contribution id or paper kind the safety scan flags is refused by kind before anything is created", () => {
  const root = temp();
  const keyId = FAKE_KEY_ID;
  const slack = ["xoxb", "1234567890", "abcdefghijkl"].join("-");
  try {
    for (const id of [keyId, slack]) {
      assert.throws(() => initWork({ projectDir: root, id, type: "note", standard }), (err) => {
        assert.ok(err instanceof WorkError && err.refusal === true);
        assert.match(err.message, /the contribution id: secret/);
        assert.ok(!err.message.includes(id));
        return true;
      });
    }
    const paper = { ...standard, types: { ...standard.types, paper: standard.types.note } };
    assert.throws(() => initWork({ projectDir: root, id: "p", type: "paper", paperKind: slack, standard: paper }),
      (err) => err.refusal === true && /the paper kind: secret/.test(err.message) && !err.message.includes(slack));
    assert.ok(!existsSync(join(root, ".a4e")), "nothing created");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
