/**
 * Sort keys for cards. A key is text, and there is always room for another between two keys,
 * so moving a card writes one row, O(1), instead of renumbering its column, O(n).
 *
 * Read a key as a fraction in base 62: "V" is about 0.5 and "VV" is a little more. A key never
 * ends in "0", because "V" and "V0" are the same fraction and nothing would fit between them.
 *
 * The digits are in ASCII order, so `<` here and `COLLATE "C"` in Postgres sort keys the same way.
 */
const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;
const VALID_KEY = /^[0-9A-Za-z]*[1-9A-Za-z]$/;

/**
 * Returns a key that sorts after `before` and before `after`. Pass null for an open end.
 *
 * O(k) time and space, where k is the length of the longer key. Adding to one end of a list
 * makes keys one character longer about every 61 cards. Always inserting in the same gap is
 * the worst case, at one character about every 6 cards.
 */
export function keyBetween(before: string | null, after: string | null): string {
  if (before !== null && !VALID_KEY.test(before)) throw new Error(`Invalid key "${before}"`);
  if (after !== null && !VALID_KEY.test(after)) throw new Error(`Invalid key "${after}"`);
  if (before !== null && after !== null && before >= after) {
    throw new Error(`"${before}" does not sort before "${after}"`);
  }

  let key = "";
  let hasUpperLimit = after !== null;

  for (let i = 0; ; i++) {
    // A key that has ended continues as zeros, like 0.5 and 0.500.
    const low = before !== null && i < before.length ? DIGITS.indexOf(before[i]) : 0;
    const high = hasUpperLimit && after !== null ? DIGITS.indexOf(after[i]) : BASE;

    if (high - low > 1) return key + DIGITS[pickBetween(low, high, before, after)];

    key += DIGITS[low];
    // Once the new key has a smaller digit than `after`, any further digits keep it smaller.
    if (high > low) hasUpperLimit = false;
  }
}

/** Steps by one at the ends of a list, because halving the gap would lengthen keys sooner. */
function pickBetween(
  low: number,
  high: number,
  before: string | null,
  after: string | null,
): number {
  if (before !== null && after === null) return low + 1;
  if (before === null && after !== null) return high - 1;
  return Math.floor((low + high) / 2);
}
