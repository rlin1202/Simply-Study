import { and, asc, count, desc, eq, isNotNull, max, sql } from "drizzle-orm";

import { db } from "@/db";
import { lockForUser } from "@/db/locks";
import { flashcardDecks, flashcards, quizAttempts, quizQuestions, quizzes } from "@/db/schema";
import { versionOf } from "@/db/version";
import { generateQuestions } from "@/lib/flashcards/generate";
import type { QuestionInput } from "@/lib/flashcards/input";
import { LIMITS } from "@/lib/flashcards/limits";
import { keyBetween } from "@/lib/tasks/position";

import { isFull } from "./storage";

export type Quiz = { id: string; title: string; deckName: string | null };
export type QuizWithCount = Quiz & {
  questionCount: number;
  /** The newest result, or null while there is none. */
  lastResult: { correctCount: number; questionCount: number } | null;
};
export type Question = QuestionInput & {
  id: string;
  /** Changes with the question. `updateQuestion` compares it. */
  version: string;
};

const inOwnDeck = and(
  eq(flashcardDecks.userId, quizzes.userId),
  eq(flashcardDecks.id, quizzes.deckId),
);

/** The student's quizzes, the newest first. O(questions), which has a limit, and read from an index. */
export async function listQuizzes(userId: string): Promise<QuizWithCount[]> {
  const last = db
    .selectDistinctOn([quizAttempts.quizId], {
      userId: quizAttempts.userId,
      quizId: quizAttempts.quizId,
      correctCount: quizAttempts.correctCount,
      questionCount: quizAttempts.questionCount,
    })
    .from(quizAttempts)
    .where(and(eq(quizAttempts.userId, userId), isNotNull(quizAttempts.finishedAt)))
    .orderBy(quizAttempts.quizId, desc(quizAttempts.finishedAt), desc(quizAttempts.id))
    .as("last");
  const rows = await db
    .select({
      id: quizzes.id,
      title: quizzes.title,
      deckName: flashcardDecks.name,
      questionCount: count(quizQuestions.id),
      lastCorrect: last.correctCount,
      lastOf: last.questionCount,
    })
    .from(quizzes)
    .leftJoin(flashcardDecks, inOwnDeck)
    .leftJoin(
      quizQuestions,
      and(eq(quizQuestions.userId, quizzes.userId), eq(quizQuestions.quizId, quizzes.id)),
    )
    .where(eq(quizzes.userId, userId))
    .leftJoin(last, and(eq(last.userId, quizzes.userId), eq(last.quizId, quizzes.id)))
    .groupBy(quizzes.id, flashcardDecks.id, last.correctCount, last.questionCount)
    .orderBy(desc(quizzes.createdAt), desc(quizzes.id));
  return rows.map(({ lastCorrect, lastOf, ...quiz }) => ({
    ...quiz,
    lastResult: lastCorrect === null || lastOf === null ? null : { correctCount: lastCorrect, questionCount: lastOf },
  }));
}

export async function getQuiz(userId: string, quizId: string): Promise<Quiz | null> {
  const [quiz] = await db
    .select({ id: quizzes.id, title: quizzes.title, deckName: flashcardDecks.name })
    .from(quizzes)
    .leftJoin(flashcardDecks, inOwnDeck)
    .where(ownQuiz(userId, quizId));
  return quiz ?? null;
}

/** The questions of a quiz with their answers, in order. For the page that edits them. */
export async function listQuestions(userId: string, quizId: string): Promise<Question[]> {
  const rows = await db
    .select({
      id: quizQuestions.id,
      kind: quizQuestions.kind,
      questionMd: quizQuestions.questionMd,
      options: quizQuestions.options,
    })
    .from(quizQuestions)
    .where(and(eq(quizQuestions.userId, userId), eq(quizQuestions.quizId, quizId)))
    .orderBy(asc(sql`${quizQuestions.position} COLLATE "C"`), asc(quizQuestions.id));
  return rows.map((row) => ({ ...row, version: versionOfQuestion(row) }));
}

/**
 * Makes a quiz, with questions from a deck if there is one. `quizId` comes from the form: if the
 * answer to the first try got lost, the second finds the quiz and only gives it the title.
 */
export async function createQuiz(
  userId: string,
  quizId: string,
  { title, deckId, count }: { title: string; deckId: string | null; count: number },
): Promise<"saved" | "full" | "deck-missing" | "deck-empty"> {
  return db.transaction(async (tx) => {
    // So that many requests at once may not get past the limit.
    await lockForUser(tx, "flashcards", userId);
    const again = await tx.update(quizzes).set({ title }).where(ownQuiz(userId, quizId));
    if (again.rowCount === 1) return "saved";
    if (await isFull(userId, "quizzes", tx)) return "full";

    const questions = [];
    if (deckId) {
      // Both keep another tab from deleting what the new rows will point at.
      const [deck] = await tx
        .select({ id: flashcardDecks.id })
        .from(flashcardDecks)
        .where(and(eq(flashcardDecks.userId, userId), eq(flashcardDecks.id, deckId)))
        .for("key share");
      if (!deck) return "deck-missing";
      const cards = await tx
        .select({ id: flashcards.id, frontMd: flashcards.frontMd, backMd: flashcards.backMd })
        .from(flashcards)
        .where(and(eq(flashcards.userId, userId), eq(flashcards.deckId, deckId)))
        .for("key share");
      if (cards.length === 0) return "deck-empty";
      questions.push(...generateQuestions(cards, count));
    }

    await tx.insert(quizzes).values({ id: quizId, userId, deckId, title });
    let position: string | null = null;
    const rows = questions.map((question) => {
      position = keyBetween(position, null);
      return { ...question, userId, quizId, position };
    });
    if (rows.length > 0) await tx.insert(quizQuestions).values(rows);
    return "saved";
  });
}

export async function renameQuiz(userId: string, quizId: string, title: string): Promise<boolean> {
  const { rowCount } = await db.update(quizzes).set({ title }).where(ownQuiz(userId, quizId));
  return rowCount === 1;
}

/** Deletes a quiz with its questions and results. */
export async function deleteQuiz(userId: string, quizId: string): Promise<boolean> {
  const { rowCount } = await db.delete(quizzes).where(ownQuiz(userId, quizId));
  return rowCount === 1;
}

/** Adds a question at the end. As in createCard, a second try saves the text that is in the form by then. */
export async function createQuestion(
  userId: string,
  quizId: string,
  questionId: string,
  input: QuestionInput,
): Promise<"saved" | "quiz-missing" | "quiz-full"> {
  return db.transaction(async (tx) => {
    // Two at once would both get the same place, or the last one that is free.
    await lockForUser(tx, "flashcards", userId);
    const again = await tx
      .update(quizQuestions)
      .set(input)
      .where(and(ownQuestion(userId, questionId), eq(quizQuestions.quizId, quizId)));
    if (again.rowCount === 1) return "saved";

    const [quiz] = await tx
      .select({ id: quizzes.id })
      .from(quizzes)
      .where(ownQuiz(userId, quizId))
      .for("key share");
    if (!quiz) return "quiz-missing";
    const [{ questions, last }] = await tx
      .select({
        questions: count(),
        last: max(sql<string>`${quizQuestions.position} COLLATE "C"`),
      })
      .from(quizQuestions)
      .where(and(eq(quizQuestions.userId, userId), eq(quizQuestions.quizId, quizId)));
    if (questions >= LIMITS.questionsPerQuiz) return "quiz-full";
    await tx
      .insert(quizQuestions)
      .values({ id: questionId, userId, quizId, ...input, position: keyBetween(last, null) });
    return "saved";
  });
}

/** Saves the form if the question is still as it was when the form loaded it. */
export async function updateQuestion(
  userId: string,
  questionId: string,
  version: string,
  input: QuestionInput,
): Promise<"saved" | "missing" | "changed"> {
  return db.transaction(async (tx) => {
    const [question] = await tx
      .select({
        kind: quizQuestions.kind,
        questionMd: quizQuestions.questionMd,
        options: quizQuestions.options,
      })
      .from(quizQuestions)
      .where(ownQuestion(userId, questionId))
      .for("update");
    if (!question) return "missing";
    // The answer to the first try got lost, and this is the second.
    if (versionOfQuestion(question) === versionOfQuestion(input)) return "saved";
    if (versionOfQuestion(question) !== version) return "changed";
    await tx.update(quizQuestions).set(input).where(ownQuestion(userId, questionId));
    return "saved";
  });
}

/** Results keep their copy of it. */
export async function deleteQuestion(userId: string, questionId: string): Promise<boolean> {
  const { rowCount } = await db.delete(quizQuestions).where(ownQuestion(userId, questionId));
  return rowCount === 1;
}

/** Without the names of the fields, because Postgres gives them back in another order. */
const versionOfQuestion = ({ kind, questionMd, options }: QuestionInput) =>
  versionOf([kind, questionMd, options.map(({ textMd, isCorrect }) => [textMd, isCorrect])]);

const ownQuiz = (userId: string, quizId: string) =>
  and(eq(quizzes.userId, userId), eq(quizzes.id, quizId));
const ownQuestion = (userId: string, questionId: string) =>
  and(eq(quizQuestions.userId, userId), eq(quizQuestions.id, questionId));
