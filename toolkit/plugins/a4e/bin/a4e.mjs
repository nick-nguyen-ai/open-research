#!/usr/bin/env node
// The a4e command: check, fingerprint, scan and safely show files, list a folder's history, decide what the history
// establishes about a result's code version, create, snapshot and restore work folders, run and record a command
// (run), record past runs, check a
// draft's references, prepare and finish reviews, and decide whether a Write revision is kept, using only what ships
// in the plugin, open or update a pull request for a work folder (submit), read its CI result (status), import a
// published contribution into a work folder (work import), and fetch one outside source for the Read skill (fetch).
// Only refs, submit, status, work import and fetch use the network.
// Exit codes: 0 clean, 1 findings or hits, 2 usage or configuration error (as the validator). refs is an exception:
// it exits 0 whatever statuses it records, and 1 only for a safety scan hit. run is another: it exits 0 when the
// record is written, whatever the command's exit code (the record holds it).
import { closeSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ConfigError, HandleError, checkPlatform, defaultExec, deploymentOrLoaded, evalFetch, findHandle, loadChecks, loadPluginStandard, platformDir, readConfig, writeConfig
} from "../lib/config.mjs";
import { isTextContent } from "../lib/bytes.mjs";
import { ARXIV_HOST, FETCH_DIR, FETCH_MAX_BYTES, FetchError, fetchSource, isAllowedHostName } from "../lib/fetch.mjs";
import { CopyRefusal, CopyUsageError, copyCode } from "../lib/code-copy.mjs";
import { CHECKED_LIMIT, CodeVersionError, decideCodeVersion } from "../lib/code-version.mjs";
import { guardedGit, isOwnershipRefusal, quoteName } from "../lib/git.mjs";
import { RecordError, SafetyError, recordAfterTheFact, refuseFlaggedRunId } from "../lib/record.mjs";
import { MAX_REDIRECTS, REFERENCES, RefsError, TIMEOUT_MS, resolveReferences } from "../lib/refs.mjs";
import { ROLES, discardRun, finishRun, runAndRecord, runExec } from "../lib/run.mjs";
import { MAX_OUTPUT_BYTES, SessionError, cleanSessions, finish, prepare } from "../lib/session.mjs";
import { SubmitError, planSubmit, recordPullRequest, scanSubmission, status as prStatus, submit as submitWork } from "../lib/submit.mjs";
import { WorkError, importPublished, initWork, readWork, shown } from "../lib/work.mjs";
import {
  WriteError, WriteRefusal, bindRecord, checkSavePath, evaluationFromEvaluator, evaluationFromFindings, keepRevision, mustPassIds, readEvaluation,
  readSnapshot, ready, restoreWork, saveEvaluation, snapshotWork, contentOf, sameDraft, unreadable, HELD_OPEN
} from "../lib/write.mjs";

const PLUGIN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const HELP = `a4e - check, fingerprint, scan and safely show files, keep work folders, run and record runs, check references,
prepare and finish reviews, submit a work folder as a pull request and read its CI result, and fetch an outside source
(no network needed, except refs, submit, status, work import and fetch)

usage:
  a4e check <dir> [--json]        run the plugin's checks on one contribution folder
  a4e show <file> [--numbered] [--head <n> | --lines <from>-<to>]
                                  print a file after the safety scan of the whole file; refuses a
                                  file the scan flags, and a text file over 256 KB unless --head
                                  or --lines is given; --numbered prefixes each line with its
                                  number, --head prints the first n lines (1 to 2000), --lines
                                  prints lines from to to (at most 2000) with their numbers
  a4e fingerprint <dir>           print the content fingerprint of a contribution folder
  a4e scan <path...>              run the safety scan on files or folders; prints kind and line only
                                  for each hit (exit 1), or one line counting the files scanned
                                  when nothing is found (exit 0); images are not read, and the
                                  line counts them apart
  a4e history <dir|file> [--max <n>]
                                  the commits that touched a folder (or one file), newest first
                                  (default 50, at most 500): hash, date, subject and changed files,
                                  then the files not committed (!! marks one git ignores), then
                                  filtered files (Git LFS) whose state it cannot know; runs nothing
                                  the project's git settings name; no content, no author; a line
                                  the safety scan flags is withheld; exit 0, also outside a
                                  repository
  a4e code-version --result <file> --code <file> [--code <file>]...
                                  whether the history establishes which commit of the code produced
                                  a result file (--code for each script, configuration or prompt file
                                  the run used, also one deleted since): prints 'inferred from the
                                  history (not observed): "<commit>"', the result's commit in quotes
                                  as a run input needs it, then a "checked: ..." line saying what was
                                  checked and what was not (a file moved in with edits from a file
                                  deleted earlier, a copy edited so much that git no longer sees the
                                  resemblance, code brought in from outside the repository), or
                                  "not established: <reason>"; then "older than the current code:
                                  ..." for each code file changed after the result's commit; a name
                                  the safety scan flags is withheld; needs git 2.31 or later (an
                                  older git gives "not established"); exit 0 for either answer, 2
                                  for a folder, a file outside the result's repository, or a
                                  missing file no commit holds
  a4e work init <project-dir> --id <id> --type <type> [--paper-kind <kind>]
                                  create the work folder <project-dir>/.a4e/work/<id>/ with a4e.yaml,
                                  evidence/ and figures/, and add .a4e/ to the project's .gitignore
                                  in a git repository; prints the folder, then on stderr one
                                  "a4e: note:" line saying whether it added .a4e/ to .gitignore,
                                  found it there or found no repository; an id whose folder
                                  exists, or a type the standard does not have, exits 1
  a4e work import <project-dir> --id <id>
                                  create the work folder <project-dir>/.a4e/work/<id>/ from the
                                  contribution published on main, to revise it: fetches main in the
                                  configured platform clone (origin checked as submit does) and
                                  copies the published folder from git's objects, every scorecard
                                  included, with a new a4e.yaml (the type from index.md, the run ids
                                  of evidence/runs/, no pull request); the clone's working tree is
                                  not touched; prints the folder, then on stderr how many files came
                                  from which main commit and the .gitignore note; every published file
                                  is safety-scanned first; an id not on main, a scan finding (path,
                                  kind and line, never the text), a folder that exists or a link on
                                  the way exits 1, with nothing written
  a4e work snapshot <work-dir> --to <folder>
                                  copy the draft files (index.md, evidence/claims.yaml,
                                  evidence/references.yaml), byte for byte, to a new folder
                                  outside the work folder, with a manifest naming the work
                                  folder and every file's hash; the snapshot is bound to those
                                  files, so runs, results or figures added later do not change it
  a4e work restore <work-dir> --from <folder>
                                  put a snapshot's draft files back byte for byte (a draft file
                                  the snapshot lacks is removed); nothing else in the folder is
                                  touched, so runs, results and figures added since stay; the
                                  restored folder is built beside it and swapped in, so a failure
                                  leaves it as it was; names each reference the restore removes;
                                  a snapshot of another work folder exits 1
  a4e work copy-code <work-dir> <file>...
                                  copy each file a run used, byte for byte, to the work folder's
                                  evidence/code/<its path in the project> (the project is the folder
                                  holding .a4e): each named one by one, scanned first; a file
                                  evidence/code/ holds already, byte for byte, is not copied again,
                                  and one it holds with other bytes is replaced (no run record names
                                  those files: each run keeps its own copies); prints one line per
                                  file; exit 1, and nothing copied, for a scan finding (the kind and
                                  line, never the text), the home folder's path, a file under .a4e/,
                                  .claude/, .harness/, a4e-clean-runs/ or an environment, .gitignore
                                  or .gitattributes, a credential or settings file by name, a file
                                  that is not text or over 5 MB, or a write that fails (what was
                                  written is undone); 2 for a folder, a missing file or one outside
                                  the project
  a4e run --work-dir <dir> --role <baseline|treatment|other> [--id <id>] [--input <file>]
          [--setup <command> --env-path <path> [--lock <file>]] [--tool <name>=<version>]...
          --watch <path>... -- <command>
                                  run the command (no shell; its input and output are the
                                  terminal's) in the current folder and write a live run record,
                                  evidence/runs/<id>.yaml: the command, the code version (git
                                  origin, else the project folder's name, and HEAD) and the code
                                  state read before the run (a dirty tree's git diff HEAD saved as
                                  evidence/runs/<id>.patch; each untracked file listed with its hash
                                  and copied to evidence/code/untracked/<id>/, every one, even one
                                  byte for byte the work folder's evidence/code/ copy; left out, the
                                  tree still clean: the watch paths, the environment, .a4e/,
                                  .claude/, .harness/ and git-ignored files; left out, the tree
                                  dirty, the files counted as untracked_elsewhere: other
                                  a4e-clean-runs/ folders, a fresh folder's evidence/code/untracked/,
                                  .gitignore and .gitattributes, and, in a clean run (one run in
                                  a4e-clean-runs/<work id>/<run id>/), every untracked file outside
                                  that folder; a credential or settings file by name (.env*,
                                  *.pem, id_rsa and its kin, credentials, settings.local.json),
                                  changed or untracked, a patch or untracked file that fails the
                                  safety scan, a file that is not text (unless byte for byte the
                                  work folder's evidence/code/ file at its path), or more than 5 MB
                                  makes the code unrebuildable: the record says why, by count where
                                  it is a kind of file, and none of the code is saved), the runtime,
                                  the platform (the OS and its release), the environment (--setup
                                  and --env-path, with the lock file --lock names, else the first in
                                  the folder: package-lock.json, uv.lock, poetry.lock,
                                  requirements.txt, then npm, pnpm, yarn, pylock and conda ones,
                                  else lockfile: none), the start and end times, the exit code and
                                  the outputs: the files under the --watch paths (inside the
                                  project, the folder holding .a4e) that the command wrote, copied
                                  to evidence/results/<id>/ under their path in the project;
                                  supplied fields come from --input (default a4e-run.yaml, schema:
                                  a4e/run-input@1) and each --tool, as given; the id defaults to
                                  <role>-<NN>; files changed outside the watch paths (not
                                  git-ignored, not in the environment) are listed, never copied; the
                                  paths it records are relative to the project (the patch and
                                  untracked files to the repository's top); --work-dir is required;
                                  the id, run input, tools, command and watch paths are checked
                                  before the command runs (the path of your home folder in the
                                  command, the setup command, a tool or a run input value refuses
                                  the run, exit 1), and
                                  a note (no run input, no lock file, code that will not be
                                  rebuildable) is printed before it starts;
                                  exit 0 when the record is written, whatever the command's exit
                                  code: the line "recorded run ...: the command exited with code
                                  <n>" and observed.exit_code in the record say how the command
                                  ended, so a script reads those, not a4e's own exit status; 1 for
                                  a run id already used (also by another run that finished first:
                                  its outputs stay where the command wrote them), a scan hit (an
                                  output holding the home folder's path is one), an output over 5 MB
                                  or a data file over 200 KB not declared synthetic (nothing is
                                  copied: the run is left pending in the work folder's
                                  .pending/<id>.json for a4e run finish), or a command that exits
                                  0 having written nothing (nothing is copied); 2 for a bad option
                                  or run input, or a command that cannot be started
  a4e run finish --work-dir <dir> <id> --summary <large file>=<summary file>... --method <text>
                                  record the run a4e run left pending because an output was too
                                  large: each summary (a file inside the work folder) is scanned
                                  and copied as an output beside where its original would have
                                  been, with derived_from naming the original's path, hash and
                                  size and --method; the original is never copied; finish is the
                                  sub-verb only right after run (a command named finish goes after
                                  --); 1 for a scan hit, a summary too large or an output changed
                                  since the run; 2 for a bad option, no --method, an id with no
                                  pending run, a summary outside the work folder or under its
                                  evidence/, or a pending file that names a path outside the project
  a4e run discard --work-dir <dir> <id>
                                  drop the run a4e run left pending: remove its
                                  .pending/<id>.json and nothing else; discard is the sub-verb only
                                  right after run; 1 for an id the scan flags or a write lock
                                  another a4e command holds; 2 for a bad option or an id with no
                                  pending run
  a4e record --work-dir <dir> --id <run-id> --from <input.yaml> [--output <path>[=<name>]...]
             [--derived-from <summary>=<original> --method <text>]
                                  record a run done before the plugin was used: copies each output
                                  to evidence/results/<run-id>/ and writes evidence/runs/<run-id>.yaml
                                  (recorded: after-the-fact) with the input file's fields as given;
                                  --work-dir is required; every output and the input file pass
                                  the safety scan before anything is written; a run id already
                                  used, a scan hit (the home folder's path in an input field or
                                  --method is one), an output over 5 MB, or a data file over
                                  200 KB not declared synthetic exits 1 and nothing is copied
                                  (record a summary instead with --derived-from and --method);
                                  a bad option, input file or output name exits 2
  a4e refs <dir> [--key <key>]    check each reference in <dir>/evidence/references.yaml (with
                                  --key, only the one with that key; the others are left as they
                                  are, and the last line counts that one only) and record the result under checked: a DOI at
                                  api.crossref.org (then api.datacite.org when Crossref has no
                                  record), an arXiv id at
                                  export.arxiv.org, a URL by GET; only https hosts listed in
                                  deployment.json reference_hosts are contacted, redirects too;
                                  sends only the identifier or the address, no cookie, credential
                                  or personal detail; prints one line per reference (resolved,
                                  not-found, inaccessible or unchecked, and the metadata outcome)
                                  and a last line counting each; exits 0 whatever statuses it
                                  records (check C-S5 is the gate: not-found and mismatch fail
                                  it), 1 only for a safety scan hit in the file (nothing is
                                  sent), 2 for a usage or configuration error
  a4e submit <work-dir> [--dry-run] [--handle <login>]
                                  submit a work folder from the configured platform clone, by one of
                                  three operations: with a pull request recorded in a4e.yaml, gh pr
                                  view asks its state: open updates it, merged or closed revises the
                                  contribution when it is on main and creates it otherwise; with none,
                                  an id on main is revised and any other created. create: branch
                                  contribute/<id> from fresh main, gh pr create. revise: branch
                                  revise/<id>-<n> (the next n free) from fresh main, only when every
                                  scorecard on main is in the work folder byte for byte and the folder
                                  adds a round; a new pull request. update: a new commit on the
                                  recorded branch, only when every commit pushed since the last
                                  submission touches nothing but the contribution's
                                  reviews/independent/ or its rulings under content/records/rulings/
                                  (kept), pushed without force; head_commit recorded. Every operation:
                                  safety scan of every submitted file (scorecards included), push
                                  access, clean clone, fetch main, copy the files (never a4e.yaml)
                                  into content/contributions/<id>/, checks and fingerprint on the
                                  copy, commit, push, the clone switched back; runs no git hook;
                                  pushes only the one branch, no tag, and only to an origin that
                                  names platform_repo on platform_host; --dry-run prints the plan as
                                  JSON, changes nothing and makes no network call: it reads the clone
                                  locally (git rev-parse, remote get-url and ls-tree of origin/main
                                  as last fetched) and git config a4e.handle, never the signed-in gh
                                  user (handle null: found when submitting; handle_from says where
                                  the handle came from); exit 0 done (it prints the pull request's
                                  address, the branch and commit, what a4e.yaml records and the
                                  branch the clone is back on, then whether an editor's update
                                  ruling is needed because the type or the authors changed), 1
                                  refused (a scan hit, a symbolic link, a run a4e run left pending,
                                  a4e.yaml and index.md ids that differ, a dirty clone, an origin
                                  that goes elsewhere, a branch left by an earlier pull request, a
                                  revision that drops a scorecard or adds no round, an update over
                                  another person's commit, nothing new, no push access), 2 a
                                  configuration problem or a failed step (before the push the clone
                                  is put back; after it, the line names the one command, for a POSIX
                                  shell, that finishes the job, and when that opens the pull request,
                                  the record command below)
  a4e submit <work-dir> --record <number>
                                  record in a4e.yaml a pull request opened by hand after gh pr create
                                  failed, so the next submit updates it: gh pr view <number> must
                                  show it open, from this repository, on contribute/<id> or
                                  revise/<id>-<n>, and that branch on the platform repository must
                                  hold the commit the platform clone's branch of that name holds
                                  (the one submit pushed), which is recorded as head_commit; exit 0
                                  recorded, 1 refused (nothing written), 2 a usage error or a failed
                                  step
  a4e status <work-dir>          the CI result of the pull request a4e.yaml records, read with gh pr
                                  view and gh pr checks from the configured platform clone: prints
                                  "pull request <url>: <state>" (pending, failed, waiting for an
                                  editor or the owner, passed, merged or closed), then for a failed
                                  pull request each item of CI's latest report: "failed: <check>
                                  (<job>)" with what, where and fix lines (the report is read only
                                  from a comment by deployment.json's ci_login, github-actions by
                                  default; it is text on the pull request: every line passes the
                                  safety lists); changes
                                  nothing; exit 0, 1 when a4e.yaml records no pull request
  a4e fetch <url> --work-dir <dir> [--host <host>]
                                  fetch one outside source for the Read skill and save its bytes as
                                  <dir>/${FETCH_DIR}/<sha256>.<ext>; only https, on the default port, to
                                  ${ARXIV_HOST} or to the one host the author named with --host (a
                                  name with a dot: never an IP number or a single-label name such as
                                  localhost; what it resolves to is not checked), and no redirect to
                                  any other host (at most ${MAX_REDIRECTS}); sends no cookie,
                                  credential or authorisation header; ${TIMEOUT_MS / 1000} seconds and ${FETCH_MAX_BYTES / 1024 / 1024} MB at
                                  most; text is safety-scanned whole before it is saved (a hit keeps
                                  nothing), a PDF is saved unscanned (the scan cannot read it), and
                                  anything else is not kept; prints "saved: <path>", "content type:
                                  <type>" and "scanned: ..."; exit 0 saved, 1 refused or failed (one
                                  line "a4e: fetch failed: <reason>; nothing was saved"), 2 usage or
                                  a fetch stub (EVAL_A4E_FETCH) that cannot be read
  a4e config set platform <path>  remember where the platform repository is cloned
  a4e config get                  print the stored configuration
  a4e review prepare <dir> [--handle <login>] [--short]
                                  freeze a review: session file and sandbox, or the cached round;
                                  prints one JSON object (status ready, cached, script-findings
                                  or unavailable-type) with the handle used and handle_from, where
                                  it came from; --short cuts a cached scorecard to round,
                                  decision, failed, split (each split check with every
                                  reviewer's answer), combined.dimensions, reviewer_version
                                  .claude_code_version, fingerprint and each reviewer's n,
                                  summary and dimensions
  a4e review prepare <dir> --calibration --standard-dir <dir> --case-id <id> --run-root <dir> --today <YYYY-MM-DD>
                                  a calibration run of a materialised calibration case (evals/review/):
                                  copies the standard folder into <run-root>/<standard hash prefix
                                  12>/<session id>/standard/ and reviews the case against that copy
                                  only, run by the handle calibration, never from the cache; --today
                                  is the case's as_of date, which the script checks use as today;
                                  the run root must exist outside the case, the standard folder and
                                  any content/ tree. review finish then writes scorecard.json, with
                                  "calibration": true, in <run-root>/<hash prefix>/<session id>/<case
                                  id>/ and nothing in the case; such a scorecard fails the scorecard
                                  schema, so it can never be published
  a4e evaluate prepare <dir> [--handle <login>] [--save <file>]
                                  the same for the Write skill's Evaluator (no round, no cache);
                                  --save writes the round's evaluation record to a new file
                                  outside the folder when the status is script-findings; --save
                                  is refused (exit 2, before prepare runs) when the folder cannot
                                  be fingerprinted or the draft names no type (in its frontmatter
                                  or a4e.yaml), and (exit 2, after prepare ran, nothing saved)
                                  when the folder changed while prepare ran; a file that cannot
                                  be read or written (held open by another program) exits 2 with
                                  its error code
  a4e review finish --session <id> --output <file> [--output <file>...] [--short]
                                  check the reviewers' outputs (one --output file per reviewer,
                                  in reviewer order) and write reviews/round-NN.json; prints one
                                  JSON object { mode, scorecard, file }; --short prints the
                                  scorecard cut as for prepare (the round file stays whole); a
                                  calibration session gives mode calibration and writes only its
                                  run folder's scorecard.json. An output is one JSON object; the
                                  one exception is a lead-in with no "{" before exactly one object
                                  that runs to the end, which is dropped (the file is unchanged)
                                  and named in lead_ins_dropped: [{ output, characters }]
  a4e evaluate finish --session <id> --output <file> [--save <file>]
                                  the same for the Evaluator: prints { mode, findings } with
                                  findings.ready, and lead_ins_dropped as for review finish;
                                  writes nothing in the contribution; --save writes the round's
                                  evaluation record to a new file outside the contribution and
                                  the sandbox
  a4e revision --work-dir <dir> --after <file> [--before <file> --snapshot <folder>]
                                  read evaluation records saved with --save: with --before, say
                                  whether the revision is kept ("keep: ..." or "discard: ...");
                                  on discard, restore the draft files from --snapshot (the
                                  snapshot that holds the draft --before evaluated); every answer
                                  says which draft stands ("the draft that stands is ..."); then
                                  whether the draft is ready ("ready" or "not ready" and one
                                  "missing: ..." line per item). When files outside the draft
                                  differ between --before and --after, it prints "evidence changed
                                  since the kept round: ...", the draft that stands and one
                                  "next: ..." line instead, and touches nothing. Each record must
                                  name this work folder, its type and the plugin's standard
                                  (version and hash), --after must be of the folder as it is
                                  now (its fingerprint), and an Evaluator record must answer
                                  every reviewer check that applies. This ties a record to a
                                  draft and a standard; it cannot prove an Evaluator wrote the
                                  answers. Exit 0 for any answer, 1 for a value the safety scan
                                  flags or a snapshot of another work folder, 2 for a usage
                                  error, a record that is not of this draft and standard, or a
                                  discard whose restore could not run (the line starts with the
                                  decision; the revision is still in the folder)
  a4e review sessions --clean     remove sessions older than 24 hours with their sandboxes;
                                  prints how many were removed
  a4e --help                      print this help (also a4e <command> --help)

--handle defaults to git config a4e.handle, then the signed-in gh user. A path or key given to a command
that writes (--save, --after, --before, --snapshot, --to, --from, --key, --work-dir) is safety-scanned
before use: a hit exits 1 and names only what was found.
exit codes: 0 clean (prepare: ready or cached; finish: decision pass, or ready), 1 findings or hits
(prepare: script-findings or unavailable-type; finish: decision fail, or not ready), 2 usage,
configuration, session or reviewer output error; a rejected reviewer output's line starts
"a4e: reviewer output rejected (session kept):" and the session can be finished again
`;

class UsageError extends Error {}

const IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" };
const extensionOf = (path) => (/\.[^./\\]+$/.exec(path)?.[0] ?? "").toLowerCase();

function stat(path) {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}

// Splits arguments into positionals, the allowed flags and the allowed options that take a value
// (`--name value` or `--name=value`); "--" ends the options, so a path may start with "-". An option in
// `repeated` may be given more than once and its value is the list of values in order; any other valued
// option given twice is a usage error.
function parseArgs(args, allowed = [], valued = [], repeated = []) {
  const positionals = [];
  const flags = new Set();
  const values = {};
  let options = true;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const [name, inline] = arg.startsWith("--") && arg.includes("=") ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg, undefined];
    if (!options || arg === "-" || !arg.startsWith("-")) positionals.push(arg);
    else if (arg === "--") options = false;
    else if (valued.includes(name) || repeated.includes(name)) {
      const value = inline ?? args[++i];
      if (value === undefined || value === "") throw new UsageError(`${name} needs a value`);
      if (repeated.includes(name)) values[name] = [...(values[name] ?? []), value];
      else if (Object.hasOwn(values, name)) throw new UsageError(`${name} is given more than once`);
      else values[name] = value;
    } else if (inline === undefined && allowed.includes(arg)) flags.add(arg);
    else throw new UsageError(`unknown option ${arg}`);
  }
  return { positionals, flags, values };
}

function folderArg(command, positionals) {
  if (positionals.length !== 1) throw new UsageError(`a4e ${command} takes one folder: a4e ${command} <dir>`);
  const path = resolve(positionals[0]);
  if (!stat(path)?.isDirectory()) throw new UsageError(`${positionals[0]}: ${path} is not a folder`);
  return path;
}

// A file the system will not let the command open (another program holding it open: EBUSY, or EPERM and EACCES on
// Windows) is told by its code and the next step, exit 2. The checks would otherwise report it as a finding in that
// file ("frontmatter parse failed"), and the fingerprint as a raw message, both quoting the full path. Every file of
// the folder is opened for reading once before the command reads it; links are not followed.
const HELD_CODES = ["EBUSY", "EPERM", "EACCES"];
const heldFile = (command, err) => new UsageError(`${command}: a file in the folder could not be read (${err.code}); ${HELD_OPEN}`);
function refuseHeldFiles(command, dir) {
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        try {
          closeSync(openSync(path, "r"));
        } catch (err) {
          if (HELD_CODES.includes(err?.code)) throw heldFile(command, err);
        }
      }
    }
  };
  walk(dir);
}

// The plugin's own standard decides everything, including a type it does not have: the bundle's schema rule
// reports that exactly as CI does.
async function check(args, { stdout, stderr }, checks) {
  const { positionals, flags } = parseArgs(args, ["--json"]);
  const dir = folderArg("check", positionals);
  refuseHeldFiles("check", dir);
  const argv = ["--contribution", dir, "--standard", join(PLUGIN_DIR, "standard"), ...(flags.has("--json") ? ["--json"] : [])];
  return checks.main(argv, { stdout, stderr });
}

// A whole number from `min` to `max`, or a usage error naming the option.
function boundedInteger(option, value, min, max) {
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
    throw new UsageError(`${option} takes a whole number from ${min} to ${max}`);
  }
  return Number(value);
}

export const SHOW_MAX_BYTES = 256 * 1024;
export const SHOW_MAX_HEAD = 2000;

// The lines of a text, without their line endings; a final newline does not start another line. The scan counts
// lines the same way, so a number printed by --numbered is the line a scan hit names.
const linesOf = (text) => (text === "" ? [] : text.replace(/\r?\n$/, "").split(/\r?\n/));

// The line range of --lines <from>-<to>: whole numbers, from at least 1, to not before from, at most SHOW_MAX_HEAD lines.
function lineRange(value) {
  const match = /^(\d+)-(\d+)$/.exec(value);
  const [from, to] = match ? [Number(match[1]), Number(match[2])] : [0, 0];
  if (from < 1 || to < from || to - from + 1 > SHOW_MAX_HEAD) {
    throw new UsageError(`--lines takes <from>-<to>, two whole numbers from 1 with to not before from, at most ${SHOW_MAX_HEAD} lines (for example --lines 801-1000)`);
  }
  return { from, to };
}

// show <file> [--numbered] [--head <n> | --lines <from>-<to>]: the safety scan runs over the whole file before anything
// is printed, whatever --head or --lines asks for. A text file over SHOW_MAX_BYTES is printed only in part, with --head
// or --lines; --lines always prints each line's number, so a part of a long file can be read with true locators.
async function show(args, { stdout, stderr }, checks) {
  const { positionals, flags, values } = parseArgs(args, ["--numbered"], ["--head", "--lines"]);
  if (positionals.length !== 1) throw new UsageError("a4e show takes one file: a4e show <file> [--numbered] [--head <n> | --lines <from>-<to>]");
  if (values["--head"] !== undefined && values["--lines"] !== undefined) throw new UsageError("give --head or --lines, not both");
  const head = values["--head"] === undefined ? undefined : boundedInteger("--head", values["--head"], 1, SHOW_MAX_HEAD);
  const range = values["--lines"] === undefined ? undefined : lineRange(values["--lines"]);
  const name = positionals[0];
  const file = resolve(name);
  const info = stat(file);
  if (!info?.isFile()) throw new UsageError(`${name}: ${file} is not a file`);
  let results;
  try {
    results = checks.scanFiles(dirname(file), [basename(file)]);
  } catch (err) {
    throw new UsageError(err.message);
  }
  // Only the kind and the line of a hit are ever printed, never a part of what matched.
  const hits = results.filter((r) => r.kind !== "unscanned-binary");
  if (hits.length) {
    for (const h of hits) stderr.write(`${name}: not shown, safety scan found ${h.kind} on line ${h.line}\n`);
    return 1;
  }
  const bytes = readFileSync(file);
  const image = results.some((r) => r.kind === "unscanned-binary");
  if (image || !isTextContent(bytes)) {
    stdout.write(`${name}: ${image ? (IMAGE_TYPES[extensionOf(file)] ?? "image") : "binary data"}, ${info.size} bytes, content not shown\n`);
    return 0;
  }
  const text = bytes.toString("utf8");
  if (range !== undefined) {
    const lines = linesOf(text);
    if (range.from > lines.length) throw new UsageError(`${name} has ${lines.length} line${lines.length === 1 ? "" : "s"}, so --lines ${values["--lines"]} starts after its end`);
    stdout.write(lines.slice(range.from - 1, range.to).map((line, i) => `${String(range.from + i).padStart(6)}\t${line}\n`).join(""));
    return 0;
  }
  if (head === undefined && bytes.length > SHOW_MAX_BYTES) {
    stderr.write(`${name}: not shown, ${bytes.length} bytes and ${linesOf(text).length} lines is over the 256 KB limit; print the first lines with --head <n> (at most ${SHOW_MAX_HEAD}), or a part with --lines <from>-<to>\n`);
    return 1;
  }
  if (head === undefined && !flags.has("--numbered")) {
    stdout.write(text);
    return 0;
  }
  if (!flags.has("--numbered")) {
    // The first `head` lines with their own line endings.
    const parts = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    stdout.write(parts.slice(0, head).join(""));
    return 0;
  }
  const lines = linesOf(text).slice(0, head);
  stdout.write(lines.map((line, i) => `${String(i + 1).padStart(6)}\t${line}\n`).join(""));
  return 0;
}

export const HISTORY_DEFAULT = 50;
export const HISTORY_MAX = 500;
const COMMIT_MARK = "\x1e";

export { isOwnershipRefusal, quoteName };

export const FILTERED_HEADING = "state not known (stored through a filter such as Git LFS, which this command does not run):";

// The lines for the folder's uncommitted files, from status -z (names unquoted, so odd names parse safely).
// history switches filters off, so for a tracked file under a filter driver git compares the working copy as it
// is with the stored, filtered form: such a file shows as changed whenever git hashes it again, which happens right
// after a clone or checkout (racily clean entries) or after its timestamps change, and history never refreshes the
// index to stop it. So a file whose only change is in the working copy (" M") and whose filter attribute names a
// configured driver is listed under FILTERED_HEADING instead. check-attr reads attributes and runs no filter; the
// names go on its standard input, so there is no limit on how many. A staged change or an untracked file is not
// committed whatever its filter, and stays in the plain list. So does a submodule: no filter applies to it, but
// check-attr cannot tell it from a file, so it is never asked about (porcelain v2 marks a submodule entry).
// Files git ignores are listed too, as "!!" (a folder that an ignore pattern matches is one entry, ending in "/"):
// an ignored file was never committed, so it is not clean.
async function uncommittedLines(git, prefix, drivers, pathspec = ".") {
  const fields = (await git(["status", "--porcelain=v2", "-z", "--untracked-files=all", "--ignored=matching", "--find-renames=100%", "--ignore-submodules=dirty", "--", pathspec])).split("\0");
  const entries = [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (field === "") continue;
    // v2 lines: "1 XY sub mH mI mW hH hI path" (changed), "2 XY sub mH mI mW hH hI Xscore path" with the old path
    // in the next field (renamed or copied), "u XY sub m1 m2 m3 mW h1 h2 h3 path" (unmerged), "? path"
    // (untracked). XY writes "." where v1 writes a space; `sub` starts with "S" for a submodule.
    const words = (n) => {
      const parts = field.split(" ");
      return [...parts.slice(0, n), parts.slice(n).join(" ")];
    };
    let entry;
    if (field[0] === "?") entry = { code: "??", path: field.slice(2) };
    else if (field[0] === "!") entry = { code: "!!", path: field.slice(2) };
    else if (field[0] === "1" || field[0] === "2" || field[0] === "u") {
      const parts = words({ 1: 8, 2: 9, u: 10 }[field[0]]);
      entry = { code: parts[1].replace(/\./g, " "), submodule: parts[2].startsWith("S"), path: parts.at(-1) };
      if (field[0] === "2") entry.from = fields[++i];
    } else continue;
    entries.push(entry);
  }
  // status prints paths from the repository's top level; check-attr reads them from the folder (inside `prefix`).
  const inFolder = (path) => (prefix === "" ? path : path.slice(prefix.length + 1));
  const candidates = entries.filter((e) => e.code === " M" && !e.submodule).map((e) => inFolder(e.path));
  const filtered = new Set();
  if (candidates.length > 0 && drivers.size > 0) {
    const out = (await git(["check-attr", "-z", "--stdin", "filter"], candidates.map((p) => `${p}\0`).join(""))).split("\0");
    // Triples: path, attribute, value. The value is a driver's name, or set, unset or unspecified.
    for (let i = 0; i + 2 < out.length; i += 3) if (drivers.has(out[i + 2])) filtered.add(out[i]);
  }
  const unknown = (e) => e.code === " M" && !e.submodule && filtered.has(inFolder(e.path));
  const plain = entries.filter((e) => !unknown(e));
  const lines = [plain.length ? "not committed:" : "not committed: none",
    ...plain.map((e) => `  ${e.code} ${e.from === undefined ? "" : `${quoteName(e.from)} -> `}${quoteName(e.path)}`)];
  const notKnown = entries.filter(unknown);
  if (notKnown.length > 0) lines.push(FILTERED_HEADING, ...notKnown.map((e) => `  ${quoteName(e.path)}`));
  return lines;
}

// history <dir|file> [--max <n>]: the commits that touched one folder, newest first, each with its short hash, date,
// subject and the files it changed with their status, then the folder's files that are not committed. Names,
// dates and subjects only: no file content, no diff, no author. Every line passes the safety scan first, and a
// line with a hit is replaced, so a key pasted into a commit subject or a file name is never printed. git runs
// with an argument array, never through a shell, and runs nothing the repository configures (guardedGit).
// Outside a repository, in one git does not trust, with no commits, or when git fails: one plain line, exit 0.
// Given one file, the same for that file alone: git runs in its folder and every call is limited to its name, taken
// literally (a name with * or ? in it is not a pattern).
async function history(args, { stdout }, checks, exec) {
  const { positionals, values } = parseArgs(args, [], ["--max"]);
  if (positionals.length !== 1) throw new UsageError("a4e history takes one folder or file: a4e history <dir|file> [--max <n>]");
  const given = resolve(positionals[0]);
  const info = stat(given);
  if (!info?.isDirectory() && !info?.isFile()) throw new UsageError(`${positionals[0]}: ${given} is not a folder or a file`);
  const dir = info.isFile() ? dirname(given) : given;
  const file = info.isFile() ? basename(given) : null;
  const pathspec = file === null ? "." : `:(literal)${file}`;
  const max = values["--max"] === undefined ? HISTORY_DEFAULT : boundedInteger("--max", values["--max"], 1, HISTORY_MAX);
  const label = positionals[0];
  const git = guardedGit(exec, dir);
  let top;
  try {
    top = (await git(["rev-parse", "--show-toplevel"])).trim();
  } catch (err) {
    stdout.write(err?.code === "ENOENT" ? `${label}: git is not installed, so there is no history\n`
      : isOwnershipRefusal(err?.stderr) ? `${label}: git refuses to read this repository because another user account owns it, so there is no history\n`
      : `${label}: not in a git repository, so there is no history\n`);
    return 0;
  }
  try {
    await git(["rev-parse", "--verify", "--quiet", "HEAD"]);
  } catch {
    stdout.write(`${label}: the repository has no commits yet\n`);
    return 0;
  }
  let prefix;
  let log;
  try {
    prefix = (await git(["rev-parse", "--show-prefix"])).trim().replace(/\/$/, "");
    log = await git(["log", `--max-count=${max + 1}`, "--no-show-signature", "-M100%", `--format=${COMMIT_MARK}%h %ad %s`, "--date=short", "--name-status", "--", pathspec]);
  } catch {
    stdout.write(`${label}: git could not read the repository's history, so there is no history\n`);
    return 0;
  }
  const commits = log.split(COMMIT_MARK).slice(1).map((block) => block.split("\n").filter((l) => l.trim() !== ""));
  let pendingLines;
  const drivers = await git.safeFilters();
  if (drivers === null) {
    pendingLines = ["not committed: not listed, because the repository's settings name a file filter that cannot be switched off safely"];
  } else {
    try {
      pendingLines = await uncommittedLines(git, prefix, drivers, pathspec);
    } catch {
      pendingLines = ["not committed: not listed, because git could not read the folder's files"];
    }
  }
  const folder = prefix === "" ? "." : prefix;
  const target = file === null ? folder : prefix === "" ? file : `${prefix}/${file}`;
  const lines = [`repository top level: ${top}`, `${file === null ? "folder" : "file"}: ${target}`, ""];
  if (commits.length === 0) lines.push(`no commit touches ${target}`, "");
  for (const [subject, ...files] of commits.slice(0, max)) {
    lines.push(subject, ...files.map((f) => `  ${f.replace(/\t/g, "  ")}`), "");
  }
  lines.push(...pendingLines);
  if (commits.length > max) lines.push(`showing the newest ${max} commit${max === 1 ? "" : "s"}; older commits exist (use --max, at most ${HISTORY_MAX})`);
  let withheld = 0;
  const hits = new Map();
  for (const h of checks.scanText(lines.join("\n"))) hits.set(h.line, [...(hits.get(h.line) ?? []), h.kind]);
  const out = lines.map((line, i) => {
    if (!hits.has(i + 1)) return line;
    withheld += 1;
    return `<line withheld: safety scan found ${hits.get(i + 1).join(" and ")}>`;
  });
  out.push(`withheld by the safety scan: ${withheld} line${withheld === 1 ? "" : "s"}`);
  stdout.write(`${out.join("\n")}\n`);
  return 0;
}

async function fingerprint(args, { stdout, stderr }, checks) {
  const dir = folderArg("fingerprint", parseArgs(args).positionals);
  refuseHeldFiles("fingerprint", dir);
  try {
    stdout.write(`${checks.fingerprint(dir)}\n`);
  } catch (err) {
    if (HELD_CODES.includes(err?.code)) throw heldFile("fingerprint", err);
    if (!(err instanceof checks.FingerprintError)) throw err;
    stderr.write(`${err.message}\n`);
    return 1;
  }
  return 0;
}

const SKIPPED_FOLDERS = new Set([".git", "node_modules"]);

async function scan(args, { stdout }, checks) {
  const { positionals } = parseArgs(args);
  if (positionals.length === 0) throw new UsageError("a4e scan takes at least one path: a4e scan <path...>");
  let hits = 0;
  let scanned = 0;
  let images = 0;
  for (const arg of positionals) {
    const path = resolve(arg);
    const info = stat(path);
    if (!info) throw new UsageError(`${arg}: ${path} does not exist`);
    const base = info.isDirectory() ? path : dirname(path);
    const names = info.isDirectory()
      ? checks.listFiles(path, { exclude: [...SKIPPED_FOLDERS] }).map((f) => f.path).filter((p) => !p.split("/").some((s) => SKIPPED_FOLDERS.has(s)))
      : [basename(path)];
    let results;
    try {
      results = checks.scanFiles(base, names);
    } catch (err) {
      throw new UsageError(err.message);
    }
    const unread = results.filter((r) => r.kind === "unscanned-binary").length;
    scanned += names.length - unread;
    images += unread;
    for (const r of results) {
      if (r.kind === "unscanned-binary") continue;
      hits += 1;
      stdout.write(`${info.isDirectory() ? join(arg, r.path) : arg}: ${r.kind} on line ${r.line}\n`);
    }
  }
  if (hits > 0) return 1;
  // Images are not read by the scan, so they are counted apart, never as scanned.
  const notRead = images === 0 ? "" : `; ${images} image${images === 1 ? "" : "s"} not read (the scan reads text only)`;
  stdout.write(`safety scan: nothing found in ${scanned} file${scanned === 1 ? "" : "s"}${notRead}\n`);
  return 0;
}

async function config(args, { stdout }, { home, exec }) {
  const [verb, key, value, ...rest] = parseArgs(args).positionals;
  if (verb === "get" && key === undefined) {
    const stored = await readConfig({ home });
    stdout.write(`platform: ${stored.platform ?? "(not set)"}\n`);
    return 0;
  }
  if (verb === "set" && key === "platform" && value !== undefined && rest.length === 0) {
    const path = resolve(value);
    await checkPlatform(path, exec);
    await writeConfig({ home }, { platform: path });
    stdout.write(`platform: ${path}\n`);
    return 0;
  }
  throw new UsageError("usage: a4e config set platform <path> | a4e config get");
}

// work init <project-dir> --id <id> --type <type> [--paper-kind <kind>]: prints the new work folder. A refusal of
// a well-formed request (the id exists, the type is not available) exits 1.
// The note work init prints on stderr after it made the folder, by what happened to the project's .gitignore entry.
export const GITIGNORE_NOTES = {
  added: "added .a4e/ to the project's .gitignore, so commits leave the work folders out",
  listed: ".a4e/ was already in the project's .gitignore, so it was not changed",
  "no-repository": "the project is not in a git repository, so no .gitignore entry was needed"
};

async function work(args, { stdout, stderr }, context) {
  const usage = "usage: a4e work init <project-dir> --id <id> --type <type> [--paper-kind <kind>] | a4e work import <project-dir> --id <id> | a4e work snapshot <work-dir> --to <folder> | a4e work restore <work-dir> --from <folder> | a4e work copy-code <work-dir> <file>...";
  const [verb, ...rest] = args;
  if (verb === "snapshot" || verb === "restore") return workCopy(verb, rest, { stdout, stderr }, usage);
  if (verb === "copy-code") return workCopyCode(rest, { stdout, stderr }, usage);
  if (verb === "import") return workImport(rest, { stdout, stderr }, usage, context);
  if (verb !== "init") throw new UsageError(usage);
  const { positionals, values } = parseArgs(rest, [], ["--id", "--type", "--paper-kind"]);
  if (positionals.length !== 1 || !values["--id"] || !values["--type"]) throw new UsageError(usage);
  const standard = await loadPluginStandard(PLUGIN_DIR);
  const checks = await loadChecks(PLUGIN_DIR);
  try {
    let gitignore = null;
    const dir = initWork({ projectDir: positionals[0], id: values["--id"], type: values["--type"], paperKind: values["--paper-kind"], standard, onGitignore: (state) => { gitignore = state; } });
    // The project folder is the person's own: a path the scan flags is still used, and printed withheld. Stdout stays
    // the one line callers read as the folder's path; what happened to the .gitignore entry is a note on stderr.
    stdout.write(`${withheldLines(dir, checks, standard.safety)}\n`);
    stderr.write(`a4e: note: ${GITIGNORE_NOTES[gitignore]}\n`);
    return 0;
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, standard.safety)}\n`);
    return 1;
  }
}

// work import <project-dir> --id <id>: the published folder of <id> on main, every scorecard included, as a new work
// folder (importPublished in lib/work.mjs), read from the configured platform clone after a fetch. Stdout is the
// folder's path, as work init's; stderr says what was read and what happened to the .gitignore entry.
async function workImport(rest, { stdout, stderr }, usage, { home, exec, deployment }) {
  const { positionals, values } = parseArgs(rest, [], ["--id"]);
  if (positionals.length !== 1 || !values["--id"]) throw new UsageError(usage);
  const standard = await loadPluginStandard(PLUGIN_DIR);
  const checks = await loadChecks(PLUGIN_DIR);
  try {
    const platform = await platformDir({ home, exec });
    let gitignore = null;
    let read = null;
    const dir = await importPublished({
      projectDir: positionals[0], platformDir: platform, id: values["--id"], exec, deployment, safety: standard.safety,
      onRead: (info) => { read = info; }, onGitignore: (state) => { gitignore = state; }
    });
    stdout.write(`${withheldLines(dir, checks, standard.safety)}\n`);
    stderr.write(`a4e: imported ${read.files} files from main (commit ${read.commit.slice(0, 7)}), every scorecard included\n`);
    stderr.write(`a4e: note: ${GITIGNORE_NOTES[gitignore]}\n`);
    return 0;
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, standard.safety)}\n`);
    return 1;
  }
}

// Refuses (exit 1, the kind only) any value the safety scan flags among [label, value] pairs, before any is used.
function refuseFlaggedValues(pairs, checks, safety) {
  const hits = [];
  for (const [label, value] of pairs) {
    if (value === undefined) continue;
    for (const kind of new Set(checks.scanText(String(value), safety).map((h) => h.kind))) hits.push(`  ${label}: ${kind}`);
  }
  if (hits.length) throw new WriteRefusal(`not done, the safety scan found:\n${hits.join("\n")}\nchoose a value without it; nothing was read or written`);
}

// The keys of a references.yaml, or [] when it is missing or not a list.
function referenceKeys(checks, file) {
  try {
    const entries = checks.parseYaml(readFileSync(file, "utf8"));
    return Array.isArray(entries) ? entries.map((e) => e?.key).filter((k) => typeof k === "string") : [];
  } catch {
    return [];
  }
}

// The work folder named by a command (a folder with a valid a4e.yaml) and its contribution id.
function workFolderOf(path) {
  const dir = resolve(path);
  if (!stat(dir)?.isDirectory()) throw new UsageError("the work folder given is not a folder");
  return { dir, contribution: readWork(dir).contribution, manifest: readWork(dir) };
}

// The folder's fingerprint, or null when the checks cannot fingerprint it (they say why). A file the system will not
// let it read (another program holding it open, say) is a WriteError with the code and the next step.
const fingerprintOrNull = (checks, dir) => {
  try {
    return checks.fingerprint(dir);
  } catch (err) {
    if (err instanceof checks.FingerprintError) return null;
    throw unreadable("a file in the work folder", err);
  }
};

// The folder's content manifest (what the fingerprint is made of), with the same error handling.
const manifestOf = (checks, dir) => {
  try {
    return checks.manifest(dir);
  } catch (err) {
    if (err instanceof checks.FingerprintError) throw new WriteError(`the work folder cannot be fingerprinted: ${err.message}; run check, fix what it reports and run the command again`);
    throw unreadable("a file in the work folder", err);
  }
};

// The { path: hash } of a verified snapshot's draft files, hashed as the fingerprint hashes them.
const snapshotDraft = (checks, snapDir, snap) => Object.fromEntries(snap.files.map((f) => {
  try {
    return [f.path, checks.hashFile(join(snapDir, f.path))];
  } catch (err) {
    throw unreadable(`the snapshot's ${f.path}`, err);
  }
}));

// Restores the draft files of `workDir` from `snapDir` and returns the lines that say what changed, naming each
// reference the restore removed so no added source is lost without the person being told.
function restoreLines(checks, workDir, snapDir, contribution) {
  const file = join(workDir, "evidence", "references.yaml");
  const keysBefore = referenceKeys(checks, file);
  const { files, removed, leftover } = restoreWork(workDir, snapDir, { contribution });
  const keysAfter = new Set(referenceKeys(checks, file));
  const lost = keysBefore.filter((k) => !keysAfter.has(k));
  return [
    `restored ${files} draft file(s) from the snapshot${removed.length ? `, and removed ${removed.join(", ")}, which the snapshot did not hold` : ""}; runs, results and figures were not touched`,
    ...(lost.length ? [`references removed with the draft: ${lost.join(", ")} (add them again if the restored draft needs them)`] : []),
    ...(leftover ? [`the copy of the folder as it was before the restore could not be removed: delete ${leftover} by hand`] : [])
  ];
}

// work copy-code <work-dir> <file>...: the Implement skill's copy of the code a Technical report's runs used into
// evidence/code/ (lib/code-copy.mjs). One line per file; exit 1 for a refusal (nothing copied), 2 for a mistake in the
// command. Every line is scanned before it is printed.
async function workCopyCode(args, { stdout, stderr }, usage) {
  const { positionals } = parseArgs(args, [], []);
  if (positionals.length < 2) throw new UsageError(usage);
  const standard = await loadPluginStandard(PLUGIN_DIR);
  const checks = await loadChecks(PLUGIN_DIR);
  const [workDir, ...files] = positionals;
  let copied;
  try {
    copied = copyCode({ workDir, files, checks, safety: standard.safety });
  } catch (err) {
    if (!(err instanceof CopyRefusal)) throw err;
    stderr.write(`a4e: ${withheldLines(`${err.message}; nothing was copied`, checks, standard.safety)}\n`);
    return 1;
  }
  const lines = copied.map((c) => (c.outcome === "copy" ? `copied ${c.path} to evidence/code/${c.path}`
    : c.outcome === "replace" ? `copied ${c.path} to evidence/code/${c.path}, replacing the other bytes it held`
      : `not copied ${c.path}: evidence/code/${c.path} holds it already`));
  stdout.write(`${withheldLines(lines.join("\n"), checks, standard.safety)}\n`);
  return 0;
}

// work snapshot <work-dir> --to <folder> | work restore <work-dir> --from <folder>: the Write skill's copy of a draft
// before a round, and the way back (lib/write.mjs). Exit 0 done, 1 a refusal, 2 otherwise.
async function workCopy(verb, args, { stdout, stderr }, usage) {
  const option = verb === "snapshot" ? "--to" : "--from";
  const { positionals, values } = parseArgs(args, [], [option]);
  if (positionals.length !== 1 || !values[option]) throw new UsageError(usage);
  const standard = await loadPluginStandard(PLUGIN_DIR);
  const checks = await loadChecks(PLUGIN_DIR);
  try {
    refuseFlaggedValues([["the work folder", positionals[0]], [option, values[option]]], checks, standard.safety);
    const { dir, contribution } = workFolderOf(positionals[0]);
    if (verb === "snapshot") {
      const { to, files } = snapshotWork(dir, values[option], { contribution });
      stdout.write(`${withheldLines(`snapshot of ${files} draft file(s) in ${to}`, checks, standard.safety)}\n`);
    } else {
      stdout.write(`${withheldLines(restoreLines(checks, dir, resolve(values[option]), contribution).join("\n"), checks, standard.safety)}\n`);
    }
    return 0;
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, standard.safety)}\n`);
    return 1;
  }
}

// revision --work-dir <dir> --after <file> [--before <file> --snapshot <folder>]: the Write skill's keep rule (M26)
// and ready rule (M27) on evaluation records saved with --save, bound to the work folder and the plugin's standard
// (bindRecord). The must-pass ids and the type's configuration come from the standard, never from the caller. With
// --before, the snapshot must hold the draft --before evaluated (the hashes of its draft files), and:
// - when the evidence (everything but the draft files) differs between --before and the folder now, the two rounds
//   cannot be compared: it prints "evidence changed since the kept round: ...", the draft that stands and one
//   "next: ..." line, and keeps, discards and restores nothing;
// - otherwise "keep: <reason>" or "discard: <reason>"; a discard restores --snapshot's draft files itself.
// Then "ready" or "not ready: <n> item(s) missing" and one "missing: <id> (<kind>): <fix>" line per item. Exit 0 for
// any answer, 1 for a refusal, 2 for usage errors and records that are not of this draft and standard; every exit 1
// or 2 names the next step.
export const EVIDENCE_CHANGED = "evidence changed since the kept round: files outside the draft (runs, results, figures, other evidence) differ between --before and --after, so the revision is not compared with the kept round; nothing was kept, discarded or restored";
export const EVIDENCE_NEXT = "next: start again with --after as the kept round, since it is an evaluation of the folder as it is now: snapshot the work folder to a new folder with work snapshot --to, then run revision with --work-dir and --after only";
// Every answer that exits 0 names the draft that stands, so the skill can quote it at any stop.
export const AFTER_ONLY_STANDS = "the draft that stands is the one in the work folder, as --after evaluated it";
export const EVIDENCE_STANDS = "the draft that stands is the one in the work folder, not compared with the kept round";
export const RESTORED_CHANGED_STANDS = "the draft that stands is the one in the work folder now, which differs from what --before evaluated although the draft before the revision (--before) was put back; no evaluation covers it";
const START_AGAIN = "evaluate the work folder as it is now with --save, snapshot it to a new folder with work snapshot --to, then run revision with --work-dir and --after <that record> only";
async function revision(args, { stdout, stderr }) {
  const usage = "usage: a4e revision --work-dir <dir> --after <file> [--before <file> --snapshot <folder>]";
  const { positionals, values } = parseArgs(args, [], ["--work-dir", "--after", "--before", "--snapshot"]);
  if (positionals.length || !values["--work-dir"] || !values["--after"]) throw new UsageError(usage);
  if ((values["--before"] === undefined) !== (values["--snapshot"] === undefined)) {
    throw new UsageError(`--before and --snapshot go together: the snapshot of the draft --before evaluated is what a discard restores\n${usage}`);
  }
  const standard = await loadPluginStandard(PLUGIN_DIR);
  const checks = await loadChecks(PLUGIN_DIR);
  try {
    refuseFlaggedValues(["--work-dir", "--after", "--before", "--snapshot"].map((o) => [o, values[o]]), checks, standard.safety);
    const { dir, contribution, manifest } = workFolderOf(values["--work-dir"]);
    const fingerprintNow = fingerprintOrNull(checks, dir);
    if (fingerprintNow === null) throw new WriteError("the work folder cannot be fingerprinted, so no record can be tied to it: run check, fix what it reports, then evaluate the folder again");
    const contentNow = contentOf(manifestOf(checks, dir));
    const frontmatter = checks.loadContribution(dir).contributions[0]?.frontmatter ?? {};
    const typeNow = typeof frontmatter.type === "string" ? frontmatter.type : manifest.type;
    const after = readEvaluation(resolve(values["--after"]), "--after");
    const typeCfg = checks.typeConfig(standard, after.type);
    if (!typeCfg) throw new WriteError(checks.unavailableTypeMessage(standard, after.type));
    const reviewerChecks = [...standard.common, ...typeCfg.checks].filter((c) => c.kind === "reviewer");
    const applicableNow = checks.typeConfig(standard, frontmatter.type)
      ? checks.applicableChecks(standard, frontmatter).filter((c) => c.kind === "reviewer").map((c) => c.id) : null;
    const now = {
      contribution, type: typeNow, standard: { criteria_version: standard.version.criteria_version, sha256: standard.sha256 },
      typeReviewerIds: new Set(reviewerChecks.map((c) => c.id)), alwaysReviewerIds: new Set(reviewerChecks.filter((c) => !c.applies_when).map((c) => c.id))
    };
    bindRecord(after, "--after", { ...now, fingerprint: fingerprintNow, applicable: applicableNow });
    const lines = [];
    const print = () => stdout.write(`${withheldLines(lines.join("\n"), checks, standard.safety)}\n`);
    let readiness;
    if (values["--before"] === undefined) {
      lines.push(AFTER_ONLY_STANDS);
      readiness = ready(after, typeCfg);
    } else {
      const before = readEvaluation(resolve(values["--before"]), "--before");
      bindRecord(before, "--before", { ...now, type: after.type, fingerprint: null, applicable: null });
      // The snapshot is bound to its work folder and to the draft files it holds, not to the whole folder.
      const snapDir = resolve(values["--snapshot"]);
      const snap = readSnapshot(snapDir);
      if (snap.contribution !== contribution) throw new WriteRefusal(`--snapshot is of the work folder ${snap.contribution}, not of ${contribution}; nothing was restored; name the snapshot of this work folder`);
      if (!sameDraft(snapshotDraft(checks, snapDir, snap), before.draft)) {
        throw new WriteError(`--snapshot does not hold the draft --before evaluated (the hashes of its draft files differ); name the snapshot taken in the round --before was saved in, or, if it is lost, start again with --after as the kept round: snapshot the work folder to a new folder with work snapshot --to, then run revision with --work-dir and --after only`);
      }
      // Everything but the draft files must be what --before evaluated, or the two rounds are not comparable.
      if (before.rest !== contentNow.rest) {
        lines.push(EVIDENCE_CHANGED, EVIDENCE_STANDS, EVIDENCE_NEXT);
        print();
        return 0;
      }
      const decision = keepRevision(before, after, mustPassIds(standard, typeCfg));
      lines.push(`${decision.keep ? "keep" : "discard"}: ${decision.reason}`);
      if (decision.keep) {
        lines.push("the draft that stands is the revision (--after); the work folder is left as it is");
        readiness = ready(after, typeCfg);
      } else {
        try {
          lines.push(...restoreLines(checks, dir, snapDir, contribution));
        } catch (err) {
          if (!(err instanceof WriteError) || err.refusal) throw err;
          const stillIn = `discard: ${decision.reason}; the restore did not run, so the discarded revision is still in the work folder`;
          // Moving a snapshot out of the work folder changes the folder, so --after no longer matches it and the same
          // command would be refused: the kept draft is put back by hand and the folder evaluated again.
          if (err.snapshotInside) {
            throw new WriteError(`${stillIn}: the snapshot is inside the work folder (or holds it); move the snapshot out of the work folder, put the kept draft back with work restore --from its new place, then evaluate the work folder again with --save and start from that record as the kept round (the same revision command would now be refused, because moving the snapshot changes the folder)`);
          }
          throw new WriteError(`${stillIn}: ${err.message}; fix that and run the same revision command again`);
        }
        // The restored draft is what --before evaluated and the evidence was the same, so the folder is the one
        // --before evaluated, unless something changed it while the command ran. Then the stands line claims only
        // what is known: the draft was put back, and the folder differs from what --before evaluated (when it changed,
        // before or after the restore, is not known).
        if (fingerprintOrNull(checks, dir) !== before.fingerprint) {
          lines.push(RESTORED_CHANGED_STANDS, "the folder changed while revision ran, so whether the restored draft is ready is not known", `next: ${START_AGAIN}`);
          print();
          return 0;
        }
        lines.push("the draft that stands is the one before the revision (--before), now back in the work folder");
        readiness = ready(before, typeCfg);
      }
    }
    lines.push(readiness.ready ? "ready" : `not ready: ${readiness.missing.length} item(s) missing`);
    const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
    for (const m of readiness.missing) lines.push(`missing: ${m.id} (${m.kind}): ${oneLine(m.fix)}`);
    print();
    return 0;
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, standard.safety)}\n`);
    return 1;
  }
}

// A value naming two files joined by "=", either of which may hold "=" itself: the one split where both sides
// are files. Returns null unless exactly one split works.
// --summary <large file>=<summary file>: split where the right side is a file that exists. The large file need
// not exist any more (finishRun refuses it as gone, keeping the pending run); when more than one split names an
// existing summary, the one whose left side also exists is taken. Null when no split, or more than one, fits.
function summaryPair(value) {
  const splits = [];
  for (let i = value.indexOf("="); i > 0; i = value.indexOf("=", i + 1)) {
    const [left, right] = [value.slice(0, i), value.slice(i + 1)];
    if (stat(resolve(right))?.isFile()) splits.push([left, right]);
  }
  if (splits.length === 1) return splits[0];
  const both = splits.filter(([left]) => stat(resolve(left))?.isFile());
  return both.length === 1 ? both[0] : null;
}

function filePair(value) {
  const splits = [];
  for (let i = value.indexOf("="); i > 0; i = value.indexOf("=", i + 1)) {
    const [left, right] = [value.slice(0, i), value.slice(i + 1)];
    if (stat(resolve(left))?.isFile() && stat(resolve(right))?.isFile()) splits.push([left, right]);
  }
  return splits.length === 1 ? splits[0] : null;
}

export const RECORD_INPUT_MAX_BYTES = 1024 * 1024;

// record --work-dir <dir> --id <run-id> --from <input.yaml> [--output <path>[=<name>]...]
// [--derived-from <summary>=<original> --method <text>]. The destination is never inferred (N12). The input file
// is safety-scanned before it is parsed, so neither a hit nor a YAML error can print a line of it. Exit 1 for a
// refusal (run id taken, a safety hit, an output too large), 2 for usage and input errors.
async function record(args, { stdout, stderr }, checks) {
  const usage = "usage: a4e record --work-dir <dir> --id <run-id> --from <input.yaml> [--output <path>[=<name>]...] [--derived-from <summary>=<original> --method <text>]";
  const { positionals, values } = parseArgs(args, [], ["--work-dir", "--id", "--from", "--derived-from", "--method"], ["--output"]);
  if (positionals.length) throw new UsageError(usage);
  if (!values["--work-dir"]) throw new UsageError(`--work-dir is required: a4e record never guesses which work folder to write to\n${usage}`);
  if (!values["--id"] || !values["--from"]) throw new UsageError(usage);
  if ((values["--derived-from"] === undefined) !== (values["--method"] === undefined)) {
    throw new UsageError("--derived-from and --method go together: name the summary and its original, and how the summary was made");
  }
  const standard = await loadPluginStandard(PLUGIN_DIR);
  const safety = standard.safety;
  try {
    // The run id is scanned before every other check, as work init scans its id: a flagged id exits 1 with the
    // kind only, whatever else is wrong.
    refuseFlaggedRunId(values["--id"], checks, safety);
    const workDir = resolve(values["--work-dir"]);
    if (!stat(workDir)?.isDirectory()) throw new UsageError(`--work-dir: ${shown(workDir, safety)} is not a folder`);
    const inputFile = resolve(values["--from"]);
    const inputLabel = shown(values["--from"], safety);
    const info = stat(inputFile);
    if (!info?.isFile()) throw new UsageError(`--from: ${shown(inputFile, safety)} is not a file`);
    if (info.size > RECORD_INPUT_MAX_BYTES) throw new UsageError(`--from: ${inputLabel} is ${info.size} bytes; a run input file is at most ${RECORD_INPUT_MAX_BYTES} bytes`);
    const text = readFileSync(inputFile, "utf8");
    const hits = checks.scanText(text, safety);
    if (hits.length) throw new SafetyError(hits.map((h) => ({ path: inputLabel, kind: h.kind, line: h.line })));
    let input;
    try {
      input = checks.parseYaml(text);
    } catch (err) {
      // The parser's message quotes the line it stopped at, so only its position is given.
      const at = err?.linePos?.[0];
      throw new UsageError(`${inputLabel} is not valid YAML${at ? ` (line ${at.line}, column ${at.col})` : ""}`);
    }
    // An output is a file path, or a path, "=" and the name to give the copy (split at the last "=").
    const outputs = (values["--output"] ?? []).map((value) => {
      const at = value.lastIndexOf("=");
      return stat(resolve(value))?.isFile() || at <= 0 ? { from: value } : { from: value.slice(0, at), name: value.slice(at + 1) };
    });
    if (values["--derived-from"] !== undefined) {
      const pair = filePair(values["--derived-from"]);
      if (pair === null) throw new UsageError("--derived-from takes <summary>=<original>, two files that exist");
      const [summary, original] = pair;
      const derivedFrom = { from: original, method: values["--method"] };
      const listed = outputs.find((o) => resolve(o.from) === resolve(summary));
      if (listed) listed.derivedFrom = derivedFrom;
      else outputs.push({ from: summary, derivedFrom });
    }
    const written = await recordAfterTheFact({ workDir, id: values["--id"], input, outputs, checks, safety });
    const n = written.observed.outputs.length;
    // No ":" or "=" follows the id: "<id>: <path>" reads to the scan as a keyword assigned a value when the id ends
    // in one (gpt4-token, run-2-secret), and the whole line would be withheld. The id itself was scanned above.
    const done = `recorded run ${written.id} in evidence/runs/${written.id}.yaml with ${n} output${n === 1 ? "" : "s"} in evidence/results/${written.id}/`;
    stdout.write(`${withheldLines(done, checks, safety)}\n`);
    return 0;
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, safety)}\n`);
    return 1;
  }
}

// At most this many files changed outside the watch paths are printed by name.
const UNEXPECTED_SHOWN = 20;

// run --work-dir <dir> --role <role> [--id <id>] [--input <file>] [--setup <command> --env-path <path> [--lock <file>]]
// [--tool <name>=<version>]... --watch <path>... -- <command>. Everything after the first "--" is the command, run in
// the current folder; the destination is never inferred (N12). Exit 0 when the record is written, whatever the
// command's exit code; 1 for a refusal (run id taken, a scan hit, an output too large, which leaves the run pending,
// a successful command that wrote nothing); 2 for usage and run input errors and a command that cannot be started.
// `run finish` (finishCommand) is a sub-verb only as the first argument after run, before any option: a command
// named finish goes after "--" like any other. Named runCommand: `run` is the dispatcher.
async function runCommand(args, io, checks, exec, lock) {
  if (args[0] === "finish") return finishCommand(args.slice(1), io, checks);
  if (args[0] === "discard") return discardCommand(args.slice(1), io, checks, lock);
  const { stdout, stderr } = io;
  const usage = "usage: a4e run --work-dir <dir> --role <baseline|treatment|other> [--id <id>] [--input <file>] [--setup <command> --env-path <path> [--lock <file>]] [--tool <name>=<version>]... --watch <path>... -- <command>";
  const at = args.indexOf("--");
  const command = at < 0 ? [] : args.slice(at + 1);
  const { positionals, values } = parseArgs(at < 0 ? args : args.slice(0, at), [], ["--work-dir", "--role", "--id", "--input", "--setup", "--env-path", "--lock"], ["--watch", "--tool"]);
  if (positionals.length) throw new UsageError(`the command goes after --\n${usage}`);
  if (!values["--work-dir"]) throw new UsageError(`--work-dir is required: a4e run never guesses which work folder to write to\n${usage}`);
  if (!values["--role"]) throw new UsageError(`--role is required: ${ROLES.join(", ")}\n${usage}`);
  if (!ROLES.includes(values["--role"])) throw new UsageError(`--role is one of ${ROLES.join(", ")}\n${usage}`);
  if (!values["--watch"]) throw new UsageError(`--watch is required: name each file or folder the command writes its results to\n${usage}`);
  if (command.length === 0 || command[0] === "") throw new UsageError(`name the command to run after --, for example: -- python eval.py\n${usage}`);
  if ((values["--setup"] === undefined) !== (values["--env-path"] === undefined)) {
    throw new UsageError("--setup and --env-path go together: the command that made the environment, and where the environment is");
  }
  if (values["--lock"] !== undefined && values["--setup"] === undefined) {
    throw new UsageError("--lock names the lock file the environment was made from: give it with --setup and --env-path");
  }
  // Each tool the author names, as given (supplied.tools): never inferred.
  const tools = (values["--tool"] ?? []).map((value) => {
    const split = value.indexOf("=");
    const [name, version] = split < 0 ? [value, ""] : [value.slice(0, split), value.slice(split + 1)];
    if (name.trim() === "" || version.trim() === "") throw new UsageError(`--tool takes <name>=<version>, such as --tool gh=2.96.0\n${usage}`);
    return { name, version };
  });
  if (new Set(tools.map((t) => t.name.toLowerCase())).size !== tools.length) throw new UsageError("--tool names each tool once, with the version that ran");
  const standard = await loadPluginStandard(PLUGIN_DIR);
  const safety = standard.safety;
  try {
    // The run id is scanned before every other check, as in record.
    refuseFlaggedRunId(values["--id"], checks, safety);
    const workDir = resolve(values["--work-dir"]);
    if (!stat(workDir)?.isDirectory()) throw new UsageError(`--work-dir: ${shown(workDir, safety)} is not a folder`);
    // Notes (no run input read, no lock file) go to stderr as soon as they are known, before the command starts.
    const { record: written, unexpected } = await runAndRecord({
      command, cwd: process.cwd(), workDir, id: values["--id"], role: values["--role"], inputFile: values["--input"], watch: values["--watch"],
      setupCommand: values["--setup"], environmentPath: values["--env-path"], lockFile: values["--lock"], tools: tools.length ? tools : undefined,
      exec: exec === defaultExec ? runExec : exec, checks, safety,
      onNote: (note) => stderr.write(`${withheldLines(`a4e: note: ${note}`, checks, safety)}\n`)
    });
    const n = written.observed.outputs.length;
    // As in record, no ":" or "=" follows the id.
    const lines = [`recorded run ${written.id} in evidence/runs/${written.id}.yaml: the command exited with code ${written.observed.exit_code}, ${n} output${n === 1 ? "" : "s"} in evidence/results/${written.id}/`];
    if (unexpected.length) {
      lines.push(`changed outside the watch paths and not copied (${unexpected.length}); check that the run was meant to change them:`);
      lines.push(...unexpected.slice(0, UNEXPECTED_SHOWN).map((p) => `  ${p}`));
      if (unexpected.length > UNEXPECTED_SHOWN) lines.push(`  and ${unexpected.length - UNEXPECTED_SHOWN} more`);
    }
    stdout.write(`${withheldLines(lines.join("\n"), checks, safety)}\n`);
    return 0;
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, safety)}\n`);
    return 1;
  }
}

// run finish --work-dir <dir> <id> --summary <large file>=<summary file>... --method <text>: records the run a4e run
// left pending because an output was too large to copy (N53), with a summary of each large output (lib/run.mjs
// finishRun). Exit 0 when the record is written; 1 for a refusal (a scan hit, an output changed since the run, a
// summary too large); 2 for usage errors, an id with no pending run, a summary outside the work folder or under its
// evidence/, and a pending file that is not as a4e run wrote it.
async function finishCommand(args, { stdout, stderr }, checks) {
  const usage = "usage: a4e run finish --work-dir <dir> <id> --summary <large file>=<summary file>... --method <text>";
  const { positionals, values } = parseArgs(args, [], ["--work-dir", "--method"], ["--summary"]);
  if (!values["--work-dir"]) throw new UsageError(`--work-dir is required: a4e run finish never guesses which work folder to write to\n${usage}`);
  if (positionals.length !== 1) throw new UsageError(`name the pending run's id once\n${usage}`);
  if (!values["--method"]) throw new UsageError(`--method is required: say how each summary was made from its original (the command or the procedure)\n${usage}`);
  if (!values["--summary"]) throw new UsageError(`--summary is required: name each large output and its summary as <large file>=<summary file>\n${usage}`);
  const standard = await loadPluginStandard(PLUGIN_DIR);
  const safety = standard.safety;
  try {
    refuseFlaggedRunId(positionals[0], checks, safety);
    const workDir = resolve(values["--work-dir"]);
    if (!stat(workDir)?.isDirectory()) throw new UsageError(`--work-dir: ${shown(workDir, safety)} is not a folder`);
    const summaries = values["--summary"].map((value) => {
      const pair = summaryPair(value);
      if (pair === null) throw new UsageError("--summary takes <large file>=<summary file>, the summary a file that exists");
      return { original: pair[0], summary: pair[1] };
    });
    const written = await finishRun({ workDir, id: positionals[0], summaries, method: values["--method"], cwd: process.cwd(), checks, safety });
    const n = written.observed.outputs.length;
    const k = written.observed.outputs.filter((o) => o.derived_from).length;
    // As in record, no ":" or "=" follows the id.
    const done = `recorded run ${written.id} in evidence/runs/${written.id}.yaml: the command exited with code ${written.observed.exit_code}, `
      + `${n} output${n === 1 ? "" : "s"} in evidence/results/${written.id}/, ${k} of them a summary of a large output`;
    stdout.write(`${withheldLines(done, checks, safety)}\n`);
    return 0;
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, safety)}\n`);
    return 1;
  }
}

// run discard --work-dir <dir> <id>: drops the run a4e run left pending (lib/run.mjs discardRun): its pending file
// is removed, nothing else. Exit 0 when it is; 1 for a refusal, as in finish: an id the scan flags, or a write lock
// another a4e command holds; 2 for usage errors and an id with no pending run. `lock` is the write lock's timing
// (tests only).
async function discardCommand(args, { stdout, stderr }, checks, lock) {
  const usage = "usage: a4e run discard --work-dir <dir> <id>";
  const { positionals, values } = parseArgs(args, [], ["--work-dir"], []);
  if (!values["--work-dir"]) throw new UsageError(`--work-dir is required: a4e run discard never guesses which work folder to change\n${usage}`);
  if (positionals.length !== 1) throw new UsageError(`name the pending run's id once\n${usage}`);
  const safety = (await loadPluginStandard(PLUGIN_DIR)).safety;
  try {
    refuseFlaggedRunId(positionals[0], checks, safety);
    const workDir = resolve(values["--work-dir"]);
    if (!stat(workDir)?.isDirectory()) throw new UsageError(`--work-dir: ${shown(workDir, safety)} is not a folder`);
    const id = await discardRun({ workDir, id: positionals[0], checks, safety, lock });
    // As in record, no ":" or "=" follows the id.
    const done = `discarded pending run ${id} (its file .pending/${id}.json is removed); nothing was recorded, and the run's outputs stay where the command wrote them`;
    stdout.write(`${withheldLines(done, checks, safety)}\n`);
    return 0;
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, safety)}\n`);
    return 1;
  }
}

// code-version --result <file> --code <file> [--code <file>]...: the decision is lib/code-version.mjs's; this prints
// it. A file name the safety scan flags is withheld where it would be printed, and every line is scanned again before
// anything is printed: a flagged answer line becomes "not established", so a withheld line never reads as a commit.
export const INFERRED_PREFIX = "inferred from the history (not observed): ";
export const NOT_ESTABLISHED_PREFIX = "not established: ";
async function codeVersion(args, { stdout }, checks, exec) {
  const usage = "usage: a4e code-version --result <file> --code <file> [--code <file>]...";
  const { positionals, values } = parseArgs(args, [], ["--result"], ["--code"]);
  if (positionals.length || !values["--result"] || !values["--code"]) throw new UsageError(usage);
  const label = (name) => {
    const kinds = [...new Set(checks.scanText(name).map((h) => h.kind))];
    return kinds.length ? `<name withheld: safety scan found ${kinds.join(" and ")}>` : quoteName(name);
  };
  const { commit, reason, olderThan } = await decideCodeVersion({ result: values["--result"], code: values["--code"], exec, label });
  // The commit is printed in double quotes, as a run input needs it: a short hash can be all digits, which YAML reads
  // as a number without them, and record refuses a number.
  const answer = commit === null ? `${NOT_ESTABLISHED_PREFIX}${reason}` : `${INFERRED_PREFIX}"${commit}"`;
  const notice = (name) => `older than the current code: ${name} changed after the result's commit; never attribute this result to the current code`;
  const lines = [answer, ...(commit === null ? [] : [CHECKED_LIMIT]), ...olderThan.map(notice)];
  const flagged = new Set(checks.scanText(lines.join("\n")).map((h) => h.line));
  const out = lines.map((line, i) => (!flagged.has(i + 1) ? line
    : i === 0 ? `${NOT_ESTABLISHED_PREFIX}the safety scan withheld part of the answer`
    : notice("a code file (name withheld by the safety scan)")));
  stdout.write(`${out.join("\n")}\n`);
  return 0;
}

// fetch <url> --work-dir <dir> [--host <host>] (owner decision 30): lib/fetch.mjs does the work. Every value given is
// scanned before use; inside an evaluation the stub EVAL_A4E_FETCH names answers in place of the network.
async function fetchCommand(args, { stdout, stderr }, { fetch, sleep }) {
  const { positionals, values } = parseArgs(args, [], ["--work-dir", "--host"]);
  const standard = await loadPluginStandard(PLUGIN_DIR);
  const checks = await loadChecks(PLUGIN_DIR);
  const usage = "a4e fetch <url> --work-dir <dir> [--host <host>]";
  if (positionals.length !== 1) throw new UsageError(`a4e fetch takes one address: ${usage}`);
  try {
    refuseFlaggedValues([["the address", positionals[0]], ["--host", values["--host"]], ["--work-dir", values["--work-dir"]]], checks, standard.safety);
  } catch (err) {
    stderr.write(`a4e: ${err.message}\n`);
    return 1;
  }
  if (values["--work-dir"] === undefined) throw new UsageError(`a4e fetch needs --work-dir, the folder whose ${FETCH_DIR}/ receives the file: ${usage}`);
  const workDir = resolve(values["--work-dir"]);
  if (!stat(workDir)?.isDirectory()) throw new UsageError(`--work-dir ${values["--work-dir"]}: ${workDir} is not a folder`);
  const host = values["--host"];
  if (host !== undefined && !isAllowedHostName(host)) throw new UsageError("--host takes one bare lower-case host name with a dot, as in the address the author gave (no scheme, port, path, IP number or single-label name such as localhost)");
  try {
    new URL(positionals[0]);
  } catch {
    throw new UsageError(`a4e fetch takes a full address starting with https://: ${usage}`);
  }
  let saved;
  try {
    saved = await fetchSource(positionals[0], { host, workDir, fetch: evalFetch() ?? fetch, sleep, scan: (text) => checks.scanText(text, standard.safety) });
  } catch (err) {
    if (!(err instanceof FetchError)) throw err;
    stderr.write(`a4e: fetch failed: ${err.message}; nothing was saved\n`);
    return 1;
  }
  const shownDir = values["--work-dir"].replaceAll("\\", "/");
  const path = shownDir === "." || shownDir === "./" ? `${FETCH_DIR}/${saved.name}` : `${shownDir.replace(/\/+$/, "")}/${FETCH_DIR}/${saved.name}`;
  stdout.write(`saved: ${path}\ncontent type: ${saved.type}\n`);
  stdout.write(saved.scanned ? "scanned: yes, nothing found\n" : "scanned: no, not text (a PDF: the safety scan cannot read it)\n");
  return 0;
}

// refs <dir>: checks every reference of a work folder (lib/refs.mjs decides and writes; this prints). The hosts come
// from the deployment (deploymentOrLoaded in lib/config.mjs: the plugin's deployment.json) only: no option extends them, and
// each must be a bare lower-case host name.
// Exit 0 when the results are recorded, whatever statuses they hold (they are printed, with a last line counting
// each, and written to references.yaml; check C-S5 is the gate); 1 only when the safety scan refuses the file
// (nothing sent); 2 for usage, file and configuration problems.
async function refs(args, { stdout, stderr }, { fetch, sleep, now, deployment }) {
  const { positionals, values } = parseArgs(args, [], ["--key"]);
  const standard = await loadPluginStandard(PLUGIN_DIR);
  const checks = await loadChecks(PLUGIN_DIR);
  try {
    refuseFlaggedValues([["--key", values["--key"]]], checks, standard.safety);
  } catch (err) {
    stderr.write(`a4e: ${err.message}\n`);
    return 1;
  }
  const dir = folderArg("refs", positionals);
  const hosts = deploymentOrLoaded(deployment, { pluginDir: PLUGIN_DIR }).reference_hosts;
  let results;
  try {
    results = await resolveReferences(dir, { fetch, hosts, sleep, now, safety: standard.safety, key: values["--key"] });
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, standard.safety)}\n`);
    return 1;
  }
  const lines = results.map((r) => `${r.key}: ${r.status} (${r.method})${r.metadata ? `, metadata ${r.metadata}` : ""}${r.detail ? `: ${r.detail}` : ""}`);
  lines.push(`results recorded in ${REFERENCES}`);
  const count = (field, value) => results.filter((r) => r[field] === value).length;
  const scope = values["--key"] === undefined ? "" : ` (only --key ${values["--key"]} was checked)`;
  lines.push(`${results.length} reference${results.length === 1 ? "" : "s"}${scope}: ${["resolved", "not-found", "inaccessible", "unchecked"].map((v) => `${count("status", v)} ${v}`).join(", ")}; `
    + `metadata: ${["equivalent", "mismatch", "uncertain"].map((v) => `${count("metadata", v)} ${v}`).join(", ")}; not-found and mismatch fail check C-S5`);
  stdout.write(`${withheldLines(lines.join("\n"), checks, standard.safety)}\n`);
  return 0;
}

// The first `bytes` bytes of a file as text. An output over the limit is read only this far: the text is still
// over the limit (an incomplete UTF-8 sequence decodes to a longer replacement character), so finish rejects it,
// but only after it has looked up and verified the session.
function readHead(file, bytes) {
  const buffer = Buffer.alloc(bytes);
  const fd = openSync(file, "r");
  try {
    return buffer.subarray(0, readSync(fd, buffer, 0, bytes, 0)).toString("utf8");
  } finally {
    closeSync(fd);
  }
}

// review finish | evaluate finish: one reviewer output file per --output, in reviewer order.
async function finishSession(command, args, { stdout }, { home, exec }) {
  const usage = `usage: a4e ${command} finish --session <id> --output <file>${command === "review" ? " [--output <file>...] [--short]" : " [--save <file>]"}`;
  const { positionals, values, flags } = parseArgs(args, command === "review" ? ["--short"] : [], command === "review" ? ["--session"] : ["--session", "--save"], ["--output"]);
  if (positionals.length || !values["--session"] || !values["--output"]) throw new UsageError(usage);
  if (values["--save"] !== undefined) {
    const standard = await loadPluginStandard(PLUGIN_DIR);
    refuseFlaggedValues([["--save", values["--save"]]], await loadChecks(PLUGIN_DIR), standard.safety);
  }
  const outputs = values["--output"].map((name) => {
    const file = resolve(name);
    const info = stat(file);
    if (!info?.isFile()) throw new UsageError(`${name}: ${file} is not a file`);
    return info.size > MAX_OUTPUT_BYTES ? readHead(file, MAX_OUTPUT_BYTES + 1) : readFileSync(file, "utf8");
  });
  const mode = command === "review" ? "review" : "evaluator";
  // --save is checked against the verified session before any output is read, and the record is written before the
  // session is removed, so a bad path or a failed write leaves the session open for another finish.
  let saveFile = null;
  const hooks = values["--save"] === undefined ? {} : {
    beforeOutputs: (session) => {
      saveFile = checkSavePath(values["--save"], [session.contribution_dir, session.sandbox_dir], "path");
    },
    beforeDiscard: (session, findings) => {
      try {
        saveEvaluation(saveFile, evaluationFromEvaluator({ session, findings }), "the --save path");
      } catch (err) {
        throw new WriteError(`${err.message}; the session is kept: finish again with another --save`);
      }
    }
  };
  const result = await finish({ sessionId: values["--session"], outputs, mode, home, exec, pluginDir: PLUGIN_DIR, ...hooks });
  if (saveFile && result.mode === "evaluator") result.saved = saveFile;
  stdout.write(`${JSON.stringify(flags.has("--short") ? { ...result, scorecard: shortScorecard(result.scorecard) } : result, null, 2)}\n`);
  if (result.mode === "review" || result.mode === "calibration") return result.scorecard.decision === "pass" ? 0 : 1;
  return result.findings.ready ? 0 : 1;
}

// review prepare | evaluate prepare | review sessions --clean. Prints the status object as JSON.
async function session(command, args, { stdout }, { home, exec }) {
  const [verb, ...rest] = args;
  if (command === "review" && verb === "sessions") {
    const { positionals, flags } = parseArgs(rest, ["--clean"]);
    if (!flags.has("--clean") || positionals.length) throw new UsageError("usage: a4e review sessions --clean");
    stdout.write(`${cleanSessions({ home })}\n`);
    return 0;
  }
  if (verb === "finish") return finishSession(command, rest, { stdout }, { home, exec });
  if (verb !== "prepare") {
    throw new UsageError(command === "review"
      ? "usage: a4e review prepare <dir> [--handle <login>] [--short] | a4e review finish --session <id> --output <file> [--output <file>...] [--short] | a4e review sessions --clean"
      : "usage: a4e evaluate prepare <dir> [--handle <login>] [--save <file>] | a4e evaluate finish --session <id> --output <file> [--save <file>]");
  }
  const { positionals, values, flags } = parseArgs(rest, command === "review" ? ["--short", "--calibration"] : [],
    command === "review" ? ["--handle", ...CALIBRATION_OPTIONS] : ["--handle", "--save"]);
  if (flags.has("--calibration")) return calibrationPrepare(positionals, values, flags, { stdout }, { home });
  for (const option of CALIBRATION_OPTIONS) {
    if (values[option] !== undefined) throw new UsageError(`${option} is only for --calibration: ${CALIBRATION_USAGE}`);
  }
  let saveFile = null;
  let saveRecord = null;
  if (values["--save"] !== undefined) {
    // Everything the record needs is settled before prepare runs, so a record is either written whole or refused
    // with its true cause.
    const standard = await loadPluginStandard(PLUGIN_DIR);
    const checks = await loadChecks(PLUGIN_DIR);
    refuseFlaggedValues([["--save", values["--save"]]], checks, standard.safety);
    const dir = folderArg(`${command} prepare`, positionals);
    saveFile = checkSavePath(values["--save"], [dir], "path");
    const fingerprint = fingerprintOrNull(checks, dir);
    if (fingerprint === null) throw new WriteError("--save: the folder cannot be fingerprinted, so a record of this round could not be tied to it: run check, fix what it reports and prepare again");
    const contentManifest = manifestOf(checks, dir);
    const frontmatterType = checks.loadContribution(dir).contributions[0]?.frontmatter?.type;
    let type = typeof frontmatterType === "string" ? frontmatterType : null;
    if (type === null && stat(join(dir, "a4e.yaml"))?.isFile()) type = readWork(dir).type;
    if (type === null) throw new WriteError("--save: the draft names no type in its frontmatter and the folder has no a4e.yaml, so the record could not say which checks apply; add type: to the frontmatter and prepare again");
    saveRecord = (findings) => {
      // The record is of the folder as --save found it; if it changed while prepare ran, the findings may be of
      // other content, so nothing is saved.
      if (fingerprintOrNull(checks, dir) !== fingerprint) throw new WriteError("--save: the folder changed while prepare ran, so nothing was saved; make sure nothing else is editing it and prepare again");
      return evaluationFromFindings({ contribution: basename(dir), type, fingerprint, manifest: contentManifest, standard, findings });
    };
  }
  const dir = folderArg(`${command} prepare`, positionals);
  const { handle, from } = await findHandle({ flag: values["--handle"], exec });
  const result = await prepare({ dir, mode: command === "review" ? "review" : "evaluator", handle, home, pluginDir: PLUGIN_DIR });
  if (saveFile && result.status === "script-findings") {
    saveEvaluation(saveFile, saveRecord(result.findings), "the --save path");
    result.saved = saveFile;
  }
  // The handle the round runs as, and where it came from, so the skill can say whose round it is without asking.
  const printed = flags.has("--short") && result.scorecard ? { ...result, scorecard: shortScorecard(result.scorecard) } : result;
  stdout.write(`${JSON.stringify({ ...printed, handle, handle_from: from }, null, 2)}\n`);
  return result.status === "ready" || result.status === "cached" ? 0 : 1;
}

// The values a calibration run takes, each required and given as a flag (N17): nothing comes from the current folder.
const CALIBRATION_OPTIONS = ["--standard-dir", "--case-id", "--run-root", "--today"];
const CALIBRATION_USAGE = "a4e review prepare <dir> --calibration --standard-dir <dir> --case-id <id> --run-root <dir> --today <YYYY-MM-DD>";

// review prepare --calibration: the library call with every value from its flag. Prints the status object as JSON.
async function calibrationPrepare(positionals, values, flags, { stdout }, { home }) {
  // A calibration run never uses the cache, so there is no cached scorecard for --short to cut.
  if (flags.has("--short")) throw new UsageError(`--short is not used with --calibration: a calibration run never returns a cached scorecard; ${CALIBRATION_USAGE}`);
  if (values["--handle"] !== undefined) throw new UsageError(`--handle is not used with --calibration: a calibration run is run by the handle calibration; ${CALIBRATION_USAGE}`);
  for (const option of CALIBRATION_OPTIONS) {
    if (values[option] === undefined) throw new UsageError(`${option} is required with --calibration: ${CALIBRATION_USAGE}`);
  }
  const dir = folderArg("review prepare", positionals);
  const result = await prepare({
    mode: "calibration", dir, standardDir: values["--standard-dir"], caseId: values["--case-id"], runRoot: values["--run-root"],
    today: values["--today"], home, pluginDir: PLUGIN_DIR
  });
  stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return result.status === "ready" ? 0 : 1;
}

// review prepare --short (cached) and review finish --short: the scorecard cut to the fields the Review and Contribute
// skills read, under the same names, so a caller reads them without the manifest and every answer to every check.
// `split` is the one field not in the scorecard under that name: each check of `combined.checks` whose result is
// `split` (two reviewers gave different answers), with each reviewer's answer to it, so the Review skill can name the
// split and both answers without the round file. It is empty when no check is split.
export function shortScorecard(card) {
  return {
    round: card.round,
    decision: card.decision,
    failed: card.failed,
    split: (card.combined?.checks ?? []).filter((c) => c.result === "split").map((c) => ({
      id: c.id,
      must_pass: c.must_pass,
      answers: (card.reviewers ?? []).map((r) => {
        const a = (r.checks ?? []).find((x) => x.id === c.id) ?? {};
        return { n: r.n, pass: a.pass, expects: a.expects, shows: a.shows, ...(a.pass === false ? { what: a.what, where: a.where, fix: a.fix } : {}) };
      })
    })),
    combined: { dimensions: card.combined?.dimensions },
    reviewer_version: { claude_code_version: card.reviewer_version?.claude_code_version },
    fingerprint: card.fingerprint,
    reviewers: (card.reviewers ?? []).map((r) => ({ n: r.n, summary: r.summary, dimensions: r.dimensions }))
  };
}

// The start of the stderr line (after "a4e: ") for every ReviewOutputError: the session is kept and a fresh
// reviewer may be run against it.
export const REJECTED_PREFIX = "reviewer output rejected (session kept):";

// A message for stderr with every line the safety scan flags replaced by what it found. Messages quote what the
// person typed (an option, a path), so this is the last guard before anything is printed. Lines are split at CRLF,
// CR or LF, as the scan numbers them, so a lone CR cannot move a hit onto another line. `safety` adds the
// standard's restricted-data markers where the caller has them.
export function withheldLines(message, checks, safety) {
  const lines = String(message).split(/\r\n|\r|\n/);
  const kinds = new Map();
  for (const h of checks.scanText(lines.join("\n"), safety)) kinds.set(h.line, [...new Set([...(kinds.get(h.line) ?? []), h.kind])]);
  return lines.map((line, i) => (kinds.has(i + 1) ? `<line withheld: safety scan found ${kinds.get(i + 1).join(" and ")}>` : line)).join("\n");
}

// What a dry run's handle_from says when no handle is found without the network.
export const NO_HANDLE_OFFLINE = "not found without the network: neither --handle nor git config a4e.handle is set, so submit asks the signed-in gh user";

// submit <work-dir> [--dry-run] [--handle <login>]: lib/submit.mjs's submit, which creates, revises or updates (it
// chooses; the dry run plans the same choice offline); submit <work-dir> --record <number>: recordPullRequest, for a
// pull request opened by hand after gh pr create failed. The platform clone is the configured one (config set
// platform); without it, exit 2 naming that command. Every printed line passes the safety lists. A refusal exits 1; a failed step or a configuration problem exits 2 (thrown to run's handler).
async function submitCommand(args, { stdout, stderr }, { home, exec, deployment }) {
  const usage = "usage: a4e submit <work-dir> [--dry-run] [--handle <login>] | --record <number>";
  const { positionals, flags, values } = parseArgs(args, ["--dry-run"], ["--handle", "--record"]);
  if (positionals.length !== 1) throw new UsageError(usage);
  const record = values["--record"];
  if (record !== undefined && (!/^[1-9][0-9]{0,8}$/.test(record) || flags.has("--dry-run") || values["--handle"] !== undefined)) throw new UsageError(usage);
  const workDir = resolve(positionals[0]);
  if (!stat(workDir)?.isDirectory()) throw new UsageError(`${positionals[0]}: ${workDir} is not a folder`);
  const checks = await loadChecks(PLUGIN_DIR);
  const standard = await loadPluginStandard(PLUGIN_DIR);
  try {
    if (record !== undefined) {
      // A pull request the author opened by hand after gh pr create failed: checked, then written to a4e.yaml.
      const platform = await platformDir({ home, exec });
      const pr = await recordPullRequest({ workDir, platformDir: platform, number: Number(record), exec, deployment });
      stdout.write(`${withheldLines(`recorded in a4e.yaml: pull request #${pr.number} (${pr.url}), branch ${pr.branch}, commit ${pr.head_commit.slice(0, 7)}`, checks, standard.safety)}\n`);
      return 0;
    }
    // Nothing else runs before the safety scan: not the platform check, not the handle lookup (which may ask gh).
    readWork(workDir);
    scanSubmission(workDir, checks, standard.safety);
    const platform = await platformDir({ home, exec });
    // A dry run asks no one over the network: the handle comes from --handle or git config, else submit finds it.
    const { handle, from } = await findHandle({ flag: values["--handle"], exec, network: !flags.has("--dry-run") });
    if (flags.has("--dry-run")) {
      const plan = await planSubmit({ workDir, platformDir: platform, handle, exec, deployment });
      // handle_from follows handle, so a null handle is explained where it is read.
      const shownPlan = Object.fromEntries(Object.entries(plan).flatMap(([key, value]) => (key === "handle"
        ? [[key, value], ["handle_from", from ?? NO_HANDLE_OFFLINE]]
        : [[key, value]])));
      stdout.write(`${withheldLines(JSON.stringify(shownPlan, null, 2), checks, standard.safety)}\n`);
      return 0;
    }
    const result = await submitWork({ workDir, platformDir: platform, handle, exec, deployment });
    const commit = result.commit.slice(0, 7);
    stdout.write(`${withheldLines([
      ...(result.operation === "update"
        ? [`pull request updated: ${result.prUrl}`, `branch ${result.branch}, commit ${commit}`, `recorded in a4e.yaml: head_commit ${commit}`]
        : [`pull request opened: ${result.prUrl}`, `branch ${result.branch}, commit ${commit}`, `recorded in a4e.yaml: pull_request number ${result.number}`]),
      `the platform clone is back on ${result.restored}`,
      // Ruling 4 (Task 62): a type or author change needs an editor's update ruling before the pull request can merge.
      ...(result.update_changes?.length ? [`an editor's update ruling is needed: ${result.update_changes.join("; ")}; ask for one on the pull request`] : [])
    ].join("\n"), checks, standard.safety)}\n`);
    return 0;
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, standard.safety)}\n`);
    return 1;
  }
}

// What a4e status prints for each state of lib/submit.mjs's status.
const STATUS_WORDS = {
  pending: "pending: a check still runs, or none has reported yet",
  failed: "failed",
  waiting: "every check passed: waiting for an editor or the owner",
  passed: "every check passed",
  merged: "merged",
  closed: "closed without merging"
};

// status <work-dir>: the CI result of the recorded pull request, read through gh from the configured platform clone.
// The report comes from the pull request, which anyone can write to: every line passes the safety lists and is data.
async function statusCommand(args, { stdout, stderr }, { home, exec, deployment }) {
  const usage = "usage: a4e status <work-dir>";
  const { positionals } = parseArgs(args, [], []);
  if (positionals.length !== 1) throw new UsageError(usage);
  const workDir = resolve(positionals[0]);
  if (!stat(workDir)?.isDirectory()) throw new UsageError(`${positionals[0]}: ${workDir} is not a folder`);
  const checks = await loadChecks(PLUGIN_DIR);
  const standard = await loadPluginStandard(PLUGIN_DIR);
  try {
    readWork(workDir);
    const platform = await platformDir({ home, exec });
    const result = await prStatus({ workDir, platformDir: platform, exec, deployment });
    const lines = [`pull request ${result.pull_request}: ${STATUS_WORDS[result.state]}`];
    for (const item of result.failed) {
      const name = item.check ?? item.rule;
      lines.push(name ? `failed: ${name} (${item.job})` : `failed: ${item.job}`);
      lines.push(`  what: ${item.message}`);
      if (item.where) lines.push(`  where: ${item.where.replaceAll("`", "")}`);
      if (item.fix) lines.push(`  fix: ${item.fix}`);
    }
    stdout.write(`${withheldLines(lines.join("\n"), checks, standard.safety)}\n`);
    return 0;
  } catch (err) {
    if (!err?.refusal) throw err;
    stderr.write(`a4e: ${withheldLines(err.message, checks, standard.safety)}\n`);
    return 1;
  }
}

// Errors that are the person's input or setup, not a bug: exit 2 with the message. The bundle's own
// ConfigError, FingerprintError and ReviewOutputError are other classes than the ones in lib/, so they are
// checked as well.
async function isUserError(err) {
  if (err instanceof UsageError || err instanceof ConfigError || err instanceof HandleError || err instanceof SessionError
    || err instanceof WorkError || err instanceof RecordError || err instanceof CodeVersionError || err instanceof RefsError || err instanceof WriteError
    || err instanceof SubmitError || err instanceof CopyUsageError) return true;
  const checks = await loadChecks(PLUGIN_DIR);
  return err instanceof checks.ConfigError || err instanceof checks.FingerprintError || err instanceof checks.ReviewOutputError;
}

// Returns the exit code. `home`, `exec`, for refs and fetch `fetch` and `sleep`, for refs `now`, for refs and submit `deployment`, and
// for run discard the write lock's timing `lock` ({ waitMs, now }), are injected by tests; without `home` the A4E
// home comes from the environment (a4eHome in lib/config.mjs), and without
// `deployment` it is loadDeployment's (lib/config.mjs); one passed in is held to the same schema.
export async function run(argv, { stdout = process.stdout, stderr = process.stderr, home, exec = defaultExec, fetch = globalThis.fetch, sleep, now, deployment, lock } = {}) {
  const io = { stdout, stderr };
  try {
    const [command, ...args] = argv;
    if (command === undefined) {
      stderr.write(HELP);
      return 2;
    }
    // --help or -h after a command (before any "--") prints the same help: asking for help is never a usage error.
    const options = args.includes("--") ? args.slice(0, args.indexOf("--")) : args;
    if (command === "--help" || command === "-h" || command === "help" || options.includes("--help") || options.includes("-h")) {
      stdout.write(HELP);
      return 0;
    }
    if (command === "config") return await config(args, io, { home, exec });
    // These write into a contribution or a session; exit 1 means findings or refusals, so a failure that is not the
    // person's input (a file system error, say) is one plain line and exit 2, never a stack trace.
    if (command === "review" || command === "evaluate" || command === "work" || command === "record" || command === "run" || command === "refs" || command === "revision" || command === "submit" || command === "status" || command === "fetch") {
      try {
        if (command === "fetch") return await fetchCommand(args, io, { fetch, sleep });
        if (command === "submit") return await submitCommand(args, io, { home, exec, deployment });
        if (command === "status") return await statusCommand(args, io, { home, exec, deployment });
        if (command === "run") return await runCommand(args, io, await loadChecks(PLUGIN_DIR), exec, lock);
        if (command === "work") return await work(args, io, { home, exec, deployment });
        if (command === "revision") return await revision(args, io);
        if (command === "refs") return await refs(args, io, { fetch, sleep, now, deployment });
        if (command === "record") return await record(args, io, await loadChecks(PLUGIN_DIR));
        return await session(command, args, io, { home, exec });
      } catch (err) {
        if (err instanceof WriteRefusal) {
          stderr.write(`a4e: ${err.message}\n`);
          return 1;
        }
        if (await isUserError(err)) throw err;
        // A caller reads stdout as JSON and exit 1 as findings, so an unexpected failure prints nothing on
        // stdout and one line on stderr, and exits 2.
        let safety;
        try {
          safety = (await loadPluginStandard(PLUGIN_DIR)).safety;
        } catch {
          safety = undefined;
        }
        // A file another program holds open (EBUSY, or EPERM and EACCES on Windows) is told by its code and the
        // next step; the error's own message quotes the full path, so it is not printed.
        if (["EBUSY", "EPERM", "EACCES"].includes(err?.code) && typeof err?.syscall === "string") {
          stderr.write(`a4e: ${command}: a file could not be read or written (${err.code}); ${HELD_OPEN}\n`);
          return 2;
        }
        const line = String(err?.message ?? err).split(/\r?\n/)[0];
        stderr.write(`a4e: ${command} failed unexpectedly: ${withheldLines(line, await loadChecks(PLUGIN_DIR), safety)}\n`);
        return 2;
      }
    }
    const handlers = { check, show, fingerprint, scan, history, "code-version": codeVersion };
    if (!Object.hasOwn(handlers, command)) throw new UsageError(`unknown command "${command}"; run a4e --help`);
    return await handlers[command](args, io, await loadChecks(PLUGIN_DIR), exec);
  } catch (err) {
    if (await isUserError(err)) {
      // A rejected reviewer output leaves the session open for a retry; the fixed prefix lets the Review skill
      // tell it from every other exit 2 without matching message wording.
      const checks = await loadChecks(PLUGIN_DIR);
      const rejected = err instanceof checks.ReviewOutputError;
      // Messages may quote a value read from a file the person gave (a record, a snapshot): the standard's lists too.
      let safety;
      try {
        safety = (await loadPluginStandard(PLUGIN_DIR)).safety;
      } catch {
        safety = undefined;
      }
      stderr.write(`a4e: ${rejected ? `${REJECTED_PREFIX} ` : ""}${withheldLines(err.message, checks, safety)}\n`);
      return 2;
    }
    throw err;
  }
}

const invokedDirectly = (() => {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (invokedDirectly) process.exitCode = await run(process.argv.slice(2));
