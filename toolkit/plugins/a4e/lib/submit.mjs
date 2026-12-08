// a4e submit (spec 7.5 step 6, O8, N08, B18, N19, N66): a work folder becomes a pull request on the platform
// repository, through the platform clone the author configured. Three operations, chosen by submit:
// - update, when a4e.yaml records a pull request and gh says it is OPEN (`gh pr view <n> --json state`; a4e.yaml is
//   never trusted alone): the work folder's files go onto the recorded branch as one new commit on top of its head;
// - revise, when the recorded pull request is MERGED or CLOSED, or none is recorded, and the contribution is on
//   origin/main: a new branch revise/<id>-<n> from fresh main and a new pull request, every earlier round kept;
// - create otherwise: a new branch contribute/<id> from fresh main and a new pull request.
// status reads the CI result of the recorded pull request back (gh pr checks and the CI report comment).
//
// Order (N08), each step only after the one before succeeded:
//   no symbolic link in the work folder, then the safety scan of the scan inventory, scorecards included (N43: nothing
//   leaves the machine after a hit); a4e.yaml and index.md name the same id; a recorded branch and head commit of the
//   form this command writes; the clone's origin: with platform_repo set, both the address origin fetches from and
//   the one it pushes to (every line of `git remote get-url --all` with and without --push, so each pushurl and url,
//   insteadOf, pushInsteadOf and included files all count) must name platform_repo on platform_host (deployment.json,
//   default github.com); with platform_repo null, both must be local folders (tests and evaluations). gh is given
//   platform_host on every call (--hostname, and --repo <host>/<repo>), so GH_HOST cannot point it elsewhere;
//   push access (gh api repos/<platform_repo> --hostname <platform_host> --jq .permissions.push), skipped only in that
//   local case; no filter driver; the clone is clean; the recorded pull request's state (gh pr view); git fetch
//   --no-recurse-submodules origin main (a fetch.recurseSubmodules or submodule.recurse setting cannot reach a
//   submodule's address); the operation; its own checks (below); no untracked or ignored file in the contribution's
//   folder of the clone; the switch (create and revise: git switch -c <branch> origin/main; update: git switch
//   --detach origin/<branch>); the copy of the submission inventory into content/contributions/<id>/, the files the
//   work folder no longer holds removed there (git rm); the script checks on the copy and its fingerprint against the
//   work folder's; git add --force (an ignore rule in the clone never leaves a contribution file out), and the staged
//   files compared with the files expected (any difference refuses, nothing committed); git commit; origin's
//   addresses read again (an includeIf onbranch setting could change them) and still the same; one push with one
//   explicit refspec and no force (git push --no-follow-tags --no-recurse-submodules origin <src>:refs/heads/<branch>,
//   so a push refmap, push.followTags or a submodule setting in the clone's config cannot move main, push a tag or
//   push anything else); create and revise: gh pr create --repo <platform_host>/<platform_repo>; pull_request (update:
//   its new head_commit) recorded in a4e.yaml; the clone switched back to the branch (or detached commit) it was on.
// The operations' own checks:
//   create: the id is not on origin/main and no branch contribute/<id> exists here or on the origin;
//   update: the recorded branch is on the origin; its head holds the recorded head_commit, and every commit since
//     changes only content/contributions/<id>/reviews/independent/ and content/records/rulings/<id>--*.yaml (an
//     editor's independent run and rulings, kept as they are on the branch); every round on the branch is in the work
//     folder byte for byte; the work folder's reviews/independent/ is not copied;
//   revise: every scorecard on main for the contribution (reviews/ and reviews/independent/) is in the work folder
//     byte for byte, and the work folder adds at least one round; <n> is the next number free here and on the origin.
// A failure before the push puts the clone back exactly as it was (create: unstages and removes the copy and any
// parent folder it created; revise and update: git reset --hard and git clean of the contribution's folder, which
// held nothing untracked or ignored before), switches back and, for create and revise, deletes the new branch. A
// failure after the push stops there and reports the steps that succeeded and the one command that finishes the job
// (no automatic recovery, O8).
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
import { ciLoginOf, defaultExec, deploymentOrLoaded, ghCommand, isRepoName, loadChecks, loadPluginStandard } from "./config.mjs";
import { guardedGit, isOwnershipRefusal, quoteName } from "./git.mjs";
import { isHostName } from "./refs.mjs";
import { PENDING_DIR } from "./record.mjs";
import { isWindowsDeviceName, readWork, updateWork } from "./work.mjs";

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

export const NO_PLATFORM_REPO = "set platform_repo in deployment.json";
export const noPushAccess = (repo) => `you need write access to ${repo}; forks are not supported in this version`;
// No address is printed: a URL may carry a token.
export const originElsewhere = (repo) => `the platform clone's origin does not fetch from and push to ${repo}; point it there in the platform clone (git remote -v shows where it goes now), then submit again`;
// The files git staged differ from the files copied (git left some out, or staged others): nothing is committed.
export const stagedMismatch = (missing, extra) => `not committed: git staged ${[
  ...(missing.length ? [`without ${missing.map(quoteName).join(", ")}`] : []),
  ...(extra.length ? [`${extra.map(quoteName).join(", ")}, which the work folder does not hold`] : [])
].join(" and ")}, so the pull request would not hold the contribution as it was checked; check the platform clone's git configuration (an ignore rule or a sparse checkout can do this), then submit again`;
export const idMismatch = (manifestId, indexId) => `a4e.yaml names the contribution ${manifestId} but index.md has the id ${indexId}; make them the same (the id in index.md is the one published), then submit again`;
export const noRecordedPullRequest = "this work folder records no pull request to update; a4e submit opens one (it creates a pull request, or revises a contribution already on main)";
export const remoteBranchExists = (branch) => `the platform repository already has a branch ${branch}, left by an earlier pull request; if you opened that pull request yourself after a submission that did not finish, record it with a4e submit <work folder> --record <number>, then submit again; otherwise ask an editor to reopen that pull request or to delete the branch, then submit again`;
export const localBranchExists = (branch) => `the platform clone already has a branch ${branch}, left by an earlier submission; if that submission did not finish, finish it with the command it printed and record the pull request with a4e submit <work folder> --record <number>, then submit again; otherwise delete the branch in the platform clone (git branch -D ${branch}), then submit again`;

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
// The scorecards of a contribution folder, by their path in it: author rounds and an editor's independent rounds.
const SCORECARD_PATH = /^reviews\/(?:independent\/)?round-\d+\.json$/;
const AUTHOR_ROUND_PATH = /^reviews\/round-\d+\.json$/;
const INDEPENDENT = "reviews/independent/";
// A commit id as git prints it: SHA-1 or SHA-256.
const COMMIT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

// The pull request description, from the frontmatter and the author's scorecards (oldest first). `revises` adds the
// line a revision's pull request carries.
export function prBody(frontmatter, scorecards, { handle, revises = false } = {}) {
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
  if (revises) {
    lines.push("", "This revises a published contribution: every earlier round is kept as it is on main, and the new rounds follow them.");
  }
  if (frontmatter?.type === "paper") {
    lines.push("", "This is a Paper: an editor's independent run is requested before it is merged.");
  }
  lines.push("", `Submitted with the a4e Contribute skill${handle ? ` by @${handle}` : ""}. CI runs every check on this pull request and posts the result as a comment.`);
  return `${lines.join("\n")}\n`;
}

// Why a command failed, in one line. When git push refused a reference, that is git's refusal line
// ("! [remote rejected] <src> -> <dst> (<why>)" or "! [rejected] ..."), which names the references and never a path:
// some git versions first pass on the receiving side's own error, which names the origin's absolute path. Otherwise it
// is the first line the command printed, passing over git's "To <address>" line, which names no reason and may hold
// the address; else the first line of the error's message.
const REFUSAL_LINE = /^! \[(?:remote )?rejected\] /;
const reason = (err) => {
  const lines = String(err?.stderr ?? "").split(/\r?\n/);
  return lines.map((l) => l.trim()).find((l) => REFUSAL_LINE.test(l))
    || lines.find((l) => l.trim() !== "" && !/^To \S/.test(l))?.trim()
    || String(err?.message ?? err).split(/\r?\n/)[0];
};
export { reason as failureReason };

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

// A recorded pull request's branch and head commit must be of the form this command writes: a4e.yaml is the person's
// file, and a branch such as main must never be pushed to.
function checkRecorded(id, pr) {
  if (!pr) return;
  const revise = /^revise\/([a-z0-9]+(?:-[a-z0-9]+)*)-([1-9][0-9]*)$/.exec(pr.branch);
  if (pr.branch !== `contribute/${id}` && revise?.[1] !== id) {
    throw new SubmitRefusal(`a4e.yaml records the branch ${pr.branch} for pull request #${pr.number}, which is not a branch this command makes (contribute/${id} or revise/${id}-<n>); correct a4e.yaml from the pull request's page, then submit again`);
  }
  if (!COMMIT_ID.test(pr.head_commit)) {
    throw new SubmitRefusal(`a4e.yaml records head_commit ${pr.head_commit} for pull request #${pr.number}, which is not a commit id; correct it from the pull request's page (the commit of your last submission), then submit again`);
  }
}

// The work folder's facts every operation needs; refuses any safety scan hit, a pending run, ids that differ and a
// recorded pull request of the wrong form first.
async function readWorkFolder(workDir, checks, safety) {
  const manifest = readWork(workDir);
  const inventory = checks.inventories(workDir);
  scanSubmission(workDir, checks, safety);
  refusePending(inventory);
  const frontmatter = checks.loadContribution(workDir).contributions[0]?.frontmatter;
  if (typeof frontmatter?.title !== "string" || frontmatter.title.trim() === "") {
    throw new SubmitError("index.md has no title in its frontmatter; run check on the work folder, fix what it reports and submit again");
  }
  if (typeof frontmatter.id !== "string" || frontmatter.id === "") {
    throw new SubmitError("index.md has no id in its frontmatter; run check on the work folder, fix what it reports and submit again");
  }
  if (frontmatter.id !== manifest.contribution) throw new SubmitRefusal(idMismatch(manifest.contribution, frontmatter.id));
  checkRecorded(manifest.contribution, manifest.pull_request);
  const reviews = join(workDir, "reviews");
  const scorecards = (existsSync(reviews) ? readdirSync(reviews).filter((n) => ROUND_FILE.test(n)).sort() : []).map((name) => {
    try {
      return JSON.parse(readFileSync(join(reviews, name), "utf8"));
    } catch {
      throw new SubmitError(`reviews/${name} is not valid JSON; run check on the work folder, fix what it reports and submit again`);
    }
  });
  return { id: manifest.contribution, manifest, files: inventory.submission.map((f) => f.path), frontmatter, scorecards };
}

// True when content/contributions/<id> is on the clone's origin/main as it is now; null when origin/main is unknown.
async function onMain(git, id) {
  try {
    return (await git(["ls-tree", "-d", "--name-only", "origin/main", "--", `content/contributions/${id}`])).trim() !== "";
  } catch {
    return null;
  }
}

// The blobs under `folder` (a path in the repository) at `rev`, as { <path below folder>: { mode, sha } }; refuses a
// link, a submodule or a path this command will not write (lib/work.mjs importPublished and the comparisons).
async function treeOf(git, rev, folder) {
  const out = await git(["ls-tree", "-r", "-z", "--full-tree", rev, "--", `${folder}/`]);
  const files = {};
  for (const entry of out.split("\0").filter(Boolean)) {
    const tab = entry.indexOf("\t");
    const [mode, type, sha] = entry.slice(0, tab).split(" ");
    const path = entry.slice(tab + 1);
    if (!path.startsWith(`${folder}/`)) continue;
    const rel = path.slice(folder.length + 1);
    if (type !== "blob" || (mode !== "100644" && mode !== "100755")) {
      throw new SubmitRefusal(`${folder}/${quoteName(rel)} on ${rev} is not a regular file (a link or a submodule), which a contribution never holds; ask an editor to look at it`);
    }
    files[rel] = { mode, sha };
  }
  return files;
}

// The bytes of a blob.
const blobBytes = (git, sha) => git.bytes(["cat-file", "blob", sha], 64 * 1024 * 1024);

// True when `rel` is a path this command writes into a work folder: plain parts, no device name, not a4e.yaml.
function writablePath(rel) {
  const parts = rel.split("/");
  return rel !== "a4e.yaml" && parts.every((p) => p !== "" && p !== "." && p !== ".." && !/[\\:*?"<>|\x00-\x1f]/.test(p) && !isWindowsDeviceName(p) && !/[. ]$/.test(p));
}

// The frontmatter of a Markdown text, or null.
function frontmatterOf(checks, text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text));
  if (!m) return null;
  try {
    return checks.parseYaml(m[1]);
  } catch {
    return null;
  }
}

// What an editor's update ruling must authorise (Task 53, the updates rule in CI): the items whose value differs
// between main's index.md and the work folder's, compared as that rule compares them. [{ item, change }].
function updateChanges(was, now) {
  const changes = [];
  if (typeof was?.type === "string" && typeof now?.type === "string" && was.type !== now.type) {
    changes.push({ item: "type", change: `the type changed from ${was.type} on main to ${now.type}` });
  }
  const handles = (fm) => (Array.isArray(fm?.authors) ? fm.authors.map((a) => a?.handle).filter((h) => typeof h === "string").map((h) => h.toLowerCase()) : null);
  const before = handles(was);
  const after = handles(now);
  if (before && after) {
    const added = [...new Set(after)].filter((h) => !before.includes(h));
    const removed = [...new Set(before)].filter((h) => !after.includes(h));
    const parts = [...(added.length ? [`adds ${added.join(", ")}`] : []), ...(removed.length ? [`removes ${removed.join(", ")}`] : [])];
    if (parts.length) changes.push({ item: "authors", change: `the author list changed from main (it ${parts.join(" and ")})` });
  }
  return changes;
}

// The update-ruling items for the work folder against origin/main as it is in the clone now ([] when the
// contribution is not on main).
async function rulingNeeded(git, checks, work) {
  if (await onMain(git, work.id) !== true) return [];
  let text;
  try {
    text = await git(["show", `origin/main:content/contributions/${work.id}/index.md`]);
  } catch {
    return [];
  }
  return updateChanges(frontmatterOf(checks, text), work.frontmatter);
}

// The numbers n of revise/<id>-<n> in `names` (branch names).
const reviseNumbers = (id, names) => names.map((n) => new RegExp(`^revise/${id}-([1-9][0-9]*)$`).exec(n)?.[1]).filter(Boolean).map(Number);

async function localReviseNumbers(git, id) {
  const out = await git(["for-each-ref", "--format=%(refname)", "refs/heads/revise/", "refs/remotes/origin/revise/"]);
  return reviseNumbers(id, out.split(/\r?\n/).filter(Boolean).map((r) => r.replace(/^refs\/(heads|remotes\/origin)\//, "")));
}

const filesNote = (n) => `${n} file${n === 1 ? "" : "s"}`;

// planSubmit: what submit would do, without doing it and with no network call. Reads the clone's origin/main as last
// fetched (git ls-tree in the clone). With a pull request recorded it plans an update: whether that pull request is
// still open is asked (gh pr view) only when submitting, and `note` says so. `handle` may be null: submit finds it
// then. `deployment` defaults to deploymentOrLoaded (lib/config.mjs): the plugin's deployment.json, and one passed in
// is held to the same schema; with platform_repo set, the steps name platform_host as gh is given it.
export async function planSubmit({ workDir, platformDir, handle = null, exec = defaultExec, pluginDir = PLUGIN_DIR, deployment }) {
  const checks = await loadChecks(pluginDir);
  const standard = await loadPluginStandard(pluginDir);
  const work = await readWorkFolder(resolve(workDir), checks, standard.safety);
  const git = guardedGit(exec, platformDir);
  const deployed = deploymentOrLoaded(deployment, { pluginDir });
  const repo = deployed?.platform_repo ?? null;
  const host = platformHost(deployed);
  const repoArg = repo ? ` --repo ${shellWord(`${host}/${repo}`)}` : "";
  const dest = `content/contributions/${work.id}`;
  const recorded = work.manifest.pull_request;
  const published = await onMain(git, work.id);
  const operation = recorded ? "update" : published === true ? "revise" : "create";
  const access = repo ? [`gh api ${shellWord(`repos/${repo}`)} --hostname ${shellWord(host)} --jq .permissions.push`] : [];
  const changes = published === true ? await rulingNeeded(git, checks, work) : [];
  if (operation === "update") {
    const files = work.files.filter((f) => !f.startsWith(INDEPENDENT));
    return {
      operation, id: work.id, branch: recorded.branch, pull_request: recorded.url, title: work.frontmatter.title, handle, files,
      note: `gh pr view ${recorded.number} --json state decides when submitting: OPEN updates this pull request; MERGED or CLOSED revises the contribution when it is on main, else opens a new pull request`,
      steps: [
        ...access,
        "check that the platform clone has no uncommitted changes",
        `gh pr view ${recorded.number} --json state${repoArg}`,
        "git fetch --no-recurse-submodules origin main",
        `git fetch --no-recurse-submodules origin +refs/heads/${recorded.branch}:refs/remotes/origin/${recorded.branch}`,
        `check that every commit on ${recorded.branch} since ${recorded.head_commit.slice(0, 7)} changes only ${dest}/reviews/independent/ or content/records/rulings/${work.id}--*.yaml`,
        `git switch --detach origin/${recorded.branch}`,
        `copy ${filesNote(files.length)} into ${dest}/ (reviews/independent/ kept as on the branch) and remove there what the work folder no longer holds`,
        `run the checks on ${dest} and compare its fingerprint with the work folder's`,
        `git add --force ${dest}`,
        `git commit -m "update: ${work.id}"`,
        `git push --no-follow-tags --no-recurse-submodules origin <commit>:refs/heads/${recorded.branch}`
      ],
      update_ruling_needed: changes.map((c) => c.item)
    };
  }
  const branch = operation === "revise" ? `revise/${work.id}-${Math.max(0, ...(await localReviseNumbers(git, work.id))) + 1}` : `contribute/${work.id}`;
  const verb = operation === "revise" ? "revise" : "contribute";
  return {
    operation,
    id: work.id,
    branch,
    title: work.frontmatter.title,
    handle,
    files: work.files,
    ...(operation === "revise" ? { note: `the number after ${work.id}- is the next one free on the platform repository, found after the fetch` } : {}),
    steps: [
      ...access,
      "check that the platform clone has no uncommitted changes",
      "git fetch --no-recurse-submodules origin main",
      ...(operation === "revise" ? ["check that every scorecard on main is in the work folder byte for byte, and that the work folder adds a round"] : []),
      `git switch -c ${branch} origin/main`,
      `copy ${filesNote(work.files.length)} into ${dest}/${operation === "revise" ? " and remove there what the work folder no longer holds" : ""}`,
      `run the checks on ${dest} and compare its fingerprint with the work folder's`,
      `git add --force ${dest}`,
      `compare the staged files with the ${work.files.length} copied`,
      `git commit -m "${verb}: ${work.id}"`,
      `git push --no-follow-tags --no-recurse-submodules origin refs/heads/${branch}:refs/heads/${branch}`,
      `gh pr create --base main --head ${shellWord(branch)} --title ${shellWord(work.frontmatter.title)} --body-file <tmp>${repoArg}`
    ],
    body: prBody(work.frontmatter, work.scorecards, { handle, revises: operation === "revise" }),
    update_ruling_needed: changes.map((c) => c.item)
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

// The --repo arguments of every gh pr call: the host as well (gh's HOST/OWNER/REPO form), so gh asks platform_host.
const repoArgs = ({ repo, host }) => (repo ? ["--repo", `${host}/${repo}`] : []);

// Runs `gh <args>` in the clone and resolves its standard output. `what` names the question in a failure.
async function gh(ctx, args, what) {
  try {
    return String((await ctx.exec(ghCommand(), args, { cwd: ctx.platformDir })).stdout);
  } catch (err) {
    if (err?.code === "ENOENT") throw new SubmitError("gh was not found on this machine; install GitHub CLI, sign in with gh auth login, then try again");
    throw Object.assign(new SubmitError(`${what} (${reason(err)})`), { cause: err });
  }
}

// The state of pull request #n (OPEN, MERGED or CLOSED) as gh reports it. Any other answer stops everything.
export const PR_STATES = ["OPEN", "MERGED", "CLOSED"];
async function pullRequestState(ctx, number) {
  const failed = `could not ask GitHub whether pull request #${number} is open; nothing was changed; check gh auth status, then submit again`;
  const out = await gh(ctx, ["pr", "view", String(number), "--json", "state", ...repoArgs(ctx.origin)], failed);
  let state;
  try {
    state = JSON.parse(out)?.state;
  } catch {
    state = undefined;
  }
  if (!PR_STATES.includes(state)) throw new SubmitError(`gh pr view gave no state this command knows for pull request #${number}; nothing was changed; check gh auth status, then submit again`);
  return state;
}

// ---- the shared steps ------------------------------------------------------------------------------------------------

// Everything before the operation: the work folder's checks, the description's scan, origin, push access, filters,
// the clean clone and the branch it is on. `before(work)` runs right after the work folder's checks, before any git
// or gh call (a refusal that needs nothing else).
async function begin({ workDir, platformDir, handle, exec = defaultExec, deployment, pluginDir = PLUGIN_DIR }, before = () => {}) {
  const checks = await loadChecks(pluginDir);
  const standard = await loadPluginStandard(pluginDir);
  const dir = resolve(workDir);
  const work = await readWorkFolder(dir, checks, standard.safety);
  before(work);
  const title = work.frontmatter.title;
  const bodies = [prBody(work.frontmatter, work.scorecards, { handle }), prBody(work.frontmatter, work.scorecards, { handle, revises: true })];
  const bodyHits = checks.scanText(`${title}\n${bodies.join("\n")}`, standard.safety);
  if (bodyHits.length) {
    throw new SubmitRefusal(`not submitted, the safety scan found ${[...new Set(bodyHits.map((h) => h.kind))].join(" and ")} in the pull request's title or description; nothing was sent`);
  }
  const git = guardedGit(exec, platformDir);
  const ctx = { checks, standard, dir, work, platformDir, handle, exec, pluginDir, git, dest: `content/contributions/${work.id}` };
  ctx.destDir = join(platformDir, ...ctx.dest.split("/"));
  // The deployment is checked first, outside step: a configuration problem is told as one (ConfigError).
  const deployed = deploymentOrLoaded(deployment, { pluginDir });
  ctx.origin = await step("reading the clone's origin", () => checkOrigin({ git, platformDir, deployment: deployed }));
  await checkPushAccess({ ...ctx.origin, platformDir, exec });
  if (await step("listing the clone's filters", () => git.safeFilters()) === null) {
    throw new SubmitError("the platform clone's git configuration names a filter driver this command cannot switch off (a name holding \"=\"); remove it from the clone's configuration, then submit again");
  }
  const status = await step("reading the clone's status", () => git(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=dirty"]));
  if (status !== "") throw new SubmitRefusal(`the platform clone ${platformDir} has uncommitted changes; commit or stash them there, then submit again (nothing was changed)`);
  try {
    ctx.previous = (await git(["symbolic-ref", "--quiet", "--short", "HEAD"])).trim();
    ctx.detached = false;
  } catch {
    ctx.previous = (await step("reading the clone's current commit", () => git(["rev-parse", "HEAD"]))).trim();
    ctx.detached = true;
  }
  ctx.restoreArgs = ctx.detached ? ["switch", "--detach", ctx.previous] : ["switch", ctx.previous];
  return ctx;
}

async function fetchMain(ctx) {
  await step("git fetch origin main failed (nothing was changed)", () => ctx.git.transfer(["fetch", "--no-recurse-submodules", "origin", "main"]));
  const published = await onMain(ctx.git, ctx.work.id);
  if (published === null) throw new SubmitError("origin/main cannot be read after the fetch; check that the platform repository has a main branch, then submit again");
  return published;
}

async function refExists(git, ref) {
  try {
    await git(["rev-parse", "--verify", "--quiet", ref]);
    return true;
  } catch {
    return false;
  }
}

// The scorecards of `tree` (from treeOf) that the work folder lacks or holds with other bytes: ["<path> ...", ...].
async function missingScorecards(ctx, tree, paths, where) {
  const problems = [];
  for (const rel of paths) {
    const file = join(ctx.dir, ...rel.split("/"));
    if (!existsSync(file)) {
      problems.push(`${rel} is on ${where} but not in the work folder`);
    } else if (!readFileSync(file).equals(await step(`reading ${rel} from ${where}`, () => blobBytes(ctx.git, tree[rel].sha)))) {
      problems.push(`${rel} differs from ${where}'s`);
    }
  }
  return problems;
}

// Puts the work folder's files on a new commit in the clone and pushes it, or undoes everything this run did.
// `plan`: { switchArgs, newBranch (create and revise: the branch the switch creates), copy (the work folder's files
// to copy), kept (the files of the contribution's folder kept as on the base: update's independent rounds), message,
// pushRef, undoneTail (what the failure message says after "nothing was pushed: "), empty (the refusal when the
// commit would change nothing, or null) }. Returns the new commit.
async function commitAndPush(ctx, plan) {
  const { git, dest, destDir, checks } = ctx;
  const fresh = ctx.operation === "create";
  // Nothing untracked or ignored in the contribution's folder: the undo cleans it, and the add would take it.
  const stray = await step("reading the clone's status", () => git(["status", "--porcelain=v1", "-z", "--ignored=matching", "--untracked-files=all", "--", dest]));
  if (stray !== "") {
    throw new SubmitRefusal(`the platform clone ${ctx.platformDir} holds untracked or ignored files in ${dest}; remove them there, then submit again (nothing was changed)`);
  }
  const state = { switched: false, copied: false, staged: false, committed: false };
  // The folders a create's copy makes, deepest first (content/contributions/<id>, and content/contributions and content
  // when main has none): its undo removes these and nothing else, so the clone is left exactly as it was.
  const madeFolders = [];
  let commit;
  try {
    await step(`git ${plan.switchArgs.join(" ")} failed`, () => git(plan.switchArgs));
    state.switched = true;
    if (fresh) {
      if (existsSync(destDir)) throw new Error(`${dest} already exists in the platform clone, though main does not have it; remove it there, then submit again`);
      for (let dir = destDir; !existsSync(dir); dir = dirname(dir)) madeFolders.push(dir);
    }
    state.copied = true;
    // What the work folder no longer holds goes (git rm); what is kept stays as on the base.
    const tracked = (await step("listing the contribution's files", () => git(["ls-files", "-z", "--cached", "--", dest])))
      .split("\0").filter(Boolean).map((p) => p.slice(dest.length + 1));
    const kept = tracked.filter(plan.keep);
    const gone = tracked.filter((f) => !plan.keep(f) && !plan.copy.includes(f));
    if (gone.length) {
      state.staged = true;
      await step("git rm failed", () => git(["rm", "-q", "--", ...gone.map((f) => `${dest}/${f}`)]));
    }
    for (const file of plan.copy) {
      const to = join(destDir, ...file.split("/"));
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(join(ctx.dir, ...file.split("/")), to);
    }
    const findings = checks.runValidation(null, { contributionDir: destDir, standardDir: join(ctx.pluginDir, "standard") });
    if (findings.length) throw new Error(`the checks found ${findings.length} problem${findings.length === 1 ? "" : "s"} in the copy; run check on the work folder, fix what it reports and submit again`);
    if (checks.fingerprint(destDir) !== checks.fingerprint(ctx.dir)) throw new Error("the copy's fingerprint differs from the work folder's; make sure nothing is editing the work folder, then submit again");
    state.staged = true;
    // --force: a file the clone's ignore rules match (an unanchored dist/ or *.log in the platform's .gitignore, a
    // rule in .git/info/exclude or the person's own excludes file) is part of the contribution all the same. Without
    // it git would leave the file out silently, and CI would fail the pull request on a fingerprint that no longer
    // matches. The staged list is then compared with the files expected, so nothing is committed that differs.
    await step("git add failed", () => git(["-c", "core.autocrlf=false", "add", "--force", "--", dest]));
    const staged = (await step("listing the staged files", () => git(["ls-files", "-z", "--cached", "--", dest])))
      .split("\0").filter(Boolean).map((p) => p.slice(dest.length + 1));
    const expected = [...plan.copy, ...kept];
    const missing = expected.filter((f) => !staged.includes(f));
    const extra = staged.filter((f) => !expected.includes(f));
    if (missing.length || extra.length) throw new SubmitRefusal(stagedMismatch(missing, extra));
    if (plan.empty && (await step("comparing with the branch", () => git(["diff", "--cached", "--name-only", "-z", "HEAD", "--", dest]))) === "") {
      throw new SubmitRefusal(plan.empty);
    }
    await step("git commit failed", () => git(["commit", "--no-verify", "-q", "-m", plan.message]));
    state.committed = true;
    commit = (await step("reading the new commit", () => git(["rev-parse", "HEAD"]))).trim();
    // On the new branch an includeIf onbranch setting may apply: origin must still go exactly where it was checked to
    // go. The addresses are compared before anything else, so any change gets the message that names the branch.
    const now = await originUrls(git);
    if (now?.key !== ctx.origin.urls.key) {
      throw new SubmitRefusal(`the platform clone's origin points somewhere else on the branch ${plan.branch} than on ${ctx.previous} (a setting that applies to that branch only); remove that setting from the platform clone's git configuration, then submit again`);
    }
    // One explicit refspec and no force: a push refmap, push.followTags or a submodule setting in the clone's config
    // cannot change what is pushed or where it lands, and a branch someone else moved is never overwritten.
    await step("git push failed", () => git.transfer(["push", "--no-verify", "--no-follow-tags", "--no-recurse-submodules", "origin", plan.pushRef(commit)]));
  } catch (err) {
    if (err instanceof SubmitError && !state.switched) throw err;
    const what = err?.message ?? String(err);
    const cleanup = [];
    const attempt = async (fn) => {
      try {
        await fn();
      } catch (e) {
        cleanup.push(reason(e));
      }
    };
    if (state.switched && !state.committed && state.copied) {
      if (fresh) {
        if (state.staged) await attempt(() => git(["rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", dest]));
        await attempt(async () => rmSync(destDir, { recursive: true, force: true }));
        // A parent the copy created goes too, but only while it is empty.
        for (const dir of madeFolders.slice(1)) {
          await attempt(async () => {
            if (existsSync(dir) && readdirSync(dir).length === 0) rmSync(dir, { recursive: true, force: true });
          });
        }
      } else {
        // The contribution's folder held nothing untracked or ignored before the switch (checked above).
        await attempt(() => git(["reset", "-q", "--hard", "HEAD"]));
        await attempt(() => git(["clean", "-f", "-d", "-x", "-q", "--", dest]));
      }
    }
    if (state.switched) {
      await attempt(() => git(ctx.restoreArgs));
      if (plan.newBranch && cleanup.length === 0) await attempt(() => git(["branch", "-D", plan.newBranch]));
    }
    if (cleanup.length) {
      throw new SubmitError(`not ${ctx.verbDone}: ${what}; nothing was pushed, but undoing the local steps did not finish (${cleanup.join("; ")}): check the platform clone, which may still be on ${plan.branch}`);
    }
    // A refusal found after the switch (origin goes elsewhere there, nothing new to commit) stays a refusal, now undone.
    if (err instanceof SubmitRefusal) throw new SubmitRefusal(`${what}; nothing was pushed: ${plan.undoneTail}`);
    throw new SubmitError(`not ${ctx.verbDone}: ${what}; nothing was pushed: ${plan.undoneTail}`);
  }
  return commit;
}

// After the push: no undo. Each failure names what succeeded and the one command that finishes the job, and, when the
// job is a pull request opened by hand, the command that records it (recordPullRequest).
function incompleteFor(done) {
  return (what, finish, then) => new SubmitIncomplete(
    `the branch was pushed but the submission did not finish: ${what}\ndone: ${done.join("; ")}\nfinish with (in the platform clone): ${finish}${then ? `\nthen ${then}` : ""}`, { done, finish, then });
}

// Create and revise after their push: gh pr create, a4e.yaml, the switch back.
async function openPullRequest(ctx, { branch, commit, body, done }) {
  const incomplete = incompleteFor(done);
  const bodyDir = mkdtempSync(join(tmpdir(), "a4e-pr-"));
  const bodyFile = join(bodyDir, "body.md");
  writeFileSync(bodyFile, body);
  const title = ctx.work.frontmatter.title;
  const repo = repoArgs(ctx.origin);
  const prArgs = ["pr", "create", "--base", "main", "--head", branch, "--title", title, "--body-file", bodyFile, ...repo];
  // Printed for the person to paste into a POSIX shell: every value single-quoted.
  const prCommand = ["gh", "pr", "create", "--base", "main", "--head", shellWord(branch), "--title", shellWord(title), "--body-file", shellWord(bodyFile),
    ...(repo.length ? ["--repo", shellWord(repo[1])] : [])].join(" ");
  let prUrl;
  let number;
  try {
    const out = String((await ctx.exec(ghCommand(), prArgs, { cwd: ctx.platformDir })).stdout);
    const found = /(https?:\/\/\S+\/pull\/(\d+))/.exec(out);
    if (!found) throw new Error("gh printed no pull request address");
    prUrl = found[1];
    number = Number(found[2]);
  } catch (err) {
    throw incomplete(`gh pr create failed (${reason(err)})`, prCommand, "record the pull request in this work folder: a4e submit <work folder> --record <the number gh printed>");
  }
  rmSync(bodyDir, { recursive: true, force: true });
  done.push(`opened ${prUrl}`);
  try {
    updateWork(ctx.dir, { pull_request: { number, url: prUrl, branch, head_commit: commit } });
  } catch (err) {
    throw incomplete(`recording the pull request in a4e.yaml failed (${reason(err)})`, `none: add to a4e.yaml in the work folder: pull_request: { number: ${number}, url: ${prUrl}, branch: ${branch}, head_commit: ${commit} }`);
  }
  done.push("recorded it in a4e.yaml");
  await switchBack(ctx, incomplete);
  return { prUrl, number };
}

async function switchBack(ctx, incomplete) {
  try {
    await ctx.git(ctx.restoreArgs);
  } catch (err) {
    throw incomplete(`switching the platform clone back failed (${reason(err)})`, ["git", ...ctx.restoreArgs.slice(0, -1), shellWord(ctx.previous)].join(" "));
  }
}

const rulingFields = (changes) => ({ update_ruling_needed: changes.map((c) => c.item), update_changes: changes.map((c) => c.change) });

// ---- the operations --------------------------------------------------------------------------------------------------

async function runCreate(ctx) {
  ctx.operation = "create";
  ctx.verbDone = "submitted";
  const { git, work, dest } = ctx;
  const branch = `contribute/${work.id}`;
  if (await refExists(git, `refs/heads/${branch}`)) throw new SubmitRefusal(localBranchExists(branch));
  const remote = await step("git ls-remote failed", () => git.transfer(["ls-remote", "--heads", "origin", `refs/heads/${branch}`]));
  if (remote.trim() !== "") throw new SubmitRefusal(remoteBranchExists(branch));
  const commit = await commitAndPush(ctx, {
    branch, newBranch: branch, switchArgs: ["switch", "-c", branch, "origin/main"], copy: work.files, keep: () => false,
    message: `contribute: ${work.id}`, pushRef: () => `refs/heads/${branch}:refs/heads/${branch}`, empty: null,
    undoneTail: `the branch ${branch} was deleted and the platform clone is back on ${ctx.previous}`
  });
  const done = [`created ${branch} from origin/main`, `copied ${work.files.length} files into ${dest}`, `committed ${commit.slice(0, 7)}`, `pushed ${branch}`];
  const body = prBody(work.frontmatter, work.scorecards, { handle: ctx.handle });
  const { prUrl, number } = await openPullRequest(ctx, { branch, commit, body, done });
  return { operation: "create", branch, commit, prUrl, number, restored: ctx.previous, ...rulingFields([]) };
}

async function runRevise(ctx) {
  ctx.operation = "revise";
  ctx.verbDone = "revised";
  const { git, work, dest } = ctx;
  // Every scorecard on main stays byte for byte, and the work folder adds a round.
  const main = await step("reading main's contribution", () => treeOf(git, "origin/main", dest));
  const onMainCards = Object.keys(main).filter((p) => SCORECARD_PATH.test(p)).sort();
  const problems = await missingScorecards(ctx, main, onMainCards, "main");
  const added = work.files.filter((f) => AUTHOR_ROUND_PATH.test(f) && !Object.hasOwn(main, f));
  if (problems.length) {
    throw new SubmitRefusal(`not revised: ${problems.join("; ")}; every scorecard on main is kept as it is (import the published contribution again with a4e work import, or restore the file from main), then submit again (nothing was changed)`);
  }
  if (added.length === 0) {
    throw new SubmitRefusal("not revised: no new round: the work folder holds only the rounds already on main; review the revised contribution with the Review skill (a new round), then submit again (nothing was changed)");
  }
  const changes = await rulingNeeded(git, ctx.checks, work);
  // The next number free here and on the origin.
  const heads = await step("git ls-remote failed", () => git.transfer(["ls-remote", "--heads", "origin"]));
  const remoteNames = heads.split(/\r?\n/).map((l) => l.split("\t")[1]).filter(Boolean).map((r) => r.replace(/^refs\/heads\//, ""));
  const n = Math.max(0, ...reviseNumbers(work.id, remoteNames), ...(await localReviseNumbers(git, work.id))) + 1;
  const branch = `revise/${work.id}-${n}`;
  const commit = await commitAndPush(ctx, {
    branch, newBranch: branch, switchArgs: ["switch", "-c", branch, "origin/main"], copy: work.files, keep: () => false,
    message: `revise: ${work.id}`, pushRef: () => `refs/heads/${branch}:refs/heads/${branch}`, empty: null,
    undoneTail: `the branch ${branch} was deleted and the platform clone is back on ${ctx.previous}`
  });
  const done = [`created ${branch} from origin/main`, `copied ${work.files.length} files into ${dest}`, `committed ${commit.slice(0, 7)}`, `pushed ${branch}`];
  const body = prBody(work.frontmatter, work.scorecards, { handle: ctx.handle, revises: true });
  const { prUrl, number } = await openPullRequest(ctx, { branch, commit, body, done });
  return { operation: "revise", branch, commit, prUrl, number, restored: ctx.previous, ...rulingFields(changes) };
}

// A path an editor may change on an open pull request without blocking an update (ruling 1): the contribution's
// independent rounds and its rulings.
const editorPath = (id, path) => path.startsWith(`content/contributions/${id}/reviews/independent/`)
  || new RegExp(`^content/records/rulings/${id}--[^/]+\\.yaml$`).test(path);

async function runUpdate(ctx) {
  ctx.operation = "update";
  ctx.verbDone = "updated";
  const { git, work, dest } = ctx;
  const pr = work.manifest.pull_request;
  const { branch } = pr;
  const tracking = `refs/remotes/origin/${branch}`;
  const remote = await step("git ls-remote failed", () => git.transfer(["ls-remote", "--heads", "origin", `refs/heads/${branch}`]));
  if (remote.trim() === "") {
    throw new SubmitRefusal(`not updated: the branch ${branch} of pull request #${pr.number} is not on the platform repository any more; ask an editor on the pull request what happened (nothing was changed)`);
  }
  await step(`git fetch origin ${branch} failed (nothing was changed)`, () => git.transfer(["fetch", "--no-recurse-submodules", "origin", `+refs/heads/${branch}:${tracking}`]));
  const head = (await step(`reading ${branch}`, () => git(["rev-parse", "--verify", `${tracking}^{commit}`]))).trim();
  // The recorded commit must still be on the branch: nothing was rewritten.
  let ancestor = false;
  try {
    await git(["merge-base", "--is-ancestor", pr.head_commit, head]);
    ancestor = true;
  } catch {
    ancestor = false;
  }
  if (!ancestor) {
    throw new SubmitRefusal(`not updated: the branch ${branch} no longer holds the commit of your last submission (${pr.head_commit.slice(0, 7)}): its history was rewritten; nothing was changed. Ask an editor on the pull request what happened`);
  }
  // Every commit since: only an editor's independent rounds and rulings.
  const since = (await step(`listing the commits on ${branch}`, () => git(["rev-list", "--reverse", "--parents", `${pr.head_commit}..${head}`])))
    .split(/\r?\n/).filter(Boolean).map((l) => l.split(" "));
  const outside = [];
  for (const [sha, ...parents] of since) {
    const subject = (await git(["log", "-1", "--format=%s", sha])).trim();
    if (parents.length !== 1) {
      outside.push(`${sha.slice(0, 7)} "${subject}" (a merge commit)`);
      continue;
    }
    const paths = (await git(["diff-tree", "-r", "-z", "--no-commit-id", "--name-only", "--no-renames", sha])).split("\0").filter(Boolean);
    const others = paths.filter((p) => !editorPath(work.id, p));
    if (others.length) outside.push(`${sha.slice(0, 7)} "${subject}" (${others.map(quoteName).join(", ")})`);
  }
  if (outside.length) {
    throw new SubmitRefusal(`not updated: since your last submission, the branch ${branch} has commits that change files other than an editor's independent run (${dest}/reviews/independent/) or rulings (content/records/rulings/${work.id}--*.yaml), and an update would undo them: ${outside.join("; ")}; nothing was changed. Read them on the pull request, bring any change you keep into the work folder, then ask an editor on the pull request how to go on`);
  }
  // Every round on the branch stays, byte for byte.
  const onBranch = await step(`reading ${branch}`, () => treeOf(git, tracking, dest));
  const rounds = Object.keys(onBranch).filter((p) => AUTHOR_ROUND_PATH.test(p)).sort();
  const problems = await missingScorecards(ctx, onBranch, rounds, "the pull request");
  if (problems.length) {
    throw new SubmitRefusal(`not updated: ${problems.join("; ")}; every round stays: restore it from the pull request's branch, then submit again (nothing was changed)`);
  }
  const changes = await rulingNeeded(git, ctx.checks, work);
  const copy = work.files.filter((f) => !f.startsWith(INDEPENDENT));
  const commit = await commitAndPush(ctx, {
    branch, newBranch: null, switchArgs: ["switch", "--detach", tracking], copy, keep: (f) => f.startsWith(INDEPENDENT),
    message: `update: ${work.id}`, pushRef: (c) => `${c}:refs/heads/${branch}`,
    empty: `not updated: the pull request ${pr.url} already holds this work folder; change the work folder (and review it again), then submit again`,
    undoneTail: `the pull request is as it was and the platform clone is back on ${ctx.previous}`
  });
  const done = [`copied ${copy.length} files onto ${branch}`, `committed ${commit.slice(0, 7)}`, `pushed it to ${branch}`];
  const incomplete = incompleteFor(done);
  try {
    updateWork(ctx.dir, { pull_request: { ...pr, head_commit: commit } });
  } catch (err) {
    throw incomplete(`recording the new commit in a4e.yaml failed (${reason(err)})`, `none: set head_commit under pull_request in a4e.yaml in the work folder to ${commit}`);
  }
  done.push("recorded it in a4e.yaml");
  await switchBack(ctx, incomplete);
  return { operation: "update", branch, commit, prUrl: pr.url, number: pr.number, restored: ctx.previous, ...rulingFields(changes) };
}

// submit: chooses the operation (see the top of this file) and runs it.
export async function submit(options) {
  const ctx = await begin(options);
  const recorded = ctx.work.manifest.pull_request;
  const state = recorded ? await pullRequestState(ctx, recorded.number) : null;
  const published = await fetchMain(ctx);
  if (state === "OPEN") return runUpdate(ctx);
  return published ? runRevise(ctx) : runCreate(ctx);
}

// update: an open pull request recorded in a4e.yaml gets the work folder as a new commit (B18, N66).
export async function update(options) {
  const ctx = await begin(options, (work) => {
    if (!work.manifest.pull_request) throw new SubmitRefusal(noRecordedPullRequest);
  });
  const pr = ctx.work.manifest.pull_request;
  const state = await pullRequestState(ctx, pr.number);
  if (state !== "OPEN") {
    throw new SubmitRefusal(`pull request #${pr.number} is ${state.toLowerCase()}, so there is nothing to update; a4e submit revises the contribution when it is on main, else opens a new pull request (nothing was changed)`);
  }
  await fetchMain(ctx);
  return runUpdate(ctx);
}

// revise: a contribution on main gets a new pull request from a new branch (N19).
export async function revise(options) {
  const ctx = await begin(options);
  const pr = ctx.work.manifest.pull_request;
  if (pr && await pullRequestState(ctx, pr.number) === "OPEN") {
    throw new SubmitRefusal(`pull request #${pr.number} is still open; a4e submit updates it (nothing was changed)`);
  }
  if (!await fetchMain(ctx)) throw new SubmitRefusal(`${ctx.work.id} is not on main, so there is nothing to revise; a4e submit opens a new pull request (nothing was changed)`);
  return runRevise(ctx);
}

// ---- importPublished's reading --------------------------------------------------------------------------------------

// The published folder of `id` on origin/main, after a fetch: { commit, files: [{ path, bytes }] }, read from git's
// objects, never from the clone's working tree. The origin is checked as for submit; nothing in the clone changes but
// origin/main. Refuses an id not on main, and a file that is not a regular file or has a path this command does not
// write (lib/work.mjs importPublished writes them).
export async function readPublished({ platformDir, id, exec = defaultExec, deployment, pluginDir = PLUGIN_DIR }) {
  const git = guardedGit(exec, platformDir);
  const deployed = deploymentOrLoaded(deployment, { pluginDir });
  await step("reading the clone's origin", () => checkOrigin({ git, platformDir, deployment: deployed }));
  await step("git fetch origin main failed (nothing was changed)", () => git.transfer(["fetch", "--no-recurse-submodules", "origin", "main"]));
  const dest = `content/contributions/${id}`;
  const commit = (await step("reading origin/main", () => git(["rev-parse", "--verify", "origin/main^{commit}"]))).trim();
  const tree = await step("reading main's contribution", () => treeOf(git, commit, dest));
  const paths = Object.keys(tree).sort();
  if (paths.length === 0) throw new SubmitRefusal(`${id} is not published on main (no ${dest}/ at ${commit.slice(0, 7)}); check the id, or create the contribution with the Write skill`);
  const bad = paths.filter((p) => !writablePath(p));
  if (bad.length) throw new SubmitRefusal(`${dest} on main holds ${bad.map(quoteName).join(", ")}, which this command does not copy into a work folder; ask an editor to look at it`);
  const files = [];
  for (const path of paths) files.push({ path, bytes: await step(`reading ${path} from main`, () => blobBytes(git, tree[path].sha)) });
  return { commit, files };
}

// ---- status ----------------------------------------------------------------------------------------------------------

// The check states gh reports, as pass, fail or pending (anything else is pending).
const PASSING = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);
const FAILING = new Set(["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE", "STALE"]);
// The first line of CI's report comment (REPORT_MARKER in the checks bundle; a test keeps the two the same).
export const CI_REPORT_MARKER = "<!-- a4e-ci-report -->";
const CHECK_ID = /^([A-Z][A-Za-z0-9]*(?:[.-][A-Za-z0-9]+)*)(?::\s+(.*))?$/;
const ITEM = /^- \*\*(What|Where|Fix):\*\* ?(.*)$/;
const FAILED_HEADING = /^### A4E checks failed/m;
const WAITING_HEADING = /^### A4E checks passed: waiting/m;

// The sections of a CI report comment (the bundle's renderReport, REPORT_MARKER first), parsed back: one entry per
// item, { heading, job, check?, rule?, file?, line?, where, message, fix }. A check section (an id such as C-S4) and a
// rule section (a lower-case name such as scorecard) come from the gate job; a section whose Where is not a file is a
// failed job. Notices and anything outside a section are not read. A comment that is not a failure report gives [].
export function parseCiReport(body) {
  const text = String(body ?? "").replace(/\r\n/g, "\n");
  if (!text.startsWith(CI_REPORT_MARKER) || !FAILED_HEADING.test(text)) return [];
  const items = [];
  let heading = null;
  let item = null;
  const close = () => {
    if (item && heading !== null) items.push({ heading, ...item });
    item = null;
  };
  for (const line of text.split("\n")) {
    const h = /^#### (.*)$/.exec(line);
    if (h) {
      close();
      heading = h[1].trim() === "Notices" ? null : h[1].trim();
      continue;
    }
    const m = ITEM.exec(line);
    if (!m || heading === null) continue;
    if (m[1] === "What") {
      close();
      item = { what: m[2] };
    } else if (item) {
      item[m[1].toLowerCase()] = m[2];
    }
  }
  close();
  return items.map(({ heading: head, what, where = "", fix }) => {
    const file = /^`([^`]+)`(?: line (\d+))?$/.exec(where);
    const id = CHECK_ID.exec(head);
    const source = id ? { job: "gate", check: id[1] } : file ? { job: "gate", rule: head } : { job: head };
    return {
      heading: head, ...source,
      ...(file ? { file: file[1], ...(file[2] ? { line: Number(file[2]) } : {}) } : {}),
      where, message: what, ...(fix === undefined ? {} : { fix })
    };
  });
}

// gh pr checks' answer as a list, also when gh exits non-zero (it does while checks fail or are pending), and []
// when no check has reported yet.
async function checksOf(ctx, number) {
  try {
    return JSON.parse(String((await ctx.exec(ghCommand(), ["pr", "checks", String(number), "--json", "name,state", ...repoArgs(ctx.origin)], { cwd: ctx.platformDir })).stdout));
  } catch (err) {
    if (err?.code === "ENOENT") throw new SubmitError("gh was not found on this machine; install GitHub CLI, sign in with gh auth login, then try again");
    try {
      const list = JSON.parse(String(err?.stdout ?? ""));
      if (Array.isArray(list)) return list;
    } catch {
      // not an answer: read the message below
    }
    if (/no checks reported/i.test(String(err?.stderr ?? ""))) return [];
    throw new SubmitError(`could not read the checks of pull request #${number} (${reason(err)}); check gh auth status, then try again`);
  }
}

// ---- recording a pull request opened by hand --------------------------------------------------------------------------

// record (fix round 1 of Task 62): when gh pr create failed after the push, the author opens the pull request with the
// printed command, then records it here, so the next submit updates it. Nothing is trusted from the person or from gh
// alone: pull request #number must be open, from this repository, at the address gh gives for that number, and on a
// branch a submission of this work folder makes (contribute/<id> or revise/<id>-<n>); the commit recorded is the one
// the platform clone's branch of that name holds, which submit pushed, and it must be on the pull request's branch
// on GitHub after a fetch. That commit, not the branch's newest, is recorded: a commit an editor pushed since stays
// someone else's for the next update. a4e.yaml is written as submit writes it (updateWork). Returns the record.
export async function recordPullRequest({ workDir, platformDir, number, exec = defaultExec, deployment, pluginDir = PLUGIN_DIR }) {
  if (!Number.isInteger(number) || number < 1) throw new SubmitError("the pull request number must be a whole number from 1");
  const dir = resolve(workDir);
  const id = readWork(dir).contribution;
  const not = (what) => new SubmitRefusal(`not recorded: ${what} (nothing was recorded)`);
  const deployed = deploymentOrLoaded(deployment, { pluginDir });
  const git = guardedGit(exec, platformDir);
  const origin = await step("reading the clone's origin", () => checkOrigin({ git, platformDir, deployment: deployed }));
  const out = await gh({ exec, platformDir, origin }, ["pr", "view", String(number), "--json", "state,headRefName,url,isCrossRepository", ...repoArgs(origin)],
    `could not read pull request #${number}; check gh auth status, then try again (nothing was recorded)`);
  let found;
  try {
    found = JSON.parse(out);
  } catch {
    found = null;
  }
  if (typeof found?.url !== "string" || !new RegExp(`^https://[^/\\s]+/[^/\\s]+/[^/\\s]+/pull/${number}$`).test(found.url)) {
    throw not(`gh pr view gave no pull request address for #${number}`);
  }
  if (!PR_STATES.includes(found.state)) throw not(`gh pr view gave no state this command knows for #${number}`);
  if (found.state !== "OPEN") throw not(`pull request #${number} is ${found.state.toLowerCase()}, so a later submit could not update it; a4e submit revises the contribution or opens a new pull request`);
  if (found.isCrossRepository !== false) throw not(`pull request #${number} is from a fork, or gh did not say it is not; forks are not supported in this version`);
  const branch = String(found.headRefName ?? "");
  if (branch !== `contribute/${id}` && /^revise\/([a-z0-9]+(?:-[a-z0-9]+)*)-[1-9][0-9]*$/.exec(branch)?.[1] !== id) {
    throw not(`pull request #${number} is on the branch ${quoteName(branch)}, not contribute/${id} or revise/${id}-<n>, the branches a submission of this work folder makes`);
  }
  if (!await refExists(git, `refs/heads/${branch}`)) {
    throw not(`the platform clone has no branch ${branch}, so there is no commit of a submission to record; record only a pull request opened for a submission made from this platform clone`);
  }
  const commit = (await step(`reading ${branch}`, () => git(["rev-parse", "--verify", `refs/heads/${branch}^{commit}`]))).trim();
  const tracking = `refs/remotes/origin/${branch}`;
  await step(`git fetch origin ${branch} failed (nothing was recorded)`, () => git.transfer(["fetch", "--no-recurse-submodules", "origin", `+refs/heads/${branch}:${tracking}`]));
  let onBranch = false;
  try {
    await git(["merge-base", "--is-ancestor", commit, tracking]);
    onBranch = true;
  } catch {
    onBranch = false;
  }
  if (!onBranch) {
    throw not(`the branch ${branch} on the platform repository does not hold the commit your submission pushed (${commit.slice(0, 7)}); ask an editor on pull request #${number} what happened`);
  }
  const pullRequest = { number, url: found.url, branch, head_commit: commit };
  updateWork(dir, { pull_request: pullRequest });
  return pullRequest;
}

// status: the CI result of the pull request a4e.yaml records. { state, pull_request, failed }: state is merged,
// closed, pending (a check still runs, or none has reported), failed, waiting (every check passed and CI's comment
// says it waits for an editor or the owner) or passed; failed lists, when state is failed, each item of CI's latest
// report comment (parseCiReport, without its heading), or each failed check when there is no report yet. CI's comment
// is the latest marker comment whose author is the deployment's ci_login (fix wave F2): anyone can post a comment that
// starts with the marker, and one by another author is ignored, as if CI had not commented. It is still text on the
// pull request: callers print it through the safety lists and treat it as data.
export async function status({ workDir, platformDir, exec = defaultExec, deployment, pluginDir = PLUGIN_DIR }) {
  const pr = readWork(resolve(workDir)).pull_request;
  if (!pr) throw new SubmitRefusal("this work folder records no pull request; submit it first with a4e submit, then ask for its status");
  const deployed = deploymentOrLoaded(deployment, { pluginDir });
  const ctx = { exec, platformDir, origin: { repo: deployed?.platform_repo ?? null, host: platformHost(deployed) } };
  const out = await gh(ctx, ["pr", "view", String(pr.number), "--json", "state,comments", ...repoArgs(ctx.origin)], `could not read pull request #${pr.number}; check gh auth status, then try again`);
  let view;
  try {
    view = JSON.parse(out);
  } catch {
    throw new SubmitError(`gh pr view printed no answer this command can read for pull request #${pr.number}`);
  }
  const result = (state, failed = []) => ({ state, pull_request: pr.url, failed });
  if (view?.state === "MERGED") return result("merged");
  if (view?.state === "CLOSED") return result("closed");
  const list = (await checksOf(ctx, pr.number)).filter((c) => c && typeof c.name === "string");
  const ci = ciLoginOf(deployed).toLowerCase();
  const reports = (Array.isArray(view?.comments) ? view.comments : [])
    .filter((c) => typeof c?.author?.login === "string" && c.author.login.toLowerCase() === ci)
    .map((c) => String(c.body ?? "").replace(/\r\n/g, "\n"))
    .filter((b) => b.startsWith(CI_REPORT_MARKER));
  const latest = reports.at(-1) ?? "";
  const failedChecks = list.filter((c) => FAILING.has(String(c.state).toUpperCase()));
  if (failedChecks.length) {
    const items = parseCiReport(latest).map(({ heading, ...rest }) => rest);
    return result("failed", items.length ? items
      : failedChecks.map((c) => ({ job: c.name, message: `the check ended with ${String(c.state).toUpperCase()}`, fix: "read the check's log on the pull request" })));
  }
  if (list.length === 0 || list.some((c) => !PASSING.has(String(c.state).toUpperCase()))) return result("pending");
  return result(WAITING_HEADING.test(latest) ? "waiting" : "passed");
}
