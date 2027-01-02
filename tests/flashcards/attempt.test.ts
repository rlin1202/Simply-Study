import { describe, expect, it } from "vitest";

import { forStudent, isRight, nextOpen, percentText, type AttemptQuestion } from "@/lib/flashcards/attempt";

const option = (textMd: string, isCorrect = false) => ({ textMd, isCorrect });
const primes = [option("2", true), option("4"), option("5", true)];

it.each([
  { chosen: [0, 2], right: true },
  { chosen: [2, 0], right: true },
  { chosen: [0], right: false },
  { chosen: [0, 1, 2], right: false },
  { chosen: [1], right: false },
  { chosen: [], right: false },
])("$chosen of two right options is $right", ({ chosen, right }) => {
  expect(isRight(primes, chosen)).toBe(right);
});

describe("what the browser gets", () => {
  const question = { position: 0, kind: "choice" as const, questionMd: "Which are prime?", options: primes, chosen: null, isCorrect: null };

  it("doesn't say which options are right before the answer", () => {
    const sent = forStudent(question, false);
    expect(sent).toEqual({
      position: 0, kind: "choice", questionMd: "Which are prime?", options: ["2", "4", "5"], hasSeveral: true, answer: null, correct: null,
    });
    expect(JSON.stringify(sent)).not.toMatch(/isCorrect/);
  });

  it("says it after the answer, and for all questions after the end", () => {
    expect(forStudent({ ...question, chosen: [1], isCorrect: false }, false)).toMatchObject({
      answer: { chosen: [1], isCorrect: false }, correct: [0, 2],
    });
    expect(forStudent(question, true)).toMatchObject({ answer: null, correct: [0, 2] });
  });
});

it("the next question is the next one without an answer, and after the last one the first", () => {
  const questions = [false, true, false, true].map((isAnswered, position) => ({
    position, answer: isAnswered ? { chosen: [0], isCorrect: true } : null,
  })) as AttemptQuestion[];
  expect(nextOpen(questions, -1)).toBe(0);
  expect(nextOpen(questions, 0)).toBe(2);
  expect(nextOpen(questions, 2)).toBe(0);
  expect(nextOpen(questions.slice(0, 2), 0)).toBeNull();
});

it("only a perfect result says 100%", () => {
  expect([percentText(8, 12), percentText(29, 50), percentText(199, 200), percentText(3, 3), percentText(0, 0)]).toEqual(["66%", "58%", "99%", "100%", "0%"]);
});
