import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createQuestionAction,
  createQuizAction,
  deleteQuestionAction,
  deleteQuizAction,
  renameQuizAction,
  updateQuestionAction,
} from "@/app/(app)/flashcards/quizzes/actions";
import { db } from "@/db";
import { createCard, createDeck, deleteDeck, listCards } from "@/db/queries/flashcards";
import { getQuiz, listQuestions, listQuizzes } from "@/db/queries/quizzes";
import { flashcardDecks, flashcards, quizQuestions, quizzes } from "@/db/schema";
import { LIMITS } from "@/lib/flashcards/limits";
import { MAX_PER_USER } from "@/lib/storage-limits";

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
beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
});

const OK = { ok: true, data: undefined };
const refused = (text: string, field?: string) => ({ ok: false, error: expect.stringContaining(text), ...(field && { field }) });
const option = (textMd: string, isCorrect = false) => ({ textMd, isCorrect });
const ask = (questionMd: string, options = [option("Yes", true), option("No")]) => ({ kind: "choice", questionMd, options });

async function newDeck(cards = 5, userId = userA) {
  const id = randomUUID();
  await createDeck(userId, id, `Deck ${id}`.slice(0, 20));
  for (let n = 1; n <= cards; n++) await createCard(userId, id, randomUUID(), { frontMd: `Front ${n}`, backMd: `Back ${n}` });
  return id;
}
async function newQuiz(title = "Midterm", deckId: string | null = null, count = 20) {
  const id = randomUUID();
  expect(await createQuizAction(id, { title, deckId, count })).toEqual(OK);
  return id;
}
async function newQuestion(quizId: string, text = "Question") {
  const id = randomUUID();
  expect(await createQuestionAction(quizId, id, ask(text))).toEqual(OK);
  return id;
}
const texts = async (quizId: string) => (await listQuestions(userA, quizId)).map(({ questionMd }) => questionMd);

describe("a quiz", () => {
  it("is made from as many cards as asked, and the deck stays as it is", async () => {
    const deck = await newDeck(6);
    const before = await listCards(userA, deck);
    const quiz = await newQuiz("Midterm", deck, 4);
    const questions = await listQuestions(userA, quiz);
    expect(questions).toHaveLength(4);
    for (const { kind, options } of questions) expect([kind, options.length]).toEqual(["choice", 4]);
    const rows = await db.select().from(quizQuestions).where(eq(quizQuestions.quizId, quiz));
    expect(before.map(({ id }) => id)).toEqual(expect.arrayContaining(rows.map(({ flashcardId }) => flashcardId)));
    expect(await listCards(userA, deck)).toEqual(before);
  });

  it("can start without a deck, and outlives the one it was made from", async () => {
    const deck = await newDeck(2);
    const [fromDeck, empty] = [await newQuiz("From a deck", deck), await newQuiz("By hand")];
    expect(await listQuizzes(userA)).toEqual([
      { id: empty, title: "By hand", deckName: null, questionCount: 0, lastResult: null },
      { id: fromDeck, title: "From a deck", deckName: expect.stringMatching(/^Deck/), questionCount: 2, lastResult: null },
    ]);
    await deleteDeck(userA, deck);
    expect(await getQuiz(userA, fromDeck)).toEqual({ id: fromDeck, title: "From a deck", deckName: null });
    expect(await listQuestions(userA, fromDeck)).toHaveLength(2);
  });

  it("is added once when the answer to the first try got lost, also when it was the last that fits", async () => {
    const deck = await newDeck(3);
    const rows = Array.from({ length: MAX_PER_USER.quizzes - 1 }, () => ({ userId: userA, title: "Old" }));
    await db.insert(quizzes).values(rows);
    const id = await newQuiz("Midtrem", deck);
    expect(await createQuizAction(id, { title: "Midterm", deckId: deck, count: 20 })).toEqual(OK);
    expect(await getQuiz(userA, id)).toMatchObject({ title: "Midterm" });
    expect(await listQuestions(userA, id)).toHaveLength(3);
    expect(await createQuizAction(randomUUID(), { title: "One more", deckId: null, count: 1 })).toEqual(
      refused("limit of 200 quizzes"),
    );
  });

  it("is refused without a title, and from a deck that is empty or gone", async () => {
    const create = (values: object) => createQuizAction(randomUUID(), { title: "Quiz", deckId: null, count: 5, ...values });
    expect(await create({ title: " " })).toEqual(refused("Enter a title", "title"));
    expect(await create({ title: "a".repeat(LIMITS.quizTitle + 1) })).toEqual(refused("60 characters", "title"));
    expect(await create({ deckId: await newDeck(0) })).toEqual(refused("no cards", "deckId"));
    expect(await create({ deckId: randomUUID() })).toEqual(refused("deck is no longer there", "deckId"));
    for (const count of [0, LIMITS.questionsPerQuiz + 1, 1.5, "5"]) expect(await create({ count })).toMatchObject({ ok: false });
    expect(await listQuizzes(userA)).toEqual([]);
  });

  it("is refused while another tab deletes its deck, and leaves out a card that is being deleted", async () => {
    const deck = await newDeck(2);
    const from = () => createQuizAction(randomUUID(), { title: "Quiz", deckId: deck, count: 5 });
    const [card] = await listCards(userA, deck);
    expect(await collide((tx) => tx.delete(flashcards).where(eq(flashcards.id, card.id)), from)).toEqual(OK);
    const [quiz] = await listQuizzes(userA);
    expect(quiz.questionCount).toBe(1);
    expect(await collide((tx) => tx.delete(flashcardDecks).where(eq(flashcardDecks.id, deck)), from)).toEqual(
      refused("deck is no longer there", "deckId"),
    );
  });

  it("is renamed, and deleted with its questions", async () => {
    const [id, other] = [await newQuiz("Midterm"), await newQuiz("Final")];
    await newQuestion(id);
    await newQuestion(other);
    expect(await renameQuizAction(id, "Chapter 7")).toEqual(OK);
    expect(await renameQuizAction(id, "")).toEqual(refused("Enter a title"));
    expect(await getQuiz(userA, id)).toMatchObject({ title: "Chapter 7" });
    for (let time = 0; time < 2; time++) expect(await deleteQuizAction(id)).toEqual(OK);
    expect((await listQuizzes(userA)).map(({ title, questionCount }) => [title, questionCount])).toEqual([["Final", 1]]);
    expect(await renameQuizAction(id, "Back")).toEqual(refused("quiz is no longer there"));
  });
});

describe("a question", () => {
  it.each([["AA", "Aa"], ["mg", "Mg"], ["3. Oktober", "7. Oktober"]])("can have both %s and %s as options", async (one, other) => {
    const quiz = await newQuiz("Midterm");
    const input = { kind: "choice", questionMd: "Which one?", options: [option(one, true), option(other)] };
    expect(await createQuestionAction(quiz, randomUUID(), input)).toEqual(OK);
  });

  it("is added at the end, after the ones from the cards", async () => {
    const quiz = await newQuiz("Midterm", await newDeck(2));
    for (const text of ["One", "Two", "Three"]) await newQuestion(quiz, text);
    expect((await texts(quiz)).slice(2)).toEqual(["One", "Two", "Three"]);
  });

  it("can have several right options, and keeps their order", async () => {
    const quiz = await newQuiz();
    const options = [option("2", true), option("4"), option("**3**", true)];
    expect(await createQuestionAction(quiz, randomUUID(), ask("Which are prime?", options))).toEqual(OK);
    expect(await listQuestions(userA, quiz)).toMatchObject([{ kind: "choice", options }]);
  });

  it("names the field that is wrong", async () => {
    const quiz = await newQuiz();
    const add = (values: object) => createQuestionAction(quiz, randomUUID(), { ...ask("Which?"), ...values });
    expect(await add({ questionMd: " " })).toEqual(refused("Write a question", "questionMd"));
    expect(await add({ options: [option("Yes", true), option(" ")] })).toEqual(refused("Write something", "options.1"));
    expect(await add({ options: [option("Yes"), option("No")] })).toEqual(refused("at least one option as correct", "options"));
    expect(await add({ options: [option("Yes", true)] })).toEqual(refused("at least 2", "options"));
    expect(await add({ options: [option("Yes", true), option("No"), option(" Yes ")] })).toEqual(refused("there already", "options.2"));
    const many = Array.from({ length: LIMITS.maxOptions + 1 }, (_, n) => option(`${n}`, n === 0));
    expect(await add({ options: many })).toEqual(refused("6 options", "options"));
    expect(await add({ kind: "self_check", options: [option("Yes", true), option("No")] })).toEqual(refused("one answer", "options"));
    expect(await add({ kind: "self_check", options: [option("", true)] })).toEqual(refused("Write something", "options.0"));
    expect(await add({ kind: "essay" })).toMatchObject({ ok: false });
    expect(await listQuestions(userA, quiz)).toEqual([]);
  });

  it("is added once when the answer got lost, and stops at the limit of a quiz", async () => {
    const quiz = await newQuiz();
    const rows = Array.from({ length: LIMITS.questionsPerQuiz - 1 }, () => ({
      userId: userA, quizId: quiz, kind: "choice" as const, questionMd: "Old", options: [], position: "V",
    }));
    await db.insert(quizQuestions).values(rows);
    const last = await newQuestion(quiz, "Lats");
    expect(await createQuestionAction(quiz, last, ask("Last"))).toEqual(OK);
    expect((await texts(quiz)).at(-1)).toBe("Last");
    expect(await createQuestionAction(quiz, randomUUID(), ask("One more"))).toEqual(refused("room for 50 questions"));
  });

  it("keeps a change from another tab, and says so", async () => {
    const quiz = await newQuiz();
    const id = await newQuestion(quiz);
    const [{ version }] = await listQuestions(userA, quiz);
    // Only which option is right has changed.
    const swapped = ask("Question", [option("Yes"), option("No", true)]);
    expect(await updateQuestionAction(id, version, swapped)).toEqual(OK);
    // The same again, because the answer got lost.
    expect(await updateQuestionAction(id, version, swapped)).toEqual(OK);
    expect(await updateQuestionAction(id, version, ask("From this tab"))).toEqual(refused("changed in another tab"));
    expect(await updateQuestionAction(id, undefined, ask("From this tab"))).toEqual(refused("changed in another tab"));
    const [now] = await listQuestions(userA, quiz);
    expect(now).toMatchObject(swapped);
    expect(await updateQuestionAction(id, now.version, ask("Newer"))).toEqual(OK);
    await deleteQuestionAction(id);
    expect(await updateQuestionAction(id, now.version, ask("Gone"))).toEqual(refused("question is no longer there"));
  });

  it("isn't added to a quiz that another tab deletes at the same moment", async () => {
    const quiz = await newQuiz();
    const answer = await collide(
      (tx) => tx.delete(quizzes).where(eq(quizzes.id, quiz)),
      () => createQuestionAction(quiz, randomUUID(), ask("Late")),
    );
    expect(answer).toEqual(refused("quiz is no longer there"));
  });

  it("keeps a change that is saved at the same moment", async () => {
    const quiz = await newQuiz();
    const id = await newQuestion(quiz);
    const [{ version }] = await listQuestions(userA, quiz);
    const answer = await collide(
      (tx) => tx.update(quizQuestions).set({ questionMd: "From the other tab" }).where(eq(quizQuestions.id, id)),
      () => updateQuestionAction(id, version, ask("From this tab")),
    );
    expect(answer).toEqual(refused("changed in another tab"));
  });
});

describe("who is asking", () => {
  it("is never someone without a session", async () => {
    session.userId = null;
    const id = randomUUID();
    for (const answer of [
      await createQuizAction(id, { title: "Quiz", deckId: null, count: 1 }),
      await renameQuizAction(id, "Quiz"),
      await deleteQuizAction(id),
      await createQuestionAction(id, id, ask("Which?")),
      await updateQuestionAction(id, "", ask("Which?")),
      await deleteQuestionAction(id),
    ]) {
      expect(answer).toEqual(refused("signed out"));
    }
  });

  it("can't see, use or change what belongs to another student", async () => {
    const deck = await newDeck(3);
    const quiz = await newQuiz("Midterm", deck);
    const question = await newQuestion(quiz);
    const before = await listQuestions(userA, quiz);

    session.userId = userB;
    expect(await getQuiz(userB, quiz)).toBeNull();
    expect(await listQuestions(userB, quiz)).toEqual([]);
    expect(await listQuizzes(userB)).toEqual([]);
    expect(await createQuizAction(randomUUID(), { title: "Mine", deckId: deck, count: 3 })).toEqual(
      refused("deck is no longer there", "deckId"),
    );
    await expect(createQuizAction(quiz, { title: "Mine", deckId: null, count: 3 })).rejects.toThrow();
    expect(await renameQuizAction(quiz, "Mine")).toEqual(refused("no longer there"));
    expect(await createQuestionAction(quiz, randomUUID(), ask("Mine"))).toEqual(refused("no longer there"));
    await expect(createQuestionAction(await newQuiz("My own"), question, ask("Mine"))).rejects.toThrow();
    expect(await updateQuestionAction(question, before.at(-1)!.version, ask("Mine"))).toEqual(refused("no longer there"));
    await deleteQuestionAction(question);
    await deleteQuizAction(quiz);

    expect(await getQuiz(userA, quiz)).toMatchObject({ title: "Midterm" });
    expect(await listQuestions(userA, quiz)).toEqual(before);
    expect(await db.$count(quizzes, and(eq(quizzes.userId, userB), eq(quizzes.title, "Mine")))).toBe(0);
  });
});
