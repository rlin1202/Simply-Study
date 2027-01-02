import { describe, expect, it } from "vitest";

import { generateQuestions, sameTextKey } from "@/lib/flashcards/generate";

const cards = (...pairs: [front: string, back: string][]) =>
  pairs.map(([frontMd, backMd], n) => ({ id: `card-${n}`, frontMd, backMd }));
const capitals = cards(["France", "Paris"], ["Spain", "Madrid"], ["Italy", "Rome"], ["Japan", "Tokyo"], ["Peru", "Lima"]);
/** Chance decides, so a rule has to hold every time. */
const TIMES = 200;

describe("questions from a deck", () => {
  it("ask for different cards, with the back of the card and three other ones", () => {
    for (let time = 0; time < TIMES; time++) {
      const questions = generateQuestions(capitals, 3);
      expect(new Set(questions.map(({ flashcardId }) => flashcardId)).size).toBe(3);
      for (const { kind, flashcardId, questionMd, options } of questions) {
        const card = capitals.find(({ id }) => id === flashcardId)!;
        expect([kind, questionMd]).toEqual(["choice", card.frontMd]);
        expect(options.filter(({ isCorrect }) => isCorrect)).toEqual([{ textMd: card.backMd, isCorrect: true }]);
        expect(new Set(options.map(({ textMd }) => textMd)).size).toBe(4);
        expect(capitals.map(({ backMd }) => backMd)).toEqual(expect.arrayContaining(options.map(({ textMd }) => textMd)));
      }
    }
  });

  it("have the right answer in every place", () => {
    const places = Array.from({ length: TIMES }, () => generateQuestions(capitals, 1)[0].options.findIndex(({ isCorrect }) => isCorrect));
    expect(new Set(places)).toEqual(new Set([0, 1, 2, 3]));
  });

  it("use every card once when there are fewer than asked for", () => {
    const ids = generateQuestions(capitals, 50).map(({ flashcardId }) => flashcardId);
    expect(ids.toSorted()).toEqual(capitals.map(({ id }) => id));
    expect(generateQuestions([], 5)).toEqual([]);
  });

  it("never offer an answer that says the same as the right one", () => {
    const deck = cards(
      ["Base beside adenine", "**Thymine**"], ["Base in DNA but not in RNA", " thymine"],
      ["Two", "Guanine"], ["Three", "Cytosine"], ["Four", "Uracil"],
    );
    for (let time = 0; time < TIMES; time++) {
      for (const { options } of generateQuestions(deck, 5)) {
        expect(new Set(options.map(({ textMd }) => sameTextKey(textMd))).size).toBe(4);
      }
    }
  });

  it("never offer the other right answer of two cards that ask the same", () => {
    const deck = cards(
      ["A prime number", "2"], ["a *prime* number", "3"],
      ["Two", "4"], ["Three", "6"], ["Four", "8"],
    );
    for (let time = 0; time < TIMES; time++) {
      const question = generateQuestions(deck, 5).find(({ flashcardId }) => flashcardId === "card-0")!;
      expect(question.options.map(({ textMd }) => textMd).toSorted()).toEqual(["2", "4", "6", "8"]);
    }
  });

  it("are checked by the student where there are fewer than three wrong answers", () => {
    const deck = cards(["One", "1"], ["Two", "2"], ["Three", "3"], ["Uno", "1"]);
    expect(generateQuestions(deck, 1, () => 0)).toEqual([
      { flashcardId: "card-0", kind: "self_check", questionMd: "One", options: [{ textMd: "1", isCorrect: true }] },
    ]);
    // One more answer is enough.
    const larger = [...deck, { id: "card-4", frontMd: "Four", backMd: "4" }];
    expect(generateQuestions(larger, 5).map(({ kind }) => kind)).toEqual(Array(5).fill("choice"));
  });
});

it("two texts are the same for a reader whatever their case, spaces, formatting and kind of accent", () => {
  expect(sameTextKey("**Café**\n\n au   lait ")).toBe(sameTextKey("cafe\u0301 au lait"));
  expect(sameTextKey("H2O")).not.toBe(sameTextKey("H2O2"));
  expect(sameTextKey("Thymine.")).toBe(sameTextKey("thymine"));
  expect(sameTextKey("?")).not.toBe(sameTextKey("!"));
  // Markdown reads these as items of a list, and leaves the number out of the text.
  expect(sameTextKey("3. Oktober")).not.toBe(sameTextKey("7. Oktober"));
});
