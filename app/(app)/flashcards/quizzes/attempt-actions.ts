"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { answerQuestion, deleteAttempt, finishAttempt, startAttempt } from "@/db/queries/quiz-attempts";
import { getUserId } from "@/lib/auth/session";
import type { AttemptQuestion } from "@/lib/flashcards/attempt";
import { idSchema } from "@/lib/flashcards/input";
import { LIMITS } from "@/lib/flashcards/limits";

import { DONE, fail, QUIZ_GONE, SIGNED_OUT, type Result } from "../result";

const ATTEMPT_GONE = "These answers are no longer there. They may have been deleted in another tab.";

/** Smallint in the database, and no quiz has as many questions. */
const placeSchema = z.int().min(0).max(1_000);
const answerSchema = z.union([
  z.strictObject({ chosen: z.array(placeSchema).max(LIMITS.maxOptions) }),
  z.strictObject({ knewIt: z.boolean() }),
]);

/** Returns the id of the attempt to go on with, which is the open one if there is one. */
export async function startAttemptAction(quizId: unknown): Promise<Result<{ attemptId: string }>> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(quizId);
  if (!id.success) return fail(QUIZ_GONE);

  const attempt = await startAttempt(userId, id.data);
  if (attempt === "quiz-missing") return fail(QUIZ_GONE);
  if (attempt === "quiz-empty") return fail("This quiz has no questions yet.");
  // The page of the quiz stays behind, and its button has to say "Continue".
  refresh();
  return { ok: true, data: { attemptId: attempt.id } };
}

/** Returns the question with the right options, and with the first answer if this isn't it. */
export async function answerQuestionAction(
  attemptId: unknown,
  position: unknown,
  given: unknown,
): Promise<Result<{ question: AttemptQuestion }>> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const input = z
    .object({ attemptId: idSchema, position: placeSchema, given: answerSchema })
    .safeParse({ attemptId, position, given });
  if (!input.success) return fail("Choose an answer first.");

  const outcome = await answerQuestion(userId, input.data.attemptId, input.data.position, input.data.given, new Date());
  if (outcome === "missing") return fail(ATTEMPT_GONE);
  if (outcome === "invalid") return fail("Choose an answer first.");
  if (outcome === "finished") {
    // Shows the result, which another tab has asked for.
    refresh();
    return fail("You finished this quiz in another tab.");
  }
  if (outcome.isFinished) refresh();
  return { ok: true, data: { question: outcome.question } };
}

export async function finishAttemptAction(attemptId: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(attemptId);
  if (!id.success) return fail(ATTEMPT_GONE);
  if ((await finishAttempt(userId, id.data, new Date())) === "missing") return fail(ATTEMPT_GONE);
  refresh();
  return DONE;
}

/** One that is gone already counts as deleted, because the student has what they asked for. */
export async function deleteAttemptAction(attemptId: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(attemptId);
  if (id.success) await deleteAttempt(userId, id.data);
  refresh();
  return DONE;
}
