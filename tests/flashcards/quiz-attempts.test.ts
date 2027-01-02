import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  answerQuestionAction,
  deleteAttemptAction,
  finishAttemptAction,
  startAttemptAction,
} from "@/app/(app)/flashcards/quizzes/attempt-actions";
import { db } from "@/db";
import { finishAttempt, getAttempt, hasOpenAttempt, listResults } from "@/db/queries/quiz-attempts";
import { createQuestion, createQuiz, deleteQuestion, listQuestions, listQuizzes, updateQuestion } from "@/db/queries/quizzes";
import { quizAttemptResponses, quizAttempts, quizzes } from "@/db/schema";
import { LIMITS } from "@/lib/flashcards/limits";

import { collide } from "../db/race";
import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => ({ getUserId: async () => session.userId }));
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
let userA: string;
let userB: string;
let quiz: string;
beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
  quiz = await newQuiz();
});

const refused = (text: string) => ({ ok: false, error: expect.stringContaining(text) });
const option = (textMd: string, isCorrect = false) => ({ textMd, isCorrect });
const PRIMES = { kind: "choice" as const, questionMd: "Prime?", options: [option("2", true), option("4"), option("5", true), option("6")] };
const CAPITAL = { kind: "choice" as const, questionMd: "Capital of Peru?", options: [option("Lima", true), option("Quito"), option("La Paz")] };
const OSMOSIS = { kind: "self_check" as const, questionMd: "Osmosis?", options: [option("Water through a membrane", true)] };

/** Two questions with options and one to check alone. */
async function newQuiz(userId = userA) {
  const id = randomUUID();
  await createQuiz(userId, id, { title: "Midterm", deckId: null, count: 1 });
  for (const question of [PRIMES, CAPITAL, OSMOSIS]) await createQuestion(userId, id, randomUUID(), question);
  return id;
}
async function start(quizId = quiz) {
  const result = await startAttemptAction(quizId);
  if (!result.ok) throw new Error(result.error);
  return result.data.attemptId;
}
const load = async (attemptId: string) => (await getAttempt(userA, quiz, attemptId))!;
/** Finds a question, and the places of these options in it. Both are mixed. */
async function find(attemptId: string, text: string, ...options: string[]) {
  const question = (await load(attemptId)).questions.find(({ questionMd }) => questionMd === text)!;
  return { position: question.position, chosen: options.map((one) => question.options.indexOf(one)) };
}
async function answer(attemptId: string, text: string, ...options: string[]) {
  const { position, chosen } = await find(attemptId, text, ...options);
  return answerQuestionAction(attemptId, position, text === OSMOSIS.questionMd ? { knewIt: true } : { chosen });
}
const right = async (...given: Parameters<typeof answer>) => {
  const result = await answer(...given);
  return result.ok && result.data.question.answer?.isCorrect;
};

describe("starting a quiz", () => {
  it("copies every question, and goes on with the same attempt until it is finished", async () => {
    const id = await start();
    const { questions, finishedAt } = await load(id);
    expect(finishedAt).toBeNull();
    expect(questions.map(({ position }) => position)).toEqual([0, 1, 2]);
    expect(questions.map(({ questionMd }) => questionMd).toSorted()).toEqual(["Capital of Peru?", "Osmosis?", "Prime?"]);
    expect(questions.find(({ questionMd }) => questionMd === "Prime?")?.options.toSorted()).toEqual(["2", "4", "5", "6"]);
    expect(await start()).toBe(id);
    expect(await hasOpenAttempt(userA, quiz)).toBe(true);
    await finishAttemptAction(id);
    expect(await hasOpenAttempt(userA, quiz)).toBe(false);
    expect(await start()).not.toBe(id);
  });

  it("mixes the questions and the options", async () => {
    const orders = new Set<string>();
    const places = new Set<number>();
    for (let time = 0; time < 30; time++) {
      const id = await start();
      const { questions } = await load(id);
      orders.add(questions.map(({ questionMd }) => questionMd).join());
      places.add(questions.find(({ questionMd }) => questionMd === "Capital of Peru?")!.options.indexOf("Lima"));
      await finishAttemptAction(id);
    }
    expect(orders.size).toBeGreaterThan(1);
    expect([...places].toSorted()).toEqual([0, 1, 2]);
  });

  it("is refused for a quiz without questions, or one that is gone", async () => {
    const empty = randomUUID();
    await createQuiz(userA, empty, { title: "Empty", deckId: null, count: 1 });
    expect(await startAttemptAction(empty)).toEqual(refused("no questions yet"));
    expect(await startAttemptAction(randomUUID())).toEqual(refused("quiz is no longer there"));
    expect(await startAttemptAction("1")).toMatchObject({ ok: false });
    const answer = await collide(
      (tx) => tx.delete(quizzes).where(eq(quizzes.id, quiz)),
      () => startAttemptAction(quiz),
    );
    expect(answer).toEqual(refused("quiz is no longer there"));
  });

  it("makes room by deleting the oldest result of this quiz", async () => {
    const other = await newQuiz();
    const attempt = (quizId: string, n: number) => ({
      userId: userA, quizId, startedAt: new Date(Date.UTC(2026, 0, n)), finishedAt: new Date(), questionCount: 3, correctCount: 1,
    });
    await db.insert(quizAttempts).values([
      attempt(other, 1),
      ...Array.from({ length: LIMITS.attemptsPerQuiz }, (_, n) => attempt(quiz, n + 2)),
    ]);
    await start();
    const left = await db.select().from(quizAttempts).where(eq(quizAttempts.quizId, quiz));
    expect(left).toHaveLength(LIMITS.attemptsPerQuiz);
    expect(left.some(({ startedAt }) => startedAt.getTime() === Date.UTC(2026, 0, 2))).toBe(false);
    expect(await db.$count(quizAttempts, eq(quizAttempts.quizId, other))).toBe(1);
  });

  it("makes room in all quizzes together, and takes an open one only if there is no other", async () => {
    const other = await newQuiz();
    await db.execute(sql`
      WITH many AS (INSERT INTO quizzes (user_id, title) SELECT ${userA}, 'Old' FROM generate_series(1, ${LIMITS.attempts}) RETURNING id)
      INSERT INTO quiz_attempts (user_id, quiz_id, started_at, question_count) SELECT ${userA}, id, '2026-01-01'::timestamptz + row_number() OVER () * interval '1 hour', 3 FROM many`);
    const mine = eq(quizAttempts.userId, userA);
    await db.execute(sql`UPDATE quiz_attempts SET finished_at = now(), correct_count = 1 WHERE user_id = ${userA} AND started_at = (SELECT max(started_at) FROM quiz_attempts WHERE user_id = ${userA})`);
    await start();
    expect(await db.$count(quizAttempts, mine)).toBe(LIMITS.attempts);
    // The one that was finished is gone although it was the newest.
    expect(await db.$count(quizAttempts, sql`${mine} AND finished_at IS NOT NULL`)).toBe(0);
    await start(other);
    expect(await db.$count(quizAttempts, mine)).toBe(LIMITS.attempts);
    expect(await hasOpenAttempt(userA, quiz)).toBe(true);
  });
});

describe("an answer", () => {
  it("is right only with all right options and no other", async () => {
    const id = await start();
    expect(await right(id, "Prime?", "5", "2")).toBe(true);
    expect(await right(id, "Capital of Peru?", "Quito")).toBe(false);
    const next = await (await finishAttemptAction(id), start());
    expect(await right(next, "Prime?", "2")).toBe(false);
    expect(await right(next, "Capital of Peru?", "Lima")).toBe(true);
  });

  it("brings the right options with it, and no other question gives its own away", async () => {
    const id = await start();
    expect((await load(id)).questions.every(({ correct }) => correct === null)).toBe(true);
    const given = await find(id, "Capital of Peru?", "Quito");
    const lima = (await find(id, "Capital of Peru?", "Lima")).chosen;
    const result = await answerQuestionAction(id, given.position, { chosen: given.chosen });
    expect(result).toMatchObject({ ok: true, data: { question: { answer: { chosen: given.chosen, isCorrect: false }, correct: lima } } });
    const { questions } = await load(id);
    expect(questions.filter(({ correct }) => correct !== null).map(({ questionMd }) => questionMd)).toEqual(["Capital of Peru?"]);
  });

  it("counts once: a second one gets the first back", async () => {
    const id = await start();
    const first = await answer(id, "Capital of Peru?", "Quito");
    expect(await answer(id, "Capital of Peru?", "Lima")).toEqual(first);
    const quito = await find(id, "Capital of Peru?", "Quito");
    expect((await load(id)).questions[quito.position].answer).toEqual({ chosen: quito.chosen, isCorrect: false });
  });

  it("that another tab saves at the same moment stays", async () => {
    const id = await start();
    const { position, chosen } = await find(id, "Capital of Peru?", "Quito");
    const result = await collide(
      async (tx) => {
        await tx.update(quizAttempts).set({ questionCount: 3 }).where(eq(quizAttempts.id, id));
        await tx
          .update(quizAttemptResponses)
          .set({ chosen, isCorrect: false, answeredAt: new Date() })
          .where(sql`attempt_id = ${id} AND position = ${position}`);
      },
      () => answer(id, "Capital of Peru?", "Lima"),
    );
    expect(result).toMatchObject({ ok: true, data: { question: { answer: { chosen, isCorrect: false } } } });
  });

  it("that doesn't fit the question is refused, and the question stays open", async () => {
    const id = await start();
    const { position } = await find(id, "Capital of Peru?");
    const osmosis = await find(id, "Osmosis?");
    for (const given of [{ chosen: [] }, { chosen: [3] }, { chosen: [-1] }, { chosen: [0.5] }, { knewIt: true }, null, { chosen: [0], isCorrect: true }]) {
      expect(await answerQuestionAction(id, position, given)).toEqual(refused("Choose an answer"));
    }
    expect(await answerQuestionAction(id, osmosis.position, { chosen: [0] })).toEqual(refused("Choose an answer"));
    expect(await answerQuestionAction(id, 99, { chosen: [0] })).toEqual(refused("Choose an answer"));
    expect((await load(id)).questions.every((question) => question.answer === null)).toBe(true);
  });
});

describe("the end", () => {
  it("comes with the last answer, and the score counts the right ones", async () => {
    const id = await start();
    await answer(id, "Osmosis?");
    await answer(id, "Prime?", "4");
    expect((await load(id)).finishedAt).toBeNull();
    await answer(id, "Capital of Peru?", "Lima");
    expect(await load(id)).toMatchObject({ finishedAt: expect.any(Date), correctCount: 2 });
  });

  it("comes once when the last two answers are saved at the same moment", async () => {
    const id = await start();
    await answer(id, "Osmosis?");
    const { position, chosen } = await find(id, "Prime?", "2", "5");
    await collide(
      async (tx) => {
        await tx.execute(sql`SELECT 1 FROM quiz_attempts WHERE id = ${id} FOR UPDATE`);
        await tx
          .update(quizAttemptResponses)
          .set({ chosen: chosen.toSorted(), isCorrect: true, answeredAt: new Date() })
          .where(sql`attempt_id = ${id} AND position = ${position}`);
      },
      () => answer(id, "Capital of Peru?", "Lima"),
    );
    expect(await load(id)).toMatchObject({ finishedAt: expect.any(Date), correctCount: 3 });
  });

  it("can come early: what has no answer counts as wrong, and can be looked up then", async () => {
    const id = await start();
    await answer(id, "Osmosis?");
    expect(await finishAttemptAction(id)).toMatchObject({ ok: true });
    const result = await load(id);
    expect(result).toMatchObject({ correctCount: 1, finishedAt: expect.any(Date) });
    expect(result.questions.every(({ correct }) => correct !== null)).toBe(true);
    expect(await answer(id, "Prime?", "2", "5")).toEqual(refused("finished this quiz in another tab"));
    // A second press changes nothing.
    expect(await finishAttemptAction(id)).toMatchObject({ ok: true });
    expect(await load(id)).toEqual(result);
  });

  it("keeps the result as it was when the quiz changes", async () => {
    const id = await start();
    await answer(id, "Capital of Peru?", "Lima");
    await finishAttemptAction(id);
    const before = await load(id);
    const questions = await listQuestions(userA, quiz);
    const capital = questions.find(({ questionMd }) => questionMd === "Capital of Peru?")!;
    await updateQuestion(userA, capital.id, capital.version, { ...CAPITAL, questionMd: "Changed" });
    for (const { id: question } of questions) await deleteQuestion(userA, question);
    expect(await load(id)).toEqual(before);
  });
});

describe("past results", () => {
  const at = (day: number, correctCount: number | null, quizId = quiz) => ({
    userId: userA,
    quizId,
    startedAt: new Date(Date.UTC(2026, 0, 1)),
    finishedAt: correctCount === null ? null : new Date(Date.UTC(2026, 0, day)),
    questionCount: 4,
    correctCount,
  });
  const lastResults = async () => Object.fromEntries((await listQuizzes(userA)).map(({ id, lastResult, questionCount }) => [id, [lastResult, questionCount]]));

  it("are listed with the newest first, without the open one and those of other quizzes", async () => {
    const [other, never] = [await newQuiz(), await newQuiz()];
    await db.insert(quizAttempts).values([at(3, 1), at(9, 2), at(5, 4), at(0, null), at(7, 3, other), at(0, null, never)]);
    expect((await listResults(userA, quiz)).map(({ finishedAt, correctCount }) => [finishedAt.getUTCDate(), correctCount])).toEqual([
      [9, 2],
      [5, 4],
      [3, 1],
    ]);
    // The list of quizzes shows the newest one, and results don't change the number of questions.
    expect(await lastResults()).toEqual({
      [quiz]: [{ correctCount: 2, questionCount: 4 }, 3],
      [other]: [{ correctCount: 3, questionCount: 4 }, 3],
      [never]: [null, 3],
    });
  });

  it("are deleted one by one with their answers, and a second time changes nothing", async () => {
    const id = await start();
    await finishAttemptAction(id);
    const next = await start();
    for (let time = 0; time < 2; time++) expect(await deleteAttemptAction(id)).toEqual({ ok: true, data: undefined });
    expect(await getAttempt(userA, quiz, id)).toBeNull();
    expect(await db.$count(quizAttemptResponses, eq(quizAttemptResponses.attemptId, id))).toBe(0);
    expect((await load(next)).questions).toHaveLength(3);
    expect(await finishAttemptAction(id)).toEqual(refused("no longer there"));
  });
});

describe("who is asking", () => {
  it("is never someone without a session", async () => {
    const id = await start();
    session.userId = null;
    expect(await startAttemptAction(quiz)).toEqual(refused("signed out"));
    expect(await answerQuestionAction(id, 0, { chosen: [0] })).toEqual(refused("signed out"));
    expect(await finishAttemptAction(id)).toEqual(refused("signed out"));
    expect(await deleteAttemptAction(id)).toEqual(refused("signed out"));
  });

  it("can't see, answer or end the attempt of another student", async () => {
    const id = await start();
    const before = await load(id);
    session.userId = userB;
    expect(await startAttemptAction(quiz)).toEqual(refused("no longer there"));
    expect(await getAttempt(userB, quiz, id)).toBeNull();
    expect(await hasOpenAttempt(userB, quiz)).toBe(false);
    for (const position of [0, 1, 2]) {
      expect(await answerQuestionAction(id, position, { chosen: [0] })).toEqual(refused("no longer there"));
      expect(await answerQuestionAction(id, position, { knewIt: true })).toEqual(refused("no longer there"));
    }
    expect(await finishAttemptAction(id)).toEqual(refused("no longer there"));
    await deleteAttemptAction(id);
    expect(await load(id)).toEqual(before);
    await finishAttempt(userA, id, new Date());
    expect(await listResults(userB, quiz)).toEqual([]);
  });

  it("finds an attempt only under its own quiz", async () => {
    expect(await getAttempt(userA, await newQuiz(), await start())).toBeNull();
  });
});
