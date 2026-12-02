import { createHash } from "node:crypto";
import { closeSync, openSync, readSync } from "node:fs";
import { inventories, isBinary, isText } from "./files.js";

export class FingerprintError extends Error {
  constructor(message) {
    super(message);
    this.name = "FingerprintError";
  }
}

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

// Text is hashed as a reader sees it: no leading byte-order mark (hashFile drops it), and every line
// break (CRLF or a lone CR) is LF. Done on bytes so no decoding step can alter the content. A CR as the
// last byte becomes LF, so a caller holds back a final CR whose next byte is not known yet.
function normalizeLineBreaks(bytes) {
  const out = Buffer.allocUnsafe(bytes.length);
  let n = 0;
  for (let i = 0; i < bytes.length; i++) {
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

const CHUNK_BYTES = 1024 * 1024;

// The one artifact-hashing function. Every hash of a contribution file uses it, so a file checked
// out with CRLF on Windows hashes the same as its LF copy on Linux. It reads the file in chunks, so a
// file of any size is hashed without being held in memory; the digest is that of the normalised text over the
// whole file (text) or of the raw bytes (anything else).
export function hashFile(abs) {
  const text = isText(abs);
  const hash = createHash("sha256");
  const chunk = Buffer.allocUnsafe(CHUNK_BYTES);
  const fd = openSync(abs, "r");
  try {
    let first = true;
    let carry = Buffer.alloc(0); // bytes held back: a possible start of the BOM, or a CR whose next byte decides
    for (;;) {
      const n = readSync(fd, chunk, 0, CHUNK_BYTES, null);
      if (!text) {
        if (n === 0) break;
        hash.update(chunk.subarray(0, n));
        continue;
      }
      let bytes = Buffer.concat([carry, chunk.subarray(0, n)]);
      const end = n === 0;
      if (first) {
        if (bytes.length < 3 && !end) {
          carry = bytes;
          continue;
        }
        if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) bytes = bytes.subarray(3);
        first = false;
      }
      // A final CR is held back until the next byte shows whether it starts a CRLF.
      carry = !end && bytes.length > 0 && bytes[bytes.length - 1] === 0x0d ? bytes.subarray(bytes.length - 1) : Buffer.alloc(0);
      hash.update(normalizeLineBreaks(bytes.subarray(0, bytes.length - carry.length)));
      if (end) break;
    }
  } finally {
    closeSync(fd);
  }
  return hash.digest("hex");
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
