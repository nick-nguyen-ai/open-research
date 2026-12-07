// The one way the a4e command runs git: in someone's project (history and code-version, read only), for the platform
// clone's checks and the handle lookup (config), and in the platform clone (submit, which also switches branches,
// stages, commits, fetches and pushes there). A repository's config and .gitattributes are untrusted.
//
// Blocked on every call: hooks from any source (commit and push too), the file-system monitor, and, once safeFilters
// has run, every filter driver; outside git.transfer, every transport (GIT_ALLOW_PROTOCOL=none). On git.transfer
// calls: every transport but https, ssh and file (so ext::, which runs a command, and a remote helper named by
// remote.<name>.vcs are refused), and the upload-pack and receive-pack programs a config names (git's own are named
// on the command line, TRANSFER_OPTIONS).
// A fetch or push through git.transfer must carry --no-recurse-submodules (it is refused otherwise), so a
// fetch.recurseSubmodules, push.recurseSubmodules or submodule.recurse setting cannot reach a submodule's address.
// submit also pins what is pushed and where (lib/submit.mjs): one explicit refspec, no tags, and an origin whose
// fetch and push addresses it checked.
//
// Allowed, from every config level including the repository's own .git/config and the files it includes: commit
// signing (commit.gpgsign, gpg.program and the like, so a commit can be signed as the person's setup requires) and,
// on git.transfer calls only, what authenticates a transport and reaches the network (credential.helper,
// core.sshCommand, core.askPass, http.* proxy and certificate settings), since a push must be able to sign in.
//
// history and code-version never write to the repository; submit writes only the branch, the index entries and the
// commit it makes, and its fetch, ls-remote and push are the only calls that reach another repository.

// git's refusal to use a repository another user account owns (the safe.directory check). git runs with
// LC_ALL=C, so the message is not translated.
export const isOwnershipRefusal = (stderr) => /detected dubious ownership in repository/.test(String(stderr ?? ""));

// Settings given on the command line outrank the repository's config. Every call gets:
// - --no-optional-locks: status does not refresh and rewrite the index, so no index hook can fire;
// - core.fsmonitor=false: no file-system monitor command;
// - core.hooksPath=/dev/null: no hook folder (git for Windows reads /dev/null as nul, which holds no file);
// - core.quotepath=off and color.ui=never: names print as they are, with no colour codes;
// - log.follow=false, log.showRoot=true and diff.relative=false: a repository's config cannot make log follow
//   renames (which reads file content), hide what the first commit added, or print paths relative to a folder;
// the calls made after safeFilters also get (in history: check-attr and status; in code-version: check-attr, status,
// ls-files, rev-parse and log; the calls before it, rev-parse, log, config and version, run no filter):
// - an empty clean, smudge and process, not required, for every filter driver the config defines, so status hashes
//   files as they are. That includes the person's own drivers: Git LFS's filter runs the commands a repository's
//   lfs.extension settings name. The cost is that git cannot tell whether a tracked filtered file changed;
// and every call runs with, in the environment:
// - GIT_NO_LAZY_FETCH=1 (git 2.45 and later) and GIT_ALLOW_PROTOCOL=none (any git): a partial clone fetches no
//   missing object, so no transport, ssh command or credential helper runs;
// - GIT_TERMINAL_PROMPT=0: git never waits for a password;
// - GIT_NO_REPLACE_OBJECTS=1: replace refs (git replace, including --graft) are ignored, so the history is read as
//   it was committed;
// - LC_ALL=C: git's messages are not translated, so isOwnershipRefusal can read them.
// Callers find exact renames and copies (-M100%, -C100%), which needs no file content, except code-version's
// similarity check at a file's first add, which compares committed blobs only and passes --no-textconv and
// --no-ext-diff; status does not look inside submodules (--ignore-submodules=dirty; their own config would apply
// there). A pager is not reached: git's output is not a terminal. One call prints a diff: the live run's capture of
// a dirty tree (lib/run.mjs, `git diff HEAD`, after safeFilters), with --no-ext-diff, --no-textconv, --no-color,
// fixed a/ and b/ prefixes and --ignore-submodules=dirty, so no external diff program or text conversion a
// repository's config names runs, and the patch is one `git apply` reads.
export const GIT_GUARDS = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "core.quotepath=off", "-c", "color.ui=never",
  "-c", "log.follow=false", "-c", "log.showRoot=true", "-c", "diff.relative=false"];
export const GIT_GUARD_ENV = { GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "none", GIT_TERMINAL_PROMPT: "0", GIT_NO_REPLACE_OBJECTS: "1", LC_ALL: "C" };

// The transports git.transfer allows (submit's fetch and push to the platform repository's origin): https and ssh for
// a real host, file for a local repository (tests and evaluations). ext:: (which runs a command) and plain http are
// never allowed. What a transport itself runs comes from the person's own git setup: a credential helper for https,
// the ssh command for ssh.
export const TRANSFER_PROTOCOLS = "https:ssh:file";
// Added after the sub-command of every git.transfer call: the program git runs at the other end for a fetch,
// ls-remote or push over file and ssh is git's own, whatever remote.<name>.uploadpack and receivepack say. A `-c`
// setting cannot do this: git keeps the first uploadpack or receivepack it reads, and the repository's config is read
// before the command line; the command-line option wins over both.
export const TRANSFER_OPTIONS = { fetch: "--upload-pack=git-upload-pack", "ls-remote": "--upload-pack=git-upload-pack", push: "--receive-pack=git-receive-pack" };

// Returns git(args, input?) that runs `git -C <dir>` (plain `git` in the working folder when `dir` is null) with the
// guards and resolves to its standard output, git.withStderr(args) that resolves to { stdout, stderr } (for warnings
// git prints on success), and git.transfer(args) for the only calls that reach another repository (submit's fetch,
// ls-remote and push): the same guards and the sub-command's TRANSFER_OPTIONS, with GIT_ALLOW_PROTOCOL set to
// TRANSFER_PROTOCOLS in place of none.
export function guardedGit(exec, dir) {
  let filterGuards = [];
  const where = dir === null || dir === undefined ? [] : ["-C", dir];
  // `input`, when given, goes to git's standard input.
  const run = (gitArgs, input, env = {}) => exec("git", [...where, ...GIT_GUARDS, ...filterGuards, ...gitArgs], {
    env: { ...process.env, ...GIT_GUARD_ENV, ...env }, maxBuffer: 64 * 1024 * 1024, ...(input === undefined ? {} : { input })
  });
  const git = async (gitArgs, input) => String((await run(gitArgs, input)).stdout);
  // git.bytes(args, maxBytes) resolves to git's standard output as bytes (a patch is saved byte for byte); output
  // longer than `maxBytes` rejects with { tooLarge: true }.
  git.bytes = async (gitArgs, maxBytes) => {
    try {
      const r = await exec("git", [...where, ...GIT_GUARDS, ...filterGuards, ...gitArgs], {
        env: { ...process.env, ...GIT_GUARD_ENV }, maxBuffer: maxBytes, encoding: "buffer"
      });
      return Buffer.isBuffer(r.stdout) ? r.stdout : Buffer.from(String(r.stdout));
    } catch (err) {
      if (err?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") throw Object.assign(new Error("the output is over the limit"), { tooLarge: true });
      throw err;
    }
  };
  git.withStderr = async (gitArgs) => {
    const r = await run(gitArgs);
    return { stdout: String(r.stdout), stderr: String(r.stderr ?? "") };
  };
  git.transfer = async ([command, ...rest]) => {
    if (!Object.hasOwn(TRANSFER_OPTIONS, command)) throw new Error(`git.transfer runs fetch, ls-remote or push, not ${command}`);
    if (command !== "ls-remote" && !rest.includes("--no-recurse-submodules")) throw new Error(`git.transfer runs ${command} only with --no-recurse-submodules`);
    return String((await run([command, TRANSFER_OPTIONS[command], ...rest], undefined, { GIT_ALLOW_PROTOCOL: TRANSFER_PROTOCOLS })).stdout);
  };
  // The version of the git that runs, as { major, minor, text } (text such as "2.45.1"), or null when `git version`
  // prints something else.
  git.version = async () => {
    const found = /^git version (\d+)\.(\d+)(?:\.(\d+))?/.exec((await git(["version"])).trim());
    return found ? { major: Number(found[1]), minor: Number(found[2]), text: found.slice(1).filter((n) => n !== undefined).join(".") } : null;
  };
  // Switches off every filter driver the effective config defines, for the calls that follow, and returns their
  // names. A driver is named by whoever wrote the repository's config, and a name holding "=" cannot be given with
  // -c, so then (or when the config cannot be listed) this returns null and the caller must not run status.
  git.safeFilters = async () => {
    let listing;
    try {
      listing = await git(["config", "-z", "--get-regexp", "^filter\\."]);
    } catch (err) {
      if (err?.code !== 1) return null;
      listing = ""; // exit 1: no filter is defined
    }
    const drivers = new Set();
    for (const entry of listing.split("\0")) {
      const key = entry.split("\n")[0];
      // filter.<name>.<setting>; the name may be empty (`[filter ""]`, used by `filter=` in .gitattributes).
      if (key.startsWith("filter.") && key.lastIndexOf(".") >= "filter.".length) drivers.add(key.slice("filter.".length, key.lastIndexOf(".")));
    }
    if ([...drivers].some((name) => name.includes("="))) return null;
    filterGuards = [...drivers].flatMap((name) => ["clean=", "smudge=", "process=", "required=false"].flatMap((setting) => ["-c", `filter.${name}.${setting}`]));
    return drivers;
  };
  return git;
}

// A file name as git prints it with core.quotePath off: as it is, unless it holds a double quote, a backslash or a
// control character, which are escaped C-style inside double quotes. Names read with -z come unquoted, so this keeps
// one name on one printed line.
const C_ESCAPES = { "\x07": "\\a", "\b": "\\b", "\t": "\\t", "\n": "\\n", "\v": "\\v", "\f": "\\f", "\r": "\\r", '"': '\\"', "\\": "\\\\" };
export const quoteName = (name) => (/["\\\x00-\x1f\x7f]/.test(name)
  ? `"${name.replace(/["\\\x00-\x1f\x7f]/g, (c) => C_ESCAPES[c] ?? `\\${c.charCodeAt(0).toString(8).padStart(3, "0")}`)}"`
  : name);
