import type { QuestionKind, QuestionOption } from "@/db/schema";

/** An answer as it is stored, and null while there is none. */
type Stored = {
  position: number;
  kind: QuestionKind;
  questionMd: string;
  options: QuestionOption[];
  chosen: number[] | null;
  isCorrect: boolean | null;
};

/** A question of an attempt as the student may see it. */
export type AttemptQuestion = {
  position: number;
  kind: QuestionKind;
  questionMd: string;
  options: string[];
  /** Whether more than one option is right. The form then lets the student choose several. */
  hasSeveral: boolean;
  /** Null until it is answered. */
  answer: { chosen: number[]; isCorrect: boolean } | null;
  /** The places of the right options. Null while the student could still be helped by them. */
  correct: number[] | null;
};

/** `chosen` are places in the options. All right ones and no other have to be among them. O(options). */
export function isRight(options: readonly QuestionOption[], chosen: readonly number[]): boolean {
  const picked = new Set(chosen);
  return options.every(({ isCorrect }, place) => isCorrect === picked.has(place));
}

/**
 * Leaves out which options are right until the question is answered or the attempt has ended. What is
 * sent to the browser can be read there, also when the page doesn't show it.
 *
 * The one option of a question to check alone is sent at once. The student decides when to look.
 */
export function forStudent(question: Stored, isFinished: boolean): AttemptQuestion {
  const { position, kind, questionMd, options, chosen, isCorrect } = question;
  const correct = options.flatMap((option, place) => (option.isCorrect ? [place] : []));
  return {
    position,
    kind,
    questionMd,
    options: options.map(({ textMd }) => textMd),
    hasSeveral: correct.length > 1,
    answer: chosen && { chosen, isCorrect: isCorrect === true },
    correct: chosen || isFinished ? correct : null,
  };
}

/** The place of the next question without an answer, after `position` and then from the start. O(n). */
export function nextOpen(questions: readonly AttemptQuestion[], position: number): number | null {
  const open = questions.filter((question) => !question.answer && question.position !== position);
  return (open.find((question) => question.position > position) ?? open[0])?.position ?? null;
}

/** "67%". Multiplied first, because 29 / 50 * 100 is a little less than 58. A result that isn't perfect never says 100%. */
export const percentText = (correct: number, all: number): string =>
  `${all === 0 ? 0 : Math.floor((correct * 100) / all)}%`;
