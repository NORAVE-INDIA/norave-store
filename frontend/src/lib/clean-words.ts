const EDGES = /^[\s\u200c\u200d]+|[\s\u200c\u200d]+$/g;

/**
 * Words as the store API keeps them (cleanWords in internal/checkout): an accent typed as its own sign joined to its
 * letter, control and invisible signs dropped except the joiners that hold joined emoji and some Indian letters
 * together, each line with one space between words and its ends trimmed, at most one empty line between paragraphs.
 * Used for gift notes and reviews, so the count here is the store's.
 */
export function cleanWords(s: string): string {
  return s
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]|[^\P{Cf}\u200c\u200d]/gu, "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").replace(EDGES, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
