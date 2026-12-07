// One spelling for a folder, whatever way it was typed (Task 61 fix round 5). On Windows (and macOS) a folder can be
// reached by names that are not the ones its parent lists: another case (A4E-Clean-Runs for a4e-clean-runs) or an
// 8.3 short name (A4E-CL~1). git names files by what the folders list, so a path typed in another form does not match
// git's paths as text, and a clean run started through one was not recognised as its own fresh folder (it recorded
// dirty: false, its files left out). So folders are told apart by file identity (the device and the file number,
// read with statSync's bigint form), never by the text of a path.
//
// canonicalPath(abs) gives each part of `abs` the name its parent folder lists for the same entry (by identity, the
// entry itself, so a junction and the folder it leads to are told apart), so the case and the long name are the ones
// on disk. A part listed as typed is kept, which is every part on a file system that tells cases apart and has no
// short names. A link (or a junction) is kept as the link, never resolved: the spelling changes, never where the path
// leads. A part that does not exist, or whose identity cannot be read or
// is not unique, ends the walk: the rest is kept as typed. The drive (or a subst drive) is kept as typed.
//
// pathBelow(folder, abs) finds the folder above `abs` (or `abs` itself) that is `folder` by identity and returns
// `abs`'s path below it, "/"-separated ("" for `folder` itself), or null: for a top spelled otherwise than the path
// below it (a subst drive, a short name above it).
import { lstatSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join, parse, relative, sep } from "node:path";

// The identity of `path`, or null: a device and a file number, the number non-zero. `follow` reads what a link
// leads to; without it a link is its own entry (a junction and the folder it leads to are two entries).
function identityOf(path, follow = true) {
  try {
    const s = (follow ? statSync : lstatSync)(path, { bigint: true });
    return s.ino === 0n ? null : { dev: s.dev, ino: s.ino };
  } catch {
    return null;
  }
}

const same = (a, b) => a !== null && b !== null && a.dev === b.dev && a.ino === b.ino;

// The name `parent` lists for the folder or file `typed` (its child as typed) names, or null when none is found. The
// likeliest names are tried first: the same letters in another case, then names sharing the first two letters (an
// 8.3 name keeps them), then the rest.
function listedName(parent, typed) {
  const want = identityOf(join(parent, typed), false);
  if (want === null) return null;
  let entries;
  try {
    entries = readdirSync(parent);
  } catch {
    return null;
  }
  const lower = typed.toLowerCase();
  const head = lower.slice(0, 2);
  const rank = (name) => {
    const l = name.toLowerCase();
    return l === lower ? 0 : l.slice(0, 2) === head ? 1 : 2;
  };
  const found = entries.filter((name) => name !== typed).sort((a, b) => rank(a) - rank(b))
    .filter((name) => same(identityOf(join(parent, name), false), want));
  return found.length === 1 ? found[0] : null;
}

export function canonicalPath(abs) {
  // The common case: the path is its own real path as the native resolver gives it (which reads the names on disk),
  // so every part is spelled as listed and none is a link. A path through a link is walked: the link's own name may
  // be typed in another case, which resolving it would hide.
  try {
    if (realpathSync.native(abs) === abs) return abs;
  } catch {
    // a part is missing: the parts that exist are still spelled as listed
  }
  const { root } = parse(abs);
  const parts = relative(root, abs).split(sep).filter(Boolean);
  let at = root;
  for (let i = 0; i < parts.length; i++) {
    let names;
    try {
      names = readdirSync(at);
    } catch {
      return join(at, ...parts.slice(i));
    }
    if (names.includes(parts[i])) {
      at = join(at, parts[i]);
      continue;
    }
    const listed = listedName(at, parts[i]);
    if (listed === null) return join(at, ...parts.slice(i));
    at = join(at, listed);
  }
  return at;
}

export function pathBelow(folder, abs) {
  const want = identityOf(folder);
  if (want === null) return null;
  const below = [];
  for (let at = abs; ; at = dirname(at)) {
    if (same(identityOf(at), want)) return below.reverse().join("/");
    if (dirname(at) === at) return null;
    below.push(at.slice(dirname(at).length).replace(/^[\\/]+/, ""));
  }
}
