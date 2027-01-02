import { describe, expect, it } from "vitest";

import { inOrder, pickRandom, shuffle } from "@/lib/flashcards/order";

describe("a random order", () => {
  it("has every item once, and leaves the list as it was", () => {
    const list = ["a", "b", "c", "d", "e"];
    for (let time = 0; time < 50; time++) expect(shuffle(list).toSorted()).toEqual(list);
    expect(list).toEqual(["a", "b", "c", "d", "e"]);
    expect(shuffle([])).toEqual([]);
  });

  it("is each as likely as any other", () => {
    // Every pair of random numbers once stands for all there can be: 3 places, then 2, then 1.
    const seen = new Map<string, number>();
    for (const first of [0, 1, 2]) {
      for (const second of [0, 1]) {
        const numbers = [first / 3, second / 2, 0];
        const order = shuffle(["a", "b", "c"], () => numbers.shift()!).join("");
        seen.set(order, (seen.get(order) ?? 0) + 1);
      }
    }
    expect([...seen.keys()].sort()).toEqual(["abc", "acb", "bac", "bca", "cab", "cba"]);
  });

  it("picks as many different ones as asked, or all there are", () => {
    for (let time = 0; time < 50; time++) expect(new Set(pickRandom(["a", "b", "c", "d"], 3)).size).toBe(3);
    expect(pickRandom(["a", "b"], 5).toSorted()).toEqual(["a", "b"]);
    // The largest number there can be must not reach past the end.
    expect(pickRandom(["a", "b", "c"], 2, () => 1 - Number.EPSILON)).toEqual(["c", "a"]);
  });
});

it("a list keeps its order when items go and come meanwhile", () => {
  const items = ["new", "a", "b", "c"].map((id) => ({ id }));
  expect(inOrder(items, ["c", "gone", "a", "b"]).map(({ id }) => id)).toEqual(["c", "a", "b", "new"]);
});
