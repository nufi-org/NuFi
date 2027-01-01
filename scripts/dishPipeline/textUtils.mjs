// Linear-time text helpers shared by dish pipeline scripts.

/**
 * Remove HTML-like tags without a regular expression.
 * Matches the previous `<[^>]+>` replacement semantics.
 */
export function stripTags(value, replacement = "") {
  const text = String(value ?? "");
  let output = "";
  let index = 0;
  while (index < text.length) {
    const start = text.indexOf("<", index);
    if (start === -1) {
      output += text.slice(index);
      break;
    }
    const end = text.indexOf(">", start + 1);
    if (end === -1) {
      output += text.slice(index);
      break;
    }
    output += text.slice(index, start);
    output += end > start + 1 ? replacement : text.slice(start, end + 1);
    index = end + 1;
  }
  return output;
}

/** Deterministic UTF-16 code-unit comparator for Array.prototype.sort. */
export const compareStrings = (left, right) => {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
};
