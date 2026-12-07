// a4e submit (spec 7.5 step 6, O8, N08): a work folder becomes a pull request on the platform repository, through the
// platform clone the author configured. This version builds the create operation only: a contribution not on main,
// from a work folder with no pull request recorded. Updating a pull request and revising a published contribution
// arrive in a later release and are refused here with a plain message.
//
// Order (N08), each step only after the one before succeeded:
//   no symbolic link in the work folder, then the safety scan of the scan inventory, scorecards included (N43: nothing
//   leaves the machine after a hit); a4e.yaml and index.md name the same id;
//   the clone's origin: with platform_repo set, both the address origin fetches from and the one it pushes to
//   (every line of `git remote get-url --all` with and without --push, so each pushurl and url, insteadOf,
//   pushInsteadOf and included files all count)
//   must name platform_repo on platform_host (deployment.json, default github.com); with platform_repo null, both
//   must be local folders (tests and evaluations). gh is given platform_host on every call (--hostname, and --repo
//   <host>/<repo>), so GH_HOST cannot point it elsewhere;
//   push access (gh api repos/<platform_repo> --hostname <platform_host> --jq .permissions.push), skipped only in that
//   local case; the clone is clean; git fetch --no-recurse-submodules origin main (a fetch.recurseSubmodules or
//   submodule.recurse setting cannot reach a submodule's address); the id is not on origin/main and no branch
//   contribute/<id> exists here or on the origin; git switch -c contribute/<id> origin/main; copy the submission inventory into
//   content/contributions/<id>/; the script checks on the copy and its fingerprint against the work folder's;
//   git add --force (an ignore rule in the clone never leaves a contribution file out), and the staged files compared
//   with the files copied (any difference refuses, nothing committed); git commit -m "contribute: <id>"; origin's addresses read again on the new branch (an includeIf onbranch
//   setting could change them) and still the same; git push --no-follow-tags --no-recurse-submodules origin
//   refs/heads/contribute/<id>:refs/heads/contribute/<id> (one explicit refspec, so a push refmap, push.followTags or
//   a submodule setting in the clone's config cannot move main, push a tag or push anything else); gh pr create
//   --repo <platform_host>/<platform_repo>; pull_request recorded in a4e.yaml; the clone switched back to the branch
//   (or detached commit) it was on.
// A failure before the push unstages and removes the copy (and any parent folder the copy created), switches back
// and deletes the new branch, so the clone is left exactly as it was. A failure after
// the push stops there and reports the steps that succeeded and the one command that finishes the job (no automatic
// recovery, O8).
//
// Every git call goes through guardedGit (lib/git.mjs), which lists what is blocked and what is allowed. In short:
// no hook (commit and push included), no file-system monitor, no filter driver after safeFilters, git's own
// upload-pack and receive-pack whatever the config says, and only fetch, ls-remote and push reach another repository
// (git.transfer: https, ssh and file only). Allowed, from any config level including the clone's own .git/config and
// the files it includes: commit signing (commit.gpgsign, gpg.program) and what a transport needs to sign in
// (credential.helper, core.sshCommand, core.askPass). gh runs through the injected `exec`, inside the clone.
//
// A command printed for the person to run (after a failure past the push) is for a POSIX shell (Git Bash on
// Windows): every value in it is single-quoted, so a title holding `, $( ), ; or | runs nothing when pasted.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultExec, deploymentOrLoaded, ghCommand, isRepoName, loadChecks, loadPluginStandard } from "./config.mjs";
import { guardedGit, isOwnershipRefusal, quoteName } from "./git.mjs";
import { isHostName } from "./refs.mjs";
import { PENDING_DIR } from "./record.mjs";
import { readWork, updateWork } from "./work.mjs";

const PLUGIN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// A problem the person can fix (configuration, a tool missing, a step that failed): the a4e command exits 2.
export class SubmitError extends Error {}
// A refusal of a well-formed request: exit 1.
export class SubmitRefusal extends SubmitError {
  refusal = true;
}
// The branch was pushed, then a step failed: `done` lists the steps that succeeded, `finish` is the one command that
// finishes the job. Exit 2.
export class SubmitIncomplete extends SubmitError {
  constructor(message, { done, finish }) {
    super(message);
    this.done = done;
    this.finish = finish;
  }
}

export const ON_MAIN = "this contribution is already published; revising it arrives in a later release";
export const NO_PLATFORM_REPO = "set platform_repo in deployment.json";
export const noPushAccess = (repo) => `you need write access to ${repo}; forks are not supported in this version`;
export const prRecorded = (url) => `this work folder already has a pull request (${url}); updating it arrives in a later release`;
// No address is printed: a URL may carry a token.
export const originElsewhere = (repo) => `the platform clone's origin does not fetch from and push to ${repo}; point it there in the platform clone (git remote -v shows where it goes now), then submit again`;
// The files git staged differ from the files copied (git left some out, or staged others): nothing is committed.
export const stagedMismatch = (missing, extra) => `not committed: git staged ${[
  ...(missing.length ? [`without ${missing.map(quoteName).join(", ")}`] : []),
  ...(extra.length ? [`${extra.map(quoteName).join(", ")}, which the work folder does not hold`] : [])
].join(" and ")}, so the pull request would not hold the contribution as it was checked; check the platform clone's git configuration (an ignore rule or a sparse checkout can do this), then submit again`;
export const idMismatch = (manifestId, indexId) => `a4e.yaml names the contribution ${manifestId} but index.md has the id ${indexId}; make them the same (the id in index.md is the one published), then submit again`;

// A POSIX shell word for `value`: single-quoted, with each ' written as '\''.
const shellWord = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;

// "<owner>/<repository>" in lower case when `url` is an https, ssh or scp-style address of that repository on `host`
// (GitHub's address forms; ".git" and a trailing slash aside), else null. For github.com, GitHub's SSH over the HTTPS
// port (ssh://git@ssh.github.com:443/<owner>/<repository>.git, for a network that blocks port 22) is github.com too.
const NAME = "[A-Za-z0-9_.-]+";
const ADDRESS_FORMS = [
  new RegExp(`^https://(?:[^@/]+@)?(?<host>[^/:@]+)(?::443)?/(?<owner>${NAME})/(?<repo>${NAME}?)(?:\\.git)?/?$`, "i"),
  new RegExp(`^ssh://(?:[^@/]+@)?(?<host>[^/:@]+)(?::(?<port>\\d+))?/(?<owner>${NAME})/(?<repo>${NAME}?)(?:\\.git)?/?$`, "i"),
  new RegExp(`^(?:[^@/:]+@)?(?<host>[^/:@]+):(?<owner>${NAME})/(?<repo>${NAME}?)(?:\\.git)?/?$`, "i")
];
const onHost = ({ host: found, port }, host) => {
  const [got, want] = [found.toLowerCase(), host.toLowerCase()];
  return got === want || (want === "github.com" && got === "ssh.github.com" && port === "443");
};
export function repositoryOf(url, host = "github.com") {
  for (const form of ADDRESS_FORMS) {
    const found = form.exec(String(url))?.groups;
    if (found && onHost(found, host) && found.repo !== "") return `${found.owner}/${found.repo}`.toLowerCase();
  }
  return null;
}

const TYPE_NAMES = { paper: "Paper", "technical-report": "Technical report", tutorial: "Tutorial", note: "Note" };
const ROUND_FILE = /^round-\d{2}\.json$/;

// The pull request description, from the frontmatter and the author's scorecards (oldest first).
export function prBody(frontmatter, scorecards, { handle } = {}) {
  const authors = (Array.isArray(frontmatter?.authors) ? frontmatter.authors : [])
    .map((a) => `${a?.name ?? "?"} (@${a?.handle ?? "?"}${a?.team ? `, ${a.team}` : ""})`).join(", ");
  const latest = scorecards.at(-1);
  const dimensions = latest?.combined?.dimensions;
  const lines = [
    `## ${frontmatter?.title ?? "(no title)"}`,
    "",
    `- Type: ${TYPE_NAMES[frontmatter?.type] ?? String(frontmatter?.type)}`,
    `- Authors: ${authors || "(none listed)"}`,
    `- Review decision: ${latest ? `${latest.decision} (round ${latest.round})` : "no scorecard"}`,
    `- Rounds taken: ${scorecards.length}`
  ];
  if (dimensions && typeof dimensions === "object") {
    lines.push(`- Dimension scores (round ${latest.round}): ${Object.entries(dimensions).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  }
  if (frontmatter?.type === "paper") {
    lines.push("", "This is a Paper: an editor's independent run is requested before it is merged.");
  }
  lines.push("", `Submitted with the a4e Contribute skill${handle ? ` by @${handle}` : ""}. CI runs every check on this pull request and posts the result as a comment.`);
  return `${lines.join("\n")}\n`;
}

// The first line of what a failed command printed, else its message.
const reason = (err) => String(err?.stderr ?? "").split(/\r?\n/).find((l) => l.trim() !== "")?.trim() || String(err?.message ?? err).split(/\r?\n/)[0];

// Refuses (SubmitRefusal) a symbolic link (or junction) anywhere in the work folder, with C-S8's fix, and then,
// kind and line only, anything the safety scan finds in the scan inventory, scorecards included: the standard's
// safety lists (restricted-data markers) as well as the built-in patterns; images are not scanned. The a4e command
// runs it before anything else, even before it looks up the handle.
export function scanSubmission(workDir, checks, safety) {
  const inventory = checks.inventories(workDir);
  const links = [...new Set([...inventory.scan, ...inventory.submission].filter((f) => f.symlink).map((f) => f.path))].sort();
  if (links.length) {
    throw new SubmitRefusal(`not submitted: ${links.map((p) => `${p} is a symbolic link; replace ${p} with a regular file, or delete it`).join("; ")} (nothing was planned or sent)`);
  }
  const hits = checks.scanFiles(workDir, inventory.scan.map((f) => f.path), safety).filter((h) => h.kind !== "unscanned-binary");
  if (hits.length) {
    throw new SubmitRefusal(`not submitted, the safety scan found:\n${hits.map((h) => `  ${h.path}: ${h.kind} on line ${h.line}`).join("\n")}\n`
      + "remove what it found (a safety scan finding cannot be appealed); nothing was planned or sent");
  }
}

// Refuses (SubmitRefusal) a work folder holding a run a4e run left pending (lib/record.mjs, PENDING_DIR): the pending
// file is part of the folder's inventory, and an unfinished run is not part of the contribution.
function refusePending(inventory) {
  const pending = inventory.submission.map((f) => f.path).filter((p) => p.startsWith(`${PENDING_DIR}/`)).sort();
  if (pending.length === 0) return;
  const runs = pending.map((p) => {
    const id = /^\.pending\/([a-z0-9][a-z0-9-]*)\.json$/.exec(p)?.[1];
    return id === undefined ? `${p} is in the pending runs' folder: delete it`
      : `run ${id} is pending (${p}): an output was too large to copy; record it with a4e run finish, or drop it with a4e run discard`;
  });
  throw new SubmitRefusal(`not submitted: ${runs.join("; ")}, then submit again (nothing was planned or sent)`);
}

// The work folder's facts every operation needs; refuses any safety scan hit, a pending run and a recorded pull request first.
async function readWorkFolder(workDir, checks, safety) {
  const manifest = readWork(workDir);
  const inventory = checks.inventories(workDir);
  scanSubmission(workDir, checks, safety);
  refusePending(inventory);
  if (manifest.pull_request) throw new SubmitRefusal(prRecorded(manifest.pull_request.url));
  const frontmatter = checks.loadContribution(workDir).contributions[0]?.frontmatter;
  if (typeof frontmatter?.title !== "string" || frontmatter.title.trim() === "") {
    throw new SubmitError("index.md has no title in its frontmatter; run check on the work folder, fix what it reports and submit again");
  }
  if (typeof frontmatter.id !== "string" || frontmatter.id === "") {
    throw new SubmitError("index.md has no id in its frontmatter; run check on the work folder, fix what it reports and submit again");
  }
  if (frontmatter.id !== manifest.contribution) throw new SubmitRefusal(idMismatch(manifest.contribution, frontmatter.id));
  const reviews = join(workDir, "reviews");
  const scorecards = (existsSync(reviews) ? readdirSync(reviews).filter((n) => ROUND_FILE.test(n)).sort() : []).map((name) => {
    try {
      return JSON.parse(readFileSync(join(reviews, name), "utf8"));
    } catch {
      throw new SubmitError(`reviews/${name} is not valid JSON; run check on the work folder, fix what it reports and submit again`);
    }
  });
  return { id: manifest.contribution, files: inventory.submission.map((f) => f.path), frontmatter, scorecards };
}

// True when content/contributions/<id> is on the clone's origin/main as it is now; null when origin/main is unknown.
async function onMain(git, id) {
  try {
    return (await git(["ls-tree", "-d", "--name-only", "origin/main", "--", `content/contributions/${id}`])).trim() !== "";
  } catch {
    return null;
  }
}

// planCreate: what submit would do, without doing it. Reads the clone's origin/main as last fetched (git ls-tree in
// the clone; no fetch, nothing over the network). `handle` may be null: submit finds it then. `deployment` defaults to
// deploymentOrLoaded (lib/config.mjs): the plugin's deployment.json, and one passed in is held to the same schema; with platform_repo set, the steps name platform_host as gh is given it.
export async function planCreate({ workDir, platformDir, handle = null, exec = defaultExec, pluginDir = PLUGIN_DIR, deployment }) {
  const checks = await loadChecks(pluginDir);
  const standard = await loadPluginStandard(pluginDir);
  const work = await readWorkFolder(resolve(workDir), checks, standard.safety);
  if (await onMain(guardedGit(exec, platformDir), work.id) === true) throw new SubmitRefusal(ON_MAIN);
  const branch = `contribute/${work.id}`;
  const dest = `content/contributions/${work.id}`;
  const deployed = deploymentOrLoaded(deployment, { pluginDir });
  const repo = deployed?.platform_repo ?? null;
  const host = platformHost(deployed);
  return {
    operation: "create",
    id: work.id,
    branch,
    title: work.frontmatter.title,
    handle,
    files: work.files,
    steps: [
      ...(repo ? [`gh api ${shellWord(`repos/${repo}`)} --hostname ${shellWord(host)} --jq .permissions.push`] : []),
      "check that the platform clone has no uncommitted changes",
      "git fetch --no-recurse-submodules origin main",
      `git switch -c ${branch} origin/main`,
      `copy ${work.files.length} file${work.files.length === 1 ? "" : "s"} into ${dest}/`,
      `run the checks on ${dest} and compare its fingerprint with the work folder's`,
      `git add --force ${dest}`,
      `compare the staged files with the ${work.files.length} copied`,
      `git commit -m "contribute: ${work.id}"`,
      `git push --no-follow-tags --no-recurse-submodules origin refs/heads/${branch}:refs/heads/${branch}`,
      `gh pr create --base main --head ${shellWord(branch)} --title ${shellWord(work.frontmatter.title)} --body-file <tmp>${repo ? ` --repo ${shellWord(`${host}/${repo}`)}` : ""}`
    ],
    body: prBody(work.frontmatter, work.scorecards, { handle })
  };
}

// Every address origin fetches from and pushes to, as git resolves them now (pushurl, insteadOf, pushInsteadOf and
// included files applied), or null when origin has none. --all: a push goes to every pushurl (else every url), not
// only the first that get-url prints.
async function originUrls(git) {
  try {
    const lines = async (args) => (await git(args)).split(/\r?\n/).map((u) => u.trim()).filter((u) => u !== "");
    const fetch = await lines(["remote", "get-url", "--all", "origin"]);
    const push = await lines(["remote", "get-url", "--push", "--all", "origin"]);
    if (fetch.length === 0 || push.length === 0) return null;
    // `key` tells the two lists apart, for the check again before the push.
    return Object.assign([...fetch, ...push], { key: JSON.stringify([fetch, push]) });
  } catch {
    return null;
  }
}

// True when `url` is a local folder (an existing one, or file://).
function isLocalUrl(url, platformDir) {
  if (/^file:\/\//i.test(url)) return true;
  const path = isAbsolute(url) ? url : resolve(platformDir, url);
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}


// The platform repository's host: deployment.json `platform_host` beside `platform_repo`, github.com when absent.
export function platformHost(deployment) {
  const host = deployment?.platform_host ?? "github.com";
  if (!isHostName(host)) throw new SubmitError("platform_host in deployment.json must be a bare lower-case host name, such as github.com");
  return host;
}

// Checks origin's addresses against the deployment: both must name platform_repo on platform_host, or, with
// platform_repo null, both must be local folders. Returns { repo, host, urls } for the check again before the push.
async function checkOrigin({ git, platformDir, deployment }) {
  const repo = deployment?.platform_repo ?? null;
  if (repo !== null && !isRepoName(repo)) throw new SubmitError("platform_repo in deployment.json must be <owner>/<repository>");
  const host = platformHost(deployment);
  const urls = await originUrls(git);
  if (repo === null) {
    if (urls && urls.every((u) => isLocalUrl(u, platformDir))) return { repo, host, urls };
    throw new SubmitError(NO_PLATFORM_REPO);
  }
  if (!urls || urls.some((u) => repositoryOf(u, host) !== repo.toLowerCase())) throw new SubmitRefusal(originElsewhere(repo));
  return { repo, host, urls };
}

async function checkPushAccess({ repo, host, platformDir, exec }) {
  if (repo === null) return;
  let answer;
  try {
    answer = String((await exec(ghCommand(), ["api", `repos/${repo}`, "--hostname", host, "--jq", ".permissions.push"], { cwd: platformDir })).stdout).trim();
  } catch (err) {
    if (err?.code === "ENOENT") throw new SubmitError("gh was not found on this machine; install GitHub CLI, sign in with gh auth login, then submit again");
    throw new SubmitError(`could not ask GitHub whether you can push to ${repo} (${reason(err)}); sign in with gh auth login, then submit again`);
  }
  if (answer !== "true") throw new SubmitRefusal(noPushAccess(repo));
}

// Runs a git call; a failure becomes `label: <first line of git's message>`.
async function step(label, fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof SubmitError) throw err;
    if (err?.code === "ENOENT") throw new SubmitError("git was not found on this machine; install git, then submit again");
    if (isOwnershipRefusal(err?.stderr)) throw new SubmitError("git refuses to use the platform clone because another user account owns it; clone the platform repository as yourself and configure that folder");
    throw new SubmitError(`${label}: ${reason(err)}`);
  }
}

export async function submit({ workDir, platformDir, handle, exec = defaultExec, deployment, pluginDir = PLUGIN_DIR }) {
  const checks = await loadChecks(pluginDir);
  const standard = await loadPluginStandard(pluginDir);
  const work = resolve(workDir);
  // 1. Safety scan, the recorded pull request and the title: nothing runs before these pass.
  const plan = await planCreate({ workDir: work, platformDir, handle, exec: async () => ({ stdout: "" }), pluginDir, deployment });
  const bodyHits = checks.scanText(`${plan.title}\n${plan.body}`, standard.safety);
  if (bodyHits.length) {
    throw new SubmitRefusal(`not submitted, the safety scan found ${[...new Set(bodyHits.map((h) => h.kind))].join(" and ")} in the pull request's title or description; nothing was sent`);
  }
  const git = guardedGit(exec, platformDir);
  const { id, branch } = plan;
  const dest = `content/contributions/${id}`;
  const destDir = join(platformDir, ...dest.split("/"));

  // 2. Where origin goes, then push access, before anything reaches the origin.
  const origin = await step("reading the clone's origin", () => checkOrigin({ git, platformDir, deployment: deploymentOrLoaded(deployment, { pluginDir }) }));
  const { repo, host } = origin;
  await checkPushAccess({ repo, host, platformDir, exec });

  // 3. The clone: no filter driver, clean, the branch it is on.
  if (await step("listing the clone's filters", () => git.safeFilters()) === null) {
    throw new SubmitError("the platform clone's git configuration names a filter driver this command cannot switch off (a name holding \"=\"); remove it from the clone's configuration, then submit again");
  }
  const status = await step("reading the clone's status", () => git(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=dirty"]));
  if (status !== "") throw new SubmitRefusal(`the platform clone ${platformDir} has uncommitted changes; commit or stash them there, then submit again (nothing was changed)`);
  let previous;
  let detached = false;
  try {
    previous = (await git(["symbolic-ref", "--quiet", "--short", "HEAD"])).trim();
  } catch {
    previous = (await step("reading the clone's current commit", () => git(["rev-parse", "HEAD"]))).trim();
    detached = true;
  }
  const exists = async (ref) => {
    try {
      await git(["rev-parse", "--verify", "--quiet", ref]);
      return true;
    } catch {
      return false;
    }
  };
  const branchHere = `the platform clone already has a branch ${branch}, left by an earlier submission that did not finish; finish it with the command that submission printed, or delete the branch in the platform clone, then submit again`;
  if (await exists(`refs/heads/${branch}`)) throw new SubmitRefusal(branchHere);

  // 4. Fresh main from the origin; the id must not be on it, nor the branch on the origin.
  await step("git fetch origin main failed (nothing was changed)", () => git.transfer(["fetch", "--no-recurse-submodules", "origin", "main"]));
  const published = await onMain(git, id);
  if (published === true) throw new SubmitRefusal(ON_MAIN);
  if (published === null) throw new SubmitError("origin/main cannot be read after the fetch; check that the platform repository has a main branch, then submit again");
  const remote = await step("git ls-remote failed", () => git.transfer(["ls-remote", "--heads", "origin", `refs/heads/${branch}`]));
  if (remote.trim() !== "") throw new SubmitRefusal(`the platform repository already has a branch ${branch}; updating it arrives in a later release`);

  // 5. The branch, the copy, the checks, the commit and the push. A failure here undoes what this run did.
  const restoreArgs = detached ? ["switch", "--detach", previous] : ["switch", previous];
  const state = { created: false, copied: false, staged: false, committed: false };
  // The folders the copy creates, deepest first (content/contributions/<id>, and content/contributions and content
  // when main has none): an undo removes these and nothing else, so the clone is left exactly as it was.
  const madeFolders = [];
  let commit;
  try {
    await step(`git switch -c ${branch} failed`, () => git(["switch", "-c", branch, "origin/main"]));
    state.created = true;
    if (existsSync(destDir)) throw new Error(`${dest} already exists in the platform clone, though main does not have it; remove it there, then submit again`);
    for (let dir = destDir; !existsSync(dir); dir = dirname(dir)) madeFolders.push(dir);
    state.copied = true;
    for (const file of plan.files) {
      const to = join(destDir, ...file.split("/"));
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(join(work, ...file.split("/")), to);
    }
    const findings = checks.runValidation(null, { contributionDir: destDir, standardDir: join(pluginDir, "standard") });
    if (findings.length) throw new Error(`the checks found ${findings.length} problem${findings.length === 1 ? "" : "s"} in the copy; run check on the work folder, fix what it reports and submit again`);
    if (checks.fingerprint(destDir) !== checks.fingerprint(work)) throw new Error("the copy's fingerprint differs from the work folder's; make sure nothing is editing the work folder, then submit again");
    state.staged = true;
    // --force: a file the clone's ignore rules match (an unanchored dist/ or *.log in the platform's .gitignore, a
    // rule in .git/info/exclude or the person's own excludes file) is part of the contribution all the same. Without
    // it git would leave the file out silently, and CI would fail the pull request on a fingerprint that no longer
    // matches. The staged list is then compared with the files copied, so nothing is committed that differs.
    await step("git add failed", () => git(["-c", "core.autocrlf=false", "add", "--force", "--", dest]));
    const staged = (await step("listing the staged files", () => git(["ls-files", "-z", "--cached", "--", dest])))
      .split("\0").filter(Boolean).map((p) => p.slice(dest.length + 1));
    const missing = plan.files.filter((f) => !staged.includes(f));
    const extra = staged.filter((f) => !plan.files.includes(f));
    if (missing.length || extra.length) {
      throw new SubmitRefusal(stagedMismatch(missing, extra));
    }
    await step("git commit failed", () => git(["commit", "--no-verify", "-q", "-m", `contribute: ${id}`]));
    state.committed = true;
    commit = (await step("reading the new commit", () => git(["rev-parse", "HEAD"]))).trim();
    // On the new branch an includeIf onbranch setting may apply: origin must still go exactly where it was checked to
    // go. The addresses are compared before anything else, so any change gets the message that names the branch.
    const now = await originUrls(git);
    if (now?.key !== origin.urls.key) {
      throw new SubmitRefusal(`the platform clone's origin points somewhere else on the branch ${branch} than on ${previous} (a setting that applies to that branch only); remove that setting from the platform clone's git configuration, then submit again`);
    }
    // One explicit refspec: a push refmap, push.followTags or a submodule setting in the clone's config cannot change
    // what is pushed or where it lands.
    await step("git push failed", () => git.transfer(["push", "--no-verify", "--no-follow-tags", "--no-recurse-submodules", "origin", `refs/heads/${branch}:refs/heads/${branch}`]));
  } catch (err) {
    if (err instanceof SubmitError && !state.created) throw err;
    const what = err?.message ?? String(err);
    const cleanup = [];
    const attempt = async (fn) => {
      try {
        await fn();
      } catch (e) {
        cleanup.push(reason(e));
      }
    };
    if (state.created) {
      if (!state.committed) {
        if (state.staged) await attempt(() => git(["rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", dest]));
        if (state.copied) {
          await attempt(async () => rmSync(destDir, { recursive: true, force: true }));
          // A parent the copy created goes too, but only while it is empty.
          for (const dir of madeFolders.slice(1)) {
            await attempt(async () => {
              if (existsSync(dir) && readdirSync(dir).length === 0) rmSync(dir, { recursive: true, force: true });
            });
          }
        }
      }
      await attempt(() => git(restoreArgs));
      if (cleanup.length === 0) await attempt(() => git(["branch", "-D", branch]));
    }
    if (cleanup.length) {
      throw new SubmitError(`not submitted: ${what}; nothing was pushed, but undoing the local steps did not finish (${cleanup.join("; ")}): check the platform clone, which may still be on ${branch}`);
    }
    // A refusal found on the new branch (origin goes elsewhere there) stays a refusal, now undone.
    if (err instanceof SubmitRefusal) throw new SubmitRefusal(`${what}; nothing was pushed: the branch ${branch} was deleted and the platform clone is back on ${previous}`);
    throw new SubmitError(`not submitted: ${what}; nothing was pushed: the branch ${branch} was deleted and the platform clone is back on ${previous}`);
  }

  // 6. After the push: no undo. Each failure names what succeeded and the one command that finishes the job.
  const done = [`created ${branch} from origin/main`, `copied ${plan.files.length} files into ${dest}`, `committed ${commit.slice(0, 7)}`, `pushed ${branch}`];
  const incomplete = (what, finish) => new SubmitIncomplete(
    `the branch was pushed but the submission did not finish: ${what}\ndone: ${done.join("; ")}\nfinish with (in the platform clone): ${finish}`, { done, finish });
  const bodyDir = mkdtempSync(join(tmpdir(), "a4e-pr-"));
  const bodyFile = join(bodyDir, "body.md");
  writeFileSync(bodyFile, plan.body);
  // --repo names the host as well (gh's HOST/OWNER/REPO form), so gh opens the pull request on platform_host.
  const repoArg = repo ? `${host}/${repo}` : null;
  const prArgs = ["pr", "create", "--base", "main", "--head", branch, "--title", plan.title, "--body-file", bodyFile, ...(repoArg ? ["--repo", repoArg] : [])];
  // Printed for the person to paste into a POSIX shell: every value single-quoted.
  const prCommand = ["gh", "pr", "create", "--base", "main", "--head", shellWord(branch), "--title", shellWord(plan.title), "--body-file", shellWord(bodyFile),
    ...(repoArg ? ["--repo", shellWord(repoArg)] : [])].join(" ");
  let prUrl;
  let number;
  try {
    const out = String((await exec(ghCommand(), prArgs, { cwd: platformDir })).stdout);
    const found = /(https?:\/\/\S+\/pull\/(\d+))/.exec(out);
    if (!found) throw new Error("gh printed no pull request address");
    prUrl = found[1];
    number = Number(found[2]);
  } catch (err) {
    throw incomplete(`gh pr create failed (${reason(err)})`, prCommand);
  }
  rmSync(bodyDir, { recursive: true, force: true });
  done.push(`opened ${prUrl}`);
  const pullRequest = { number, url: prUrl, branch, head_commit: commit };
  try {
    updateWork(work, { pull_request: pullRequest });
  } catch (err) {
    throw incomplete(`recording the pull request in a4e.yaml failed (${reason(err)})`, `none: add to a4e.yaml in the work folder: pull_request: { number: ${number}, url: ${prUrl}, branch: ${branch}, head_commit: ${commit} }`);
  }
  done.push("recorded it in a4e.yaml");
  try {
    await git(restoreArgs);
  } catch (err) {
    throw incomplete(`switching the platform clone back failed (${reason(err)})`, ["git", ...restoreArgs.slice(0, -1), shellWord(previous)].join(" "));
  }
  return { operation: "create", branch, commit, prUrl, number, restored: previous };
}
