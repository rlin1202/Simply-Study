"use server";

import { refresh } from "next/cache";

import {
  createQuestion,
  createQuiz,
  deleteQuestion,
  deleteQuiz,
  renameQuiz,
  updateQuestion,
} from "@/db/queries/quizzes";
import { getUserId } from "@/lib/auth/session";
import { idSchema, newQuizSchema, questionInputSchema, quizTitleSchema } from "@/lib/flashcards/input";
import { LIMITS } from "@/lib/flashcards/limits";
import { fullMessage } from "@/lib/storage-limits";

import { DECK_GONE, DONE, fail, QUIZ_GONE, SIGNED_OUT, type Result } from "../result";

/* Quizzes and their questions, with the same rules as the actions of decks and cards. */

const QUESTION_GONE = "This question is no longer there. It may have been deleted in another tab.";
const QUESTION_CHANGED =
  "This question was changed in another tab or on another device. Copy what you need, then close this and open the question again.";

/** `quizId` is a new one from the form. */
export async function createQuizAction(quizId: unknown, values: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(quizId);
  if (!id.success) return fail(QUIZ_GONE);
  const input = newQuizSchema.safeParse(values);
  if (!input.success) return refused(input.error.issues[0]);

  const outcome = await createQuiz(userId, id.data, input.data);
  if (outcome === "full") return fail(fullMessage("quizzes"));
  if (outcome === "deck-missing") return fail(DECK_GONE, "deckId");
  if (outcome === "deck-empty") return fail("This deck has no cards to make questions from.", "deckId");
  // The form leads to the page of the new quiz, and Back from there to this list.
  refresh();
  return DONE;
}

export async function renameQuizAction(quizId: unknown, title: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(quizId);
  if (!id.success) return fail(QUIZ_GONE);
  const input = quizTitleSchema.safeParse(title);
  if (!input.success) return fail(input.error.issues[0].message);
  if (!(await renameQuiz(userId, id.data, input.data))) return fail(QUIZ_GONE);
  refresh();
  return DONE;
}

/** One that another tab has deleted counts as deleted, because the student has what they asked for. */
export async function deleteQuizAction(quizId: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(quizId);
  if (id.success) await deleteQuiz(userId, id.data);
  // No refresh: the page of the quiz would say that it is missing before the student has left it.
  return DONE;
}

/** `questionId` is a new one from the form. */
export async function createQuestionAction(
  quizId: unknown,
  questionId: unknown,
  values: unknown,
): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const [quiz, question] = [idSchema.safeParse(quizId), idSchema.safeParse(questionId)];
  if (!quiz.success || !question.success) return fail(QUIZ_GONE);
  const input = questionInputSchema.safeParse(values);
  if (!input.success) return refused(input.error.issues[0]);

  const outcome = await createQuestion(userId, quiz.data, question.data, input.data);
  if (outcome === "quiz-missing") return fail(QUIZ_GONE);
  if (outcome === "quiz-full") {
    return fail(`A quiz has room for ${LIMITS.questionsPerQuiz} questions. Start another one for the rest.`);
  }
  refresh();
  return DONE;
}

/** `version` comes from `listQuestions`. */
export async function updateQuestionAction(
  questionId: unknown,
  version: unknown,
  values: unknown,
): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(questionId);
  if (!id.success) return fail(QUESTION_GONE);
  const input = questionInputSchema.safeParse(values);
  if (!input.success) return refused(input.error.issues[0]);

  // Anything that is not a version matches none, so it can't be used to skip the check.
  const outcome = await updateQuestion(userId, id.data, String(version), input.data);
  if (outcome === "missing") return fail(QUESTION_GONE);
  if (outcome === "changed") return fail(QUESTION_CHANGED);
  refresh();
  return DONE;
}

export async function deleteQuestionAction(questionId: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(questionId);
  if (id.success) await deleteQuestion(userId, id.data);
  refresh();
  return DONE;
}

/** The field is "title", "questionMd", "options" or the place of an option, such as "options.2". */
const refused = ({ message, path }: { message: string; path: PropertyKey[] }) =>
  fail(message, path.slice(0, 2).join("."));
