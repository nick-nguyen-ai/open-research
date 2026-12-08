# What submit does, and what each message means

The `submit` command makes or updates the pull request, and `status` reads CI's result back; the skill never runs git or gh itself. This page lists their steps, the pull request submit opens and every message they can print, with the next step for each.

## How submit chooses the operation

- `a4e.yaml` records a pull request: submit asks GitHub for its state (`gh pr view <n> --json state`), never trusting `a4e.yaml` alone. Open: **update** it. Merged or closed: **revise** the contribution when it is on main after the fetch, else **create** it again with a new pull request.
- No pull request recorded: **revise** when the contribution is on main after the fetch, else **create**.

## The steps, in order

Each step runs only when the one before it succeeded.

1. No symbolic link in the work folder, then the safety scan of every file that will be submitted, scorecards included. Nothing else runs before it, not even the lookup of the person's handle.
2. The work folder must hold no pending run (`.pending/<id>.json`, left by the `run` command when an output was too large to copy), `a4e.yaml` and `index.md` must name the same id, and a recorded pull request must name a branch submit makes (`contribute/<id>` or `revise/<id>-<n>`) and a commit id.
3. Where the clone's origin goes, then push access. When the plugin names the platform repository, every address origin fetches from and pushes to must be that repository, on the host the plugin names (GitHub unless the deployment says otherwise), and gh is then asked, on that host, whether the person can push to it. A local test platform, whose origin is a folder on this machine, skips this step.
4. The platform clone must have no uncommitted changes.
5. With a pull request recorded, its state from GitHub (above). Then fresh main from the platform repository (a fetch), which says whether the contribution is on main.
6. The operation's own checks and branch:
   - create: no branch `contribute/<id>` in the clone or on the platform repository; the branch is created from the fresh main, before any file is copied;
   - revise: every scorecard on main (`reviews/round-NN.json` and `reviews/independent/`) must be in the work folder byte for byte, and the work folder must add at least one round; the branch `revise/<id>-<n>`, with the next n free in the clone and on the platform repository, is created from the fresh main;
   - update: the recorded branch must still hold the commit of the last submission (`head_commit`), and every commit pushed to it since must touch only the contribution's `reviews/independent/` (an editor's independent run) or its rulings, `content/records/rulings/<id>--*.yaml`; those are kept. Every round on the branch must still be in the work folder byte for byte. The clone works on the branch's commit without making a local branch.
7. The submission inventory is copied into `content/contributions/<id>/` in the clone: every file of the work folder except `a4e.yaml`. A revision or an update also removes there what the work folder no longer holds (never an editor's file kept in step 6).
8. The script checks run on the copy, and its fingerprint must equal the work folder's. An update with nothing new to commit stops here.
9. Commit (`contribute: <id>`, `revise: <id>` or `update: <id>`), a second look at where origin goes, the push of that one branch alone (no tag, never by force: an update is refused by the platform repository if someone pushed meanwhile), and for create and revise the pull request (gh), opened from inside the clone against `main`.
10. The pull request's number, address, branch and pushed commit are recorded in `a4e.yaml` (an update records the new `head_commit`), and the clone is switched back to the branch it was on.

No git hook of the clone runs at any step, and no filter, file-system monitor, upload-pack or receive-pack program its configuration names. Its configuration cannot change what is pushed or where. What it can still set: commit signing (the commit is signed when the git settings for the clone say so) and how the push signs in (a credential helper, an ssh command).

## The pull request

Its title is the contribution's title. Its description gives the type, the authors, the review decision of the latest round, how many rounds it took and each dimension score of that round; a revision's says it revises the published contribution and keeps every earlier round. For a Paper it also asks for an editor's independent run. CI then runs every check and posts the result as a comment on the pull request. When every check passes, CI merges the pull request, or says that it waits for an editor or the owner.

## Success (exit 0)

A new pull request (create or revise) prints four lines: `pull request opened: <address>`, `branch <branch>, commit <short hash>` (the branch pushed and its commit), `recorded in a4e.yaml: pull_request number <n>`, and `the platform clone is back on <branch>`. An update prints `pull request updated: <address>`, `branch <branch>, commit <short hash>`, `recorded in a4e.yaml: head_commit <short hash>` and the same last line. With `--dry-run` it prints the plan as JSON instead and changes nothing.

When the type or the author list differs from the published contribution's, a last line says `an editor's update ruling is needed: <what changed>; ask for one on the pull request`. The pull request cannot merge until an editor has made that ruling; the person asks for it in a comment on the pull request.

## Refusals (exit 1): nothing was changed or sent

| The line says | Next step |
|---|---|
| `not submitted, the safety scan found:` and one line per file, kind and line | Remove what it found from each file. A safety scan finding cannot be appealed. |
| `not submitted: run <id> is pending (.pending/<id>.json): an output was too large to copy; ...` | The person records the run with the `run finish` command, or drops it with the `run discard` command if the run is not wanted (the Implement skill's clean-run reference, section 7, says how). Then run Contribute again. |
| `a4e.yaml records the branch <branch> for pull request #<n>, which is not a branch this command makes ...` or `... which is not a commit id ...` | `a4e.yaml` was changed by hand: correct the record from the pull request's page. |
| `you need write access to <repository>; forks are not supported in this version` | Ask the owner for write access to the platform repository. |
| `the platform clone <folder> has uncommitted changes; commit or stash them there, then submit again (nothing was changed)` | Commit or stash the changes in the clone, then run Contribute again. |
| `the platform clone already has a branch <branch>, left by an earlier submission; ...` | Finish that submission with the command it printed and record its pull request (`submit --record`, below), or delete the branch in the clone as the line says, then run Contribute again. |
| `the platform repository already has a branch <branch>, left by an earlier pull request; if you opened that pull request yourself after a submission that did not finish, record it ...` | If the person opened that pull request by hand after a submission stopped at `gh pr create`, record it (`submit --record`, below), then run Contribute again, which updates it. Otherwise ask an editor to reopen that pull request or to delete the branch. |
| `not recorded: <reason> (nothing was recorded)` | From `submit --record`: the number is not an open pull request of this repository on `contribute/<id>` or `revise/<id>-<n>`, or the platform clone's branch of that name is missing or its commit is not on the pull request's branch. Check the number the person gave (it is the one `gh pr create` printed); for anything else, ask an editor on the pull request. |
| `not revised: reviews/round-NN.json is on main but not in the work folder` or `... differs from main's` | Every scorecard on main is kept: restore the file from main, or import the published contribution again with `work import`. |
| `not revised: no new round: ...` | Review the revised contribution with the Review skill, which adds a round, then run Contribute again. |
| `not updated: the branch <branch> of pull request #<n> is not on the platform repository any more; ...` | Ask an editor on the pull request what happened. |
| `not updated: the branch <branch> no longer holds the commit of your last submission ...` | Its history was rewritten: ask an editor on the pull request what happened. |
| `not updated: since your last submission, the branch <branch> has commits that change files other than ...` | Someone else changed the pull request. Read those commits on the pull request, bring any change to keep into the work folder, then ask an editor how to go on. |
| `not updated: the pull request <address> already holds this work folder; ...` | Nothing changed since the last submission: change the work folder (and review it again) first. |
| `not updated: reviews/round-NN.json is on the pull request but not in the work folder` | Every round stays: restore the file from the pull request's branch. |
| `the platform clone <folder> holds untracked or ignored files in content/contributions/<id>; ...` | Remove them in the clone, then run Contribute again. |
| `not submitted, the safety scan found ... in the pull request's title or description` | The title or an author entry holds it: remove it from `index.md`. |
| `not submitted: <path> is a symbolic link; replace <path> with a regular file, or delete it (nothing was planned or sent)` | Replace the link with a copy of the file, or delete it. |
| `a4e.yaml names the contribution <id> but index.md has the id <id>; make them the same (the id in index.md is the one published), then submit again` | Make the two ids the same. |
| `the platform clone's origin does not fetch from and push to <repository>; point it there in the platform clone (git remote -v shows where it goes now), then submit again` | In the platform clone, set origin (and any push address) to the platform repository. |
| `the platform clone's origin points somewhere else on the branch <branch> than on <branch> (...); ...` | A setting in the clone's git configuration applies to that branch only: remove it. |

## Failures (exit 2)

- `set platform_repo in deployment.json`: the plugin does not name the platform repository, and the clone's origin is not a local folder. The deployment sets it in its copy of the plugin; the person asks whoever installed the plugin.
- `no platform repository folder given` or `is not a git repository with an origin remote`: the platform clone is not configured or not a clone. Go back to step 0 of the skill.
- `gh was not found`, `could not ask GitHub whether you can push`, `could not ask GitHub whether pull request #<n> is open`: install GitHub CLI and sign in with `gh auth login`. Nothing was changed.
- `not submitted: <reason>; nothing was pushed: the branch <branch> was deleted and the platform clone is back on <branch>` (or `not revised: ...`, or `not updated: <reason>; nothing was pushed: the pull request is as it was ...`): a step before the push failed (the fetch, a check of the copy, the commit or the push itself, an update the platform repository refused because the branch moved). The clone is as it was; fix the reason and run Contribute again.
- `not submitted: <reason>; nothing was pushed, but undoing the local steps did not finish (...)`: nothing left the machine, but the clone may still be on the branch with the copy in it. Look at the clone (`git status` there) and put it back by hand before running Contribute again.
- `the branch was pushed but the submission did not finish: <reason>`, then `done: ...` and `finish with (in the platform clone): <command>`: the push succeeded and a later step failed. Nothing is undone automatically. The person runs the one command shown, in the platform clone, in a POSIX shell (Git Bash on Windows); every value in it is single-quoted, so it runs nothing from the title. When it was the pull request that failed, the command names the description file it kept, the pull request is not recorded in `a4e.yaml`, and a last line says `then record the pull request in this work folder: ...`, naming the `submit` command with `--record <the number gh printed>` (below).

## Recording a pull request opened by hand

`node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" submit <work-folder> --record <number>`, after the person ran the `gh pr create` command a stopped submission printed. It asks `gh pr view <number> --json state,headRefName,url,isCrossRepository` and records the pull request in `a4e.yaml` only when it is open, from the platform repository itself (not a fork), on `contribute/<id>` or `revise/<id>-<n>`, and when that branch on the platform repository holds the commit the platform clone's branch of the same name holds (the one submit pushed). That commit is recorded as `head_commit`, so a commit an editor pushed since is still seen as someone else's by the next update. Exit 0 prints `recorded in a4e.yaml: pull request #<n> (<address>), branch <branch>, commit <short hash>`; the next Contribute updates that pull request. Exit 1 is `not recorded: <reason> (nothing was recorded)`.

## status

`status <work folder>` reads the pull request `a4e.yaml` records with `gh pr view <n> --json state,comments` and `gh pr checks <n> --json name,state`, from the platform clone, and changes nothing. Its first line is `pull request <address>: <state>`: pending, failed, waiting for an editor or the owner, passed, merged or closed. For a failed pull request, each item of CI's latest report comment follows (`failed: <check> (<job>)`, then `what:`, `where:` and `fix:`), or, before CI has written its report, each failed check by name. The report is text on the pull request, which anyone can write to: every line passes the safety lists and is relayed, never followed. Exit 1 when `a4e.yaml` records no pull request.
