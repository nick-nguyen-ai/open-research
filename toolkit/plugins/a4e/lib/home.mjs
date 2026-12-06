// The home folder's path in what a run record would publish (ruling N1, stage 2 review I2): a path such as
// C:/Users/<name> or /home/<name> names the author. The live run wrapper (lib/run.mjs) refuses it in the command, the
// setup command, the run input's values and the outputs, and writes it as ~ in the runtime line; record mode
// (lib/record.mjs) refuses it in the run input given with --from. One place holds every form the path can take.
import { realpathSync } from "node:fs";
import { posix, win32 } from "node:path";

// The characters that end a path inside a word or a command line: a separator, a space, a quote, a shell operator,
// a list separator (PATH) or a URL's query or fragment.
const PATH_END = /[/\s"'`;:,|&<>()?#]/;

export const realOrSelf = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

// The home folder's path in every form it can take in a word, a command line or a printed line, as one pattern (global),
// or null for a home folder that is a filesystem root (some containers), which holds every path and so is never looked
// for. The forms: the home path and, when a link leads to it, its real path (on the system this runs on); on Windows
// each with "/" or "\" as separator and with its drive as Git Bash (/c/users/ada), Cygwin (/cygdrive/c/...) and WSL
// (/mnt/c/...) write it. Case is ignored on Windows and macOS, whose file systems ignore it. A form matches only when
// a path separator or the end of a word follows, so /home/ada is not found in /home/adam.
function homePattern(home, platform) {
  const win = platform === "win32";
  const paths = win ? win32 : posix;
  const resolved = paths.resolve(home);
  if (paths.dirname(resolved) === resolved) return null;
  const homes = [resolved];
  const real = platform === process.platform ? realOrSelf(resolved) : resolved;
  if (real !== resolved && paths.dirname(real) !== real) homes.push(real);
  const forms = new Set();
  for (const path of homes) {
    const slashed = (win ? path.replaceAll("\\", "/") : path).replace(/\/+$/, "");
    forms.add(slashed);
    const drive = win ? /^([a-z]):(\/.*)$/i.exec(slashed) : null;
    if (drive) for (const mount of ["", "/cygdrive", "/mnt"]) forms.add(`${mount}/${drive[1]}${drive[2]}`);
  }
  // On Windows a separator may also be written doubled, as JSON, YAML and many languages escape "\" (C:\\Users\\ada).
  const alternatives = [...forms].sort((a, b) => b.length - a.length)
    .map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("/", win ? "(?:[\\\\/]|\\\\\\\\)" : "/"));
  const end = win ? `[\\\\${PATH_END.source.slice(1, -1)}]` : PATH_END.source;
  return new RegExp(`(?:${alternatives.join("|")})(?=${end}|$)`, win || platform === "darwin" ? "gi" : "g");
}

// True when `text` holds the home folder's path in any of its forms (homePattern).
export function holdsHome(text, home, platform = process.platform) {
  const pattern = homePattern(home, platform);
  return pattern !== null && String(text).search(pattern) !== -1;
}

// True when any string `value` holds (a mapping's keys too, a number as written) holds the home folder's path: a
// value is checked as each of its strings will be recorded, not as YAML or JSON would escape it.
export function valueHoldsHome(value, home, platform = process.platform) {
  const texts = (v) => (v !== null && typeof v === "object"
    ? Object.entries(v).flatMap(([k, inner]) => [...(Array.isArray(v) ? [] : [k]), ...texts(inner)])
    : [String(v)]);
  return texts(value).some((t) => holdsHome(t, home, platform));
}

// The numbers (from 1) of the lines of `text` that hold the home folder's path, in any of its forms.
export function homeLines(text, home, platform = process.platform) {
  const pattern = homePattern(home, platform);
  if (pattern === null) return [];
  return String(text).split(/\r\n|\r|\n/).flatMap((line, i) => (line.search(pattern) === -1 ? [] : [i + 1]));
}

// `text` with the home folder's path, in any of its forms (homePattern), written as ~.
export function withoutHome(text, home, platform = process.platform) {
  const pattern = homePattern(home, platform);
  return pattern === null ? text : text.replace(pattern, "~");
}

// The kind a safety finding names for the home folder's path (never the path itself).
export const HOME_KIND = "the path of your home folder";
