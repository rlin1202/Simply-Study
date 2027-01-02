import type { QuestionKind, QuestionOption } from "@/db/schema";
import { plainText } from "@/lib/rich-text/markdown";

import { pickRandom, shuffle, type Random } from "./order";

/** Three wrong options and the right one. */
const WRONG_OPTIONS = 3;

type Card = { id: string; frontMd: string; backMd: string };
export type GeneratedQuestion = {
  flashcardId: string;
  kind: QuestionKind;
  questionMd: string;
  options: QuestionOption[];
};

/** Two texts that a student would read as the same answer: "**Thymine**" and "thymine. ". */
export function sameTextKey(markdown: string): string {
  // "3. Oktober" is the third item of a list, and its text alone would be the same as that of "7. Oktober".
  const number = /^\s*(\d+)[.)]\s/.exec(markdown)?.[1] ?? "";
  const text = plainText(markdown).normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  // Without the full stop at the end, but "?" alone stays.
  return `${number} ${text.replace(/[\s.,;:!?…]+$/, "") || text}`;
}

/**
 * Makes up to `count` questions, each from another card. The front asks, its back is the right
 * option, and the backs of other cards are the wrong ones.
 *
 * A wrong option must really be wrong. So it never says the same as the right one, and it is never
 * the back of a card with the same front, which would be a right answer too. If that leaves fewer
 * than three, the student checks the answer alone.
 *
 * O(cards + count * cards) time and O(cards) space. Both have a limit, which makes that 25,000 steps.
 */
export function generateQuestions(
  cards: readonly Card[],
  count: number,
  random: Random = Math.random,
): GeneratedQuestion[] {
  /** One back for each answer there is, by what it says. */
  const answers = new Map<string, string>();
  const answersOfFront = new Map<string, Set<string>>();
  const keyed = cards.map((card) => ({ card, front: sameTextKey(card.frontMd), back: sameTextKey(card.backMd) }));
  for (const { card, front, back } of keyed) {
    if (!answers.has(back)) answers.set(back, card.backMd);
    answersOfFront.set(front, (answersOfFront.get(front) ?? new Set()).add(back));
  }

  return pickRandom(keyed, count, random).map(({ card, front }) => {
    const right = answersOfFront.get(front)!;
    const wrong = pickRandom([...answers.keys()].filter((key) => !right.has(key)), WRONG_OPTIONS, random);
    const answer = { textMd: card.backMd, isCorrect: true };
    const question = { flashcardId: card.id, questionMd: card.frontMd };
    if (wrong.length < WRONG_OPTIONS) return { ...question, kind: "self_check", options: [answer] };
    const options = [answer, ...wrong.map((key) => ({ textMd: answers.get(key)!, isCorrect: false }))];
    return { ...question, kind: "choice", options: shuffle(options, random) };
  });
}
