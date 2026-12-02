import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { inventories, isBinary, isText } from "./files.js";

export class FingerprintError extends Error {
  constructor(message) {
    super(message);
    this.name = "FingerprintError";
  }
}

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

// Text is hashed as a reader sees it: no leading byte-order mark, and every line break (CRLF or
// a lone CR) is LF. Done on bytes so no decoding step can alter the content.
function normalizeText(bytes) {
  let start = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  const out = Buffer.allocUnsafe(bytes.length - start);
  let n = 0;
  for (let i = start; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x0d) {
      out[n++] = 0x0a;
      if (bytes[i + 1] === 0x0a) i++;
    } else {
      out[n++] = b;
    }
  }
  return out.subarray(0, n);
}

// The one artifact-hashing function. Every hash of a contribution file uses it, so a file checked
// out with CRLF on Windows hashes the same as its LF copy on Linux.
export function hashFile(abs) {
  const bytes = readFileSync(abs);
  return sha256(isText(abs) ? normalizeText(bytes) : bytes);
}

export function manifest(contributionDir) {
  return inventories(contributionDir).fingerprint.map((file) => {
    if (file.symlink) throw new FingerprintError(`${file.path}: a symbolic link cannot be fingerprinted`);
    if (!isText(file.path) && !isBinary(file.path)) {
      throw new FingerprintError(`${file.path}: this file name is not allowed in a contribution`);
    }
    return { path: file.path, sha256: hashFile(file.abs) };
  });
}

export function fingerprint(contributionDir) {
  const body = "a4e-fingerprint v1\n" + manifest(contributionDir).map((e) => `${e.path}\0${e.sha256}\n`).join("");
  return "v1:" + sha256(body);
}
