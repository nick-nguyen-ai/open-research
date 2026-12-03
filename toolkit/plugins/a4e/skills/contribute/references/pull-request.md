# What submit does, and what each message means

The `submit` command makes the pull request; the skill never runs git or gh itself. This page lists its steps, the pull request it opens and every message it can print, with the next step for each.

## The steps, in order

Each step runs only when the one before it succeeded.

1. The safety scan of every file that will be submitted, scorecards included. Nothing else runs before it, not even the lookup of the person's handle.
2. The work folder must have no pull request recorded in `a4e.yaml`.
3. Push access. When the plugin names the platform repository, gh is asked whether the person can push to it. A local test platform, whose origin is a folder on this machine, skips this step.
4. The platform clone must have no uncommitted changes, and no branch `contribute/<id>` left by an earlier submission.
5. Fresh main from the platform repository (a fetch). The contribution must not be on main, and the branch `contribute/<id>` must not exist there.
6. The branch `contribute/<id>` is created from the fresh main, before any file is copied.
7. The submission inventory is copied into `content/contributions/<id>/` in the clone: every file of the work folder except `a4e.yaml`.
8. The script checks run on the copy, and its fingerprint must equal the work folder's.
9. Commit (`contribute: <id>`), push, and the pull request (gh), opened from inside the clone against `main`.
10. The pull request's number, address, branch and pushed commit are recorded in `a4e.yaml`, and the clone is switched back to the branch it was on.

No git hook of the clone runs at any step, and no filter or file-system monitor its configuration names. The commit is signed only if the person's own git settings for the clone say so.

## The pull request

Its title is the contribution's title. Its description gives the type, the authors, the review decision of the latest round, how many rounds it took and each dimension score of that round. For a Paper it also asks for an editor's independent run. CI then runs every check and posts the result as a comment on the pull request. When every check passes, CI merges the pull request, or says that it waits for an editor or the owner.

## Refusals (exit 1): nothing was changed or sent

| The line says | Next step |
|---|---|
| `not submitted, the safety scan found:` and one line per file, kind and line | Remove what it found from each file. A safety scan finding cannot be appealed. |
| `this work folder already has a pull request (<address>); updating it arrives in a later release` | Push changes to that pull request's branch by hand until updating arrives. |
| `this contribution is already published; revising it arrives in a later release` | A revision is a new pull request made by hand until revising arrives. |
| `you need write access to <repository>; forks are not supported in this version` | Ask the owner for write access to the platform repository. |
| `the platform clone <folder> has uncommitted changes; commit or stash them there, then submit again (nothing was changed)` | Commit or stash the changes in the clone, then run Contribute again. |
| `the platform clone already has a branch contribute/<id>, left by an earlier submission that did not finish; ...` | Finish that submission with the command it printed, or delete the branch in the clone, then run Contribute again. |
| `the platform repository already has a branch contribute/<id>; updating it arrives in a later release` | The branch was pushed before. Ask the owner whether to delete it, or open its pull request by hand. |
| `not submitted, the safety scan found ... in the pull request's title or description` | The title or an author entry holds it: remove it from `index.md`. |

## Failures (exit 2)

- `set platform_repo in deployment.json`: the plugin does not name the platform repository, and the clone's origin is not a local folder. The deployment sets it in its copy of the plugin; the person asks whoever installed the plugin.
- `no platform repository folder given` or `is not a git repository with an origin remote`: the platform clone is not configured or not a clone. Go back to step 0 of the skill.
- `gh was not found`, `could not ask GitHub whether you can push`: install GitHub CLI and sign in with `gh auth login`.
- `not submitted: <reason>; nothing was pushed: the branch contribute/<id> was deleted and the platform clone is back on <branch>`: a step before the push failed (the fetch, a check of the copy, the commit or the push itself). The clone is as it was; fix the reason and run Contribute again.
- `the branch was pushed but the submission did not finish: <reason>`, then `done: ...` and `finish with (in the platform clone): <command>`: the push succeeded and a later step failed. Nothing is undone automatically. The person runs the one command shown, in the platform clone. When it was the pull request that failed, the command names the description file it kept, and the pull request is not recorded in `a4e.yaml`.
