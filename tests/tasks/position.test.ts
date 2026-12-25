import { describe, expect, it } from "vitest";

import { keyBetween } from "@/lib/tasks/position";

/** The same rule as the CHECK constraint on `tasks.position`. */
const isStorable = (key: string) => key.length > 0 && !key.endsWith("0");

describe("keyBetween", () => {
  it.each([
    [null, null, "V"],
    ["V", null, "W"],
    [null, "V", "U"],
    ["a", "c", "b"],
    ["a", "b", "aV"],
    ["z", null, "z1"],
    [null, "1", "0z"],
    ["a", "a1", "a0V"],
    ["az", "b", "azV"],
  ])("puts a key between %s and %s", (before, after, expected) => {
    expect(keyBetween(before, after)).toBe(expected);
  });

  it("keeps order and stays storable through 2,000 inserts at varied places", () => {
    const keys: string[] = [];
    // A fixed sequence, so a failure can be repeated.
    let seed = 7;
    for (let i = 0; i < 2000; i++) {
      seed = (seed * 48271) % 2147483647;
      const at = seed % (keys.length + 1);
      const key = keyBetween(keys[at - 1] ?? null, keys[at] ?? null);
      expect(isStorable(key)).toBe(true);
      keys.splice(at, 0, key);
    }
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys].sort((a, b) => (a < b ? -1 : 1))).toEqual(keys);
  });

  it("grows by about one character per 61 cards added at either end", () => {
    let last: string | null = null;
    let first: string | null = null;
    for (let i = 0; i < 610; i++) {
      last = keyBetween(last, null);
      first = keyBetween(null, first);
    }
    expect(last!.length).toBeLessThanOrEqual(11);
    expect(first!.length).toBeLessThanOrEqual(11);
  });

  it("still finds room after 500 inserts into the same gap", () => {
    let after = "b";
    for (let i = 0; i < 500; i++) {
      const key = keyBetween("a", after);
      expect(key > "a" && key < after && isStorable(key)).toBe(true);
      after = key;
    }
  });

  it.each([
    ["b", "a"],
    ["a", "a"],
    ["a0", null],
    ["", null],
    [null, "a-b"],
  ])("rejects %j and %j", (before, after) => {
    expect(() => keyBetween(before, after)).toThrow();
  });
});
