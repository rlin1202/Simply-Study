import { plainText } from "@/lib/rich-text/markdown";

const EXCERPT_LENGTH = 140;
// Room for the Markdown that is removed. It also bounds the work, however long the text is.
const EXCERPT_SOURCE_LENGTH = 1000;

const wordSegmenter = new Intl.Segmenter("en", { granularity: "word" });

/**
 * Counts words in any script, including Chinese and Japanese, which put no spaces between words.
 * Punctuation, formatting and the addresses of links do not count. O(n) in the length of the text.
 */
export function countWords(text: string): number {
  let count = 0;
  for (const { isWordLike } of wordSegmenter.segment(plainText(text))) if (isWordLike) count++;
  return count;
}

/**
 * The start of a Markdown text on one line, for a list. It removes the common marks only; it is
 * not a Markdown parser, and its result must still be escaped like any other text.
 */
export function excerptOf(markdown: string): string {
  const line = plainText(markdown.slice(0, EXCERPT_SOURCE_LENGTH))
    .replace(/^ {0,3}(```|~~~).*$/gm, "")
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, "$1")
    .replace(/\*\*|__|~~|`/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Split by code point, so an emoji is never cut in half.
  const characters = Array.from(line);
  if (characters.length <= EXCERPT_LENGTH) return line;
  return `${characters.slice(0, EXCERPT_LENGTH).join("").trimEnd()}…`;
}
