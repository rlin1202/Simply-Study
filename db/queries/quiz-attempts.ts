import { and, asc, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { lockForUser, type Transaction } from "@/db/locks";
import { quizAttemptResponses, quizAttempts, quizQuestions, quizzes } from "@/db/schema";
import { forStudent, isRight, type AttemptQuestion } from "@/lib/flashcards/attempt";
import { LIMITS } from "@/lib/flashcards/limits";
import { shuffle } from "@/lib/flashcards/order";

export type Attempt = {
  id: string;
  finishedAt: Date | null;
  /** Null until it is finished. */
  correctCount: number | null;
  questions: AttemptQuestion[];
};
/** The score of a finished attempt. */
export type Result = { id: string; finishedAt: Date; correctCount: number; questionCount: number };
/** What the student says: the places of the options, or whether they knew it. */
export type GivenAnswer = { chosen: number[] } | { knewIt: boolean };

/**
 * Opens the attempt that isn't finished, or starts one with a copy of every question, mixed, with
 * mixed options. The copy keeps a result as it was when the quiz is changed later.
 */
export async function startAttempt(
  userId: string,
  quizId: string,
): Promise<{ id: string } | "quiz-missing" | "quiz-empty"> {
  return db.transaction(async (tx) => {
    // Two tabs must not both find none that is open, or both take the last free place.
    await lockForUser(tx, "flashcards", userId);
    const [open] = await tx
      .select({ id: quizAttempts.id })
      .from(quizAttempts)
      .where(and(ofQuiz(userId, quizId), isNull(quizAttempts.finishedAt)));
    if (open) return open;

    // Both keep another tab from deleting what the copies will point at.
    const [quiz] = await tx
      .select({ id: quizzes.id })
      .from(quizzes)
      .where(and(eq(quizzes.userId, userId), eq(quizzes.id, quizId)))
      .for("key share");
    if (!quiz) return "quiz-missing";
    const questions = await tx
      .select({
        questionId: quizQuestions.id,
        kind: quizQuestions.kind,
        questionMd: quizQuestions.questionMd,
        options: quizQuestions.options,
      })
      .from(quizQuestions)
      .where(and(eq(quizQuestions.userId, userId), eq(quizQuestions.quizId, quizId)))
      .for("key share");
    if (questions.length === 0) return "quiz-empty";

    await makeRoom(tx, userId, ofQuiz(userId, quizId), LIMITS.attemptsPerQuiz);
    await makeRoom(tx, userId, eq(quizAttempts.userId, userId), LIMITS.attempts);
    const [attempt] = await tx
      .insert(quizAttempts)
      .values({ userId, quizId, questionCount: questions.length })
      .returning({ id: quizAttempts.id });
    await tx.insert(quizAttemptResponses).values(
      shuffle(questions).map((question, position) => ({
        ...question,
        userId,
        attemptId: attempt.id,
        position,
        options: shuffle(question.options),
      })),
    );
    return attempt;
  });
}

/**
 * Deletes as many of `which` as it takes for one more to fit: finished ones first, the oldest of
 * them before newer ones. Its caller has the lock.
 */
async function makeRoom(tx: Transaction, userId: string, which: SQL | undefined, limit: number) {
  const tooMany = (await tx.$count(quizAttempts, which)) - limit + 1;
  if (tooMany <= 0) return;
  const oldest = tx
    .select({ id: quizAttempts.id })
    .from(quizAttempts)
    .where(which)
    .orderBy(sql`${quizAttempts.finishedAt} IS NULL`, asc(quizAttempts.startedAt), asc(quizAttempts.id))
    .limit(tooMany);
  await tx
    .delete(quizAttempts)
    .where(and(eq(quizAttempts.userId, userId), inArray(quizAttempts.id, oldest)));
}

/** An attempt at this quiz. Right options are only in it where the student may see them. */
export async function getAttempt(
  userId: string,
  quizId: string,
  attemptId: string,
): Promise<Attempt | null> {
  const [attempt] = await db
    .select({
      id: quizAttempts.id,
      finishedAt: quizAttempts.finishedAt,
      correctCount: quizAttempts.correctCount,
    })
    .from(quizAttempts)
    .where(and(ofQuiz(userId, quizId), eq(quizAttempts.id, attemptId)));
  if (!attempt) return null;
  const rows = await db
    .select()
    .from(quizAttemptResponses)
    .where(ofAttempt(userId, attemptId))
    .orderBy(asc(quizAttemptResponses.position));
  return { ...attempt, questions: rows.map((row) => forStudent(row, attempt.finishedAt !== null)) };
}

/** Whether there is an attempt at this quiz that isn't finished. */
export async function hasOpenAttempt(userId: string, quizId: string): Promise<boolean> {
  return (await db.$count(quizAttempts, and(ofQuiz(userId, quizId), isNull(quizAttempts.finishedAt)))) > 0;
}

/** The finished attempts at a quiz, the newest first. There are never more than `attemptsPerQuiz`. */
export async function listResults(userId: string, quizId: string): Promise<Result[]> {
  const rows = await db
    .select({
      id: quizAttempts.id,
      finishedAt: quizAttempts.finishedAt,
      correctCount: quizAttempts.correctCount,
      questionCount: quizAttempts.questionCount,
    })
    .from(quizAttempts)
    .where(and(ofQuiz(userId, quizId), isNotNull(quizAttempts.finishedAt)))
    .orderBy(desc(quizAttempts.finishedAt), desc(quizAttempts.id));
  return rows.map((row) => ({ ...row, finishedAt: row.finishedAt!, correctCount: row.correctCount! }));
}

/** Deletes an attempt with its answers. */
export async function deleteAttempt(userId: string, attemptId: string): Promise<boolean> {
  const { rowCount } = await db.delete(quizAttempts).where(ownAttempt(userId, attemptId));
  return rowCount === 1;
}

/**
 * Grades an answer and saves it. Only the first one counts, so a second press or another tab gets
 * that one back. The last answer also ends the attempt.
 */
export async function answerQuestion(
  userId: string,
  attemptId: string,
  position: number,
  given: GivenAnswer,
  now: Date,
): Promise<{ question: AttemptQuestion; isFinished: boolean } | "missing" | "finished" | "invalid"> {
  return db.transaction(async (tx) => {
    // Answers wait for each other, or two at once would both see one that is missing.
    const attempt = await lockAttempt(tx, userId, attemptId);
    if (!attempt) return "missing";
    const own = and(ofAttempt(userId, attemptId), eq(quizAttemptResponses.position, position));
    const [question] = await tx.select().from(quizAttemptResponses).where(own);
    if (!question) return "invalid";
    const wasFinished = attempt.finishedAt !== null;
    if (question.chosen) return { question: forStudent(question, wasFinished), isFinished: wasFinished };
    if (wasFinished) return "finished";

    const answer = gradeAnswer(question, given);
    if (!answer) return "invalid";
    await tx.update(quizAttemptResponses).set({ ...answer, answeredAt: now }).where(own);
    const open = await tx.$count(
      quizAttemptResponses,
      and(ofAttempt(userId, attemptId), isNull(quizAttemptResponses.chosen)),
    );
    if (open === 0) await finish(tx, userId, attemptId, now);
    return { question: forStudent({ ...question, ...answer }, open === 0), isFinished: open === 0 };
  });
}

/** Ends an attempt early. Questions without an answer count as wrong. */
export async function finishAttempt(
  userId: string,
  attemptId: string,
  now: Date,
): Promise<"finished" | "missing"> {
  return db.transaction(async (tx) => {
    const attempt = await lockAttempt(tx, userId, attemptId);
    if (!attempt) return "missing";
    if (!attempt.finishedAt) await finish(tx, userId, attemptId, now);
    return "finished";
  });
}

async function lockAttempt(tx: Transaction, userId: string, attemptId: string) {
  const [attempt] = await tx
    .select({ finishedAt: quizAttempts.finishedAt })
    .from(quizAttempts)
    .where(ownAttempt(userId, attemptId))
    .for("update");
  return attempt;
}

async function finish(tx: Transaction, userId: string, attemptId: string, now: Date) {
  const correctCount = await tx.$count(
    quizAttemptResponses,
    and(ofAttempt(userId, attemptId), eq(quizAttemptResponses.isCorrect, true)),
  );
  await tx.update(quizAttempts).set({ finishedAt: now, correctCount }).where(ownAttempt(userId, attemptId));
}

/** Null if the answer doesn't fit the question. */
function gradeAnswer(
  { kind, options }: Pick<typeof quizAttemptResponses.$inferSelect, "kind" | "options">,
  given: GivenAnswer,
): { chosen: number[]; isCorrect: boolean } | null {
  if (kind === "self_check") return "knewIt" in given ? { chosen: [], isCorrect: given.knewIt } : null;
  if (!("chosen" in given)) return null;
  const chosen = [...new Set(given.chosen)].sort((a, b) => a - b);
  if (chosen.length === 0 || chosen.some((place) => place >= options.length)) return null;
  return { chosen, isCorrect: isRight(options, chosen) };
}

const ofQuiz = (userId: string, quizId: string) =>
  and(eq(quizAttempts.userId, userId), eq(quizAttempts.quizId, quizId));
const ownAttempt = (userId: string, attemptId: string) =>
  and(eq(quizAttempts.userId, userId), eq(quizAttempts.id, attemptId));
const ofAttempt = (userId: string, attemptId: string) =>
  and(eq(quizAttemptResponses.userId, userId), eq(quizAttemptResponses.attemptId, attemptId));
