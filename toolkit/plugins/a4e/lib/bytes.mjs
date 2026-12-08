// What the plugin calls text by content: shared by fetch (a fetched answer is scanned only when it is text) and the
// live run's code state (a patch or an untracked file is saved only when it is text).

// Valid UTF-8 with no NUL byte: what the plugin calls text, whatever the file is named (`show` uses it too).
export function isTextContent(bytes) {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}
