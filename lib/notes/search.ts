/** More than anyone types, and few enough words that looking for all of them stays quick. */
export const MAX_QUERY_LENGTH = 100;

/** What is searched for: each word once. Empty if nothing but spaces was typed. */
export function searchWords(query: string): string[] {
  const text = query.slice(0, MAX_QUERY_LENGTH).replaceAll("\0", "").normalize("NFC");
  return [...new Set(text.split(/\s+/).filter(Boolean))];
}

/** Cuts a text into what matches one of the words and what is between. O(text × words). */
export function splitAtWords(text: string, words: string[]): { text: string; isMatch: boolean }[] {
  if (words.length === 0) return [{ text, isMatch: false }];
  // The longest first, or "note" would leave the end of "notebook" out.
  const signs = [...words]
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"));
  // With one group around everything, every second part is a match.
  return text
    .split(new RegExp(`(${signs.join("|")})`, "iu"))
    .map((part, i) => ({ text: part, isMatch: i % 2 === 1 }))
    .filter((part) => part.text !== "");
}
