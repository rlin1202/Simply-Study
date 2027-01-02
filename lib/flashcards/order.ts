/** A number from 0 up to but not including 1, as from Math.random. Tests pass their own. */
export type Random = () => number;

/**
 * The first `count` items of a random order, each order as likely as any other (Fisher-Yates, which
 * can stop early). `items` stays as it is. O(n) for the copy, and O(count) steps.
 */
export function pickRandom<T>(items: readonly T[], count: number, random: Random = Math.random): T[] {
  const rest = [...items];
  const end = Math.min(count, rest.length);
  for (let i = 0; i < end; i++) {
    const other = i + Math.floor(random() * (rest.length - i));
    [rest[i], rest[other]] = [rest[other], rest[i]];
  }
  return rest.slice(0, end);
}

export const shuffle = <T>(items: readonly T[], random?: Random): T[] =>
  pickRandom(items, items.length, random);

/**
 * The items in the order of `ids`. One that is gone is left out, and a new one comes last, so nobody
 * loses their place when the list changes meanwhile. O(n).
 */
export function inOrder<T extends { id: string }>(items: readonly T[], ids: readonly string[]): T[] {
  const rest = new Map(items.map((item) => [item.id, item]));
  const known = ids.flatMap((id) => {
    const item = rest.get(id);
    rest.delete(id);
    return item ?? [];
  });
  return [...known, ...rest.values()];
}

/**
 * Where the item with this id is in `items`, which `inOrder` made from `ids`. If it is gone, this is
 * the place of the first one that came after it. O(n).
 */
export function placeOf(items: readonly { id: string }[], ids: readonly string[], id: string): number {
  const places = new Map(items.map((item, place) => [item.id, place]));
  const own = places.get(id);
  if (own !== undefined) return own;
  const known = ids.indexOf(id);
  const next = known < 0 ? undefined : ids.slice(known + 1).find((later) => places.has(later));
  if (next !== undefined) return places.get(next)!;
  // New ones stand after all that were known.
  return ids.filter((one) => places.has(one)).length;
}
