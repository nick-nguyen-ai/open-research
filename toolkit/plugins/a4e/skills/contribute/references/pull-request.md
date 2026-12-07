# What submit does, and what each message means

The `submit` command makes the pull request; the skill never runs git or gh itself. This page lists its steps, the pull request it opens and every message it can print, with the next step for each.

## The steps, in order

Each step runs only when the one before it succeeded.

1. No symbolic link in the work folder, then the safety scan of every file that will be submitted, scorecards included. Nothing else runs before it, not even the lookup of the person's handle.
2. The work folder must hold no pending run (`.pending/<id>.json`, left by the `run` command when an output was too large to copy), must have no pull request recorded in `a4e.yaml`, and `a4e.yaml` and `index.md` must name the same id.
3. Where the clone's origin goes, then push access. When the plugin names the platform repository, every address origin fetches from and pushes to must be that repository, on the host the plugin names (GitHub unless the deployment says otherwise), and gh is then asked, on that host, whether the person can push to it. A local test platform, whose origin is a folder on this machine, skips this step.
4. The platform clone must have no uncommitted changes, and no branch `contribute/<id>` left by an earlier submission.
5. Fresh main from the platform repository (a fetch). The contribution must not be on main, and the branch `contribute/<id>` must not exist there.
6. The branch `contribute/<id>` is created from the fresh main, before any file is copied.
7. The submission inventory is copied into `content/contributions/<id>/` in the clone: every file of the work folder except `a4e.yaml`.
8. The script checks run on the copy, and its fingerprint must equal the work folder's.
9. Commit (`contribute: <id>`), a second look at where origin goes (now on the new branch), the push of `contribute/<id>` alone (no tag), and the pull request (gh), opened from inside the clone against `main`.
10. The pull request's number, address, branch and pushed commit are recorded in `a4e.yaml`, and the clone is switched back to the branch it was on.

No git hook of the clone runs at any step, and no filter, file-system monitor, upload-pack or receive-pack program its configuration names. Its configuration cannot change what is pushed or where. What it can still set: commit signing (the commit is signed when the git settings for the clone say so) and how the push signs in (a credential helper, an ssh command).

## The pull request

Its title is the contribution's title. Its description gives the type, the authors, the review decision of the latest round, how many rounds it took and each dimension score of that round. For a Paper it also asks for an editor's independent run. CI then runs every check and posts the result as a comment on the pull request. When every check passes, CI merges the pull request, or says that it waits for an editor or the owner.

## Success (exit 0)

It prints four lines: `pull request opened: <address>`, `branch contribute/<id>, commit <short hash>` (the branch pushed and its commit), `recorded in a4e.yaml: pull_request number <n>`, and `the platform clone is back on <branch>`. With `--dry-run` it prints the plan as JSON instead and changes nothing.

## Refusals (exit 1): nothing was changed or sent

| The line says | Next step |
|---|---|
| `not submitted, the safety scan found:` and one line per file, kind and line | Remove what it found from each file. A safety scan finding cannot be appealed. |
| `not submitted: run <id> is pending (.pending/<id>.json): an output was too large to copy; ...` | The person records the run with the `run finish` command (its help says how: a summary of each large output and the method that made it), or deletes the pending file if the run is not wanted. Then run Contribute again. |
| `this work folder already has a pull request (<address>); updating it arrives in a later release` | Push changes to that pull request's branch by hand until updating arrives. |
| `this contribution is already published; revising it arrives in a later release` | A revision is a new pull request made by hand until revising arrives. |
| `you need write access to <repository>; forks are not supported in this version` | Ask the owner for write access to the platform repository. |
| `the platform clone <folder> has uncommitted changes; commit or stash them there, then submit again (nothing was changed)` | Commit or stash the changes in the clone, then run Contribute again. |
| `the platform clone already has a branch contribute/<id>, left by an earlier submission that did not finish; ...` | Finish that submission with the command it printed, or delete the branch in the clone, then run Contribute again. |
| `the platform repository already has a branch contribute/<id>; updating it arrives in a later release` | The branch was pushed before. Ask the owner whether to delete it, or open its pull request by hand. |
| `not submitted, the safety scan found ... in the pull request's title or description` | The title or an author entry holds it: remove it from `index.md`. |
| `not submitted: <path> is a symbolic link; replace <path> with a regular file, or delete it (nothing was planned or sent)` | Replace the link with a copy of the file, or delete it. |
| `a4e.yaml names the contribution <id> but index.md has the id <id>; make them the same (the id in index.md is the one published), then submit again` | Make the two ids the same. |
| `the platform clone's origin does not fetch from and push to <repository>; point it there in the platform clone (git remote -v shows where it goes now), then submit again` | In the platform clone, set origin (and any push address) to the platform repository. |
| `the platform clone's origin points somewhere else on the branch contribute/<id> than on <branch> (...); ...` | A setting in the clone's git configuration applies to that branch only: remove it. |

## Failures (exit 2)

- `set platform_repo in deployment.json`: the plugin does not name the platform repository, and the clone's origin is not a local folder. The deployment sets it in its copy of the plugin; the person asks whoever installed the plugin.
- `no platform repository folder given` or `is not a git repository with an origin remote`: the platform clone is not configured or not a clone. Go back to step 0 of the skill.
- `gh was not found`, `could not ask GitHub whether you can push`: install GitHub CLI and sign in with `gh auth login`.
- `not submitted: <reason>; nothing was pushed: the branch contribute/<id> was deleted and the platform clone is back on <branch>`: a step before the push failed (the fetch, a check of the copy, the commit or the push itself). The clone is as it was; fix the reason and run Contribute again.
- `not submitted: <reason>; nothing was pushed, but undoing the local steps did not finish (...)`: nothing left the machine, but the clone may still be on `contribute/<id>` with the copy in it. Look at the clone (`git status` there) and put it back by hand before running Contribute again.
- `the branch was pushed but the submission did not finish: <reason>`, then `done: ...` and `finish with (in the platform clone): <command>`: the push succeeded and a later step failed. Nothing is undone automatically. The person runs the one command shown, in the platform clone, in a POSIX shell (Git Bash on Windows); every value in it is single-quoted, so it runs nothing from the title. When it was the pull request that failed, the command names the description file it kept, and the pull request is not recorded in `a4e.yaml`.
