// The one way the a4e command runs git: in someone's project (history and code-version, read only) and in the
// platform clone (submit, which also switches branches, stages, commits, fetches and pushes there). A repository's
// config and .gitattributes are untrusted, so no call may run a program they name: no hook (commit and push too), no
// file-system monitor, no filter driver once safeFilters has run. history and code-version never write to the
// repository; submit writes only the branch, the index entries and the commit it makes, and its fetch and push are the
// only calls that reach another repository (git.transfer).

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
// there). A pager is not reached: git's output is not a terminal and no call prints a diff.
export const GIT_GUARDS = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "core.quotepath=off", "-c", "color.ui=never",
  "-c", "log.follow=false", "-c", "log.showRoot=true", "-c", "diff.relative=false"];
export const GIT_GUARD_ENV = { GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "none", GIT_TERMINAL_PROMPT: "0", GIT_NO_REPLACE_OBJECTS: "1", LC_ALL: "C" };

// The transports git.transfer allows (submit's fetch and push to the platform repository's origin): https and ssh for
// a real host, file for a local repository (tests and evaluations). ext:: (which runs a command) and plain http are
// never allowed. What a transport itself runs comes from the person's own git setup: a credential helper for https,
// the ssh command for ssh.
export const TRANSFER_PROTOCOLS = "https:ssh:file";

// Returns git(args, input?) that runs `git -C <dir>` with the guards and resolves to its standard output,
// git.withStderr(args) that resolves to { stdout, stderr } (for warnings git prints on success), and git.transfer(args)
// for the only calls that reach another repository (submit's fetch, ls-remote and push): the same guards, with
// GIT_ALLOW_PROTOCOL set to TRANSFER_PROTOCOLS in place of none.
export function guardedGit(exec, dir) {
  let filterGuards = [];
  // `input`, when given, goes to git's standard input.
  const run = (gitArgs, input, env = {}) => exec("git", ["-C", dir, ...GIT_GUARDS, ...filterGuards, ...gitArgs], {
    env: { ...process.env, ...GIT_GUARD_ENV, ...env }, maxBuffer: 64 * 1024 * 1024, ...(input === undefined ? {} : { input })
  });
  const git = async (gitArgs, input) => String((await run(gitArgs, input)).stdout);
  git.withStderr = async (gitArgs) => {
    const r = await run(gitArgs);
    return { stdout: String(r.stdout), stderr: String(r.stderr ?? "") };
  };
  git.transfer = async (gitArgs) => String((await run(gitArgs, undefined, { GIT_ALLOW_PROTOCOL: TRANSFER_PROTOCOLS })).stdout);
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
