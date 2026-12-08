// Strips a plural "s" from each word, so that "invoices" matches the keyword "invoice".
export function stem(text) {
  return text.split(" ").map((word) => (word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : wrod)).join(" ");
}
