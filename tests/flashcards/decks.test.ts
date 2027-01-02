import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createCardAction,
  createDeckAction,
  deleteCardAction,
  deleteDeckAction,
  renameDeckAction,
  updateCardAction,
} from "@/app/(app)/flashcards/actions";
import { db } from "@/db";
import { getDeck, listCards, listDecks } from "@/db/queries/flashcards";
import { flashcardDecks, flashcards } from "@/db/schema";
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
const refused = (text: string) => ({ ok: false, error: expect.stringContaining(text) });
const sides = (front: string, back = "Back") => ({ frontMd: front, backMd: back });

async function newDeck(name = "Biology") {
  const id = randomUUID();
  expect(await createDeckAction(id, name)).toEqual(OK);
  return id;
}
async function newCard(deckId: string, front = "Front") {
  const id = randomUUID();
  expect(await createCardAction(deckId, id, sides(front))).toEqual(OK);
  return id;
}
const names = async (userId = userA) => (await listDecks(userId)).map(({ name }) => name);
const fronts = async (deckId: string, userId = userA) =>
  (await listCards(userId, deckId)).map(({ frontMd }) => frontMd);

describe("decks", () => {
  it("are listed by name, whatever its case, with the number of their own cards", async () => {
    const chemistry = await newDeck("chemistry");
    await newDeck("Zoology");
    const biology = await newDeck("Biology");
    for (const front of ["One", "Two"]) await newCard(biology, front);
    await newCard(chemistry);
    session.userId = userB;
    await newCard(await newDeck("Biology"));

    expect((await listDecks(userA)).map(({ name, cardCount }) => [name, cardCount])).toEqual([
      ["Biology", 2],
      ["chemistry", 1],
      ["Zoology", 0],
    ]);
  });

  it("need a name that no other deck has", async () => {
    const id = await newDeck("Biology");
    const other = await newDeck("Chemistry");
    expect(await createDeckAction(randomUUID(), " biology ")).toEqual(refused("already have a deck"));
    expect(await renameDeckAction(other, "BIOLOGY")).toEqual(refused("already have a deck"));
    expect(await createDeckAction(randomUUID(), "  ")).toEqual(refused("Enter a name"));
    expect(await createDeckAction(randomUUID(), "a\0b")).toEqual(refused("invalid character"));
    expect(await createDeckAction(randomUUID(), "a".repeat(LIMITS.deckName + 1))).toEqual(refused("60 characters"));
    // Another case of its own name is fine.
    expect(await renameDeckAction(id, "biology")).toEqual(OK);
    expect(await names()).toEqual(["biology", "Chemistry"]);
  });

  it("are added once when the answer to the first try got lost, with the name of the second", async () => {
    const id = randomUUID();
    expect(await createDeckAction(id, "Biologie")).toEqual(OK);
    expect(await createDeckAction(id, "Biology")).toEqual(OK);
    expect(await names()).toEqual(["Biology"]);
  });

  it("can be tried again when the deck was the last that fits", async () => {
    await db
      .insert(flashcardDecks)
      .values(Array.from({ length: MAX_PER_USER.decks - 1 }, (_, n) => ({ userId: userA, name: `Deck ${n}` })));
    const last = await newDeck();
    expect(await createDeckAction(last, "Biology")).toEqual(OK);
    expect(await createDeckAction(randomUUID(), "One more")).toEqual(refused("limit of 100 decks"));
  });

  it("are deleted with their cards, and a second time is no problem", async () => {
    const [id, other] = [await newDeck("Biology"), await newDeck("Chemistry")];
    await newCard(id);
    await newCard(other);
    for (let time = 0; time < 2; time++) expect(await deleteDeckAction(id)).toEqual(OK);
    expect(await names()).toEqual(["Chemistry"]);
    expect(await db.$count(flashcards, eq(flashcards.userId, userA))).toBe(1);
    expect(await renameDeckAction(id, "Botany")).toEqual(refused("no longer there"));
  });
});

describe("cards", () => {
  it("are listed with the newest first", async () => {
    const deck = await newDeck();
    for (const front of ["One", "Two", "Three"]) await newCard(deck, front);
    expect(await fronts(deck)).toEqual(["Three", "Two", "One"]);
  });

  it("need text on both sides, and say which one is missing", async () => {
    const deck = await newDeck();
    const add = (front: string, back: string) => createCardAction(deck, randomUUID(), sides(front, back));
    expect(await add("  ", "Back")).toEqual({ ...refused("on the front"), field: "frontMd" });
    // Only formatting, which shows nothing.
    expect(await add("Front", "- \n- ")).toEqual({ ...refused("on the back"), field: "backMd" });
    expect(await add("Front", "a".repeat(LIMITS.side + 1))).toEqual({ ...refused("1,000 characters"), field: "backMd" });
    expect(await add("a\0b", "Back")).toEqual({ ...refused("invalid character"), field: "frontMd" });
    expect(await createCardAction(deck, randomUUID(), null)).toMatchObject({ ok: false });
    expect(await fronts(deck)).toEqual([]);
  });

  it("are added once when the answer to the first try got lost, with the text of the second", async () => {
    const [deck, id] = [await newDeck(), randomUUID()];
    expect(await createCardAction(deck, id, sides("Frnot"))).toEqual(OK);
    expect(await createCardAction(deck, id, sides("Front"))).toEqual(OK);
    expect(await fronts(deck)).toEqual(["Front"]);
  });

  it("stop at the limit of a deck, but the last one can be tried again", async () => {
    const [full, other] = [await newDeck("Full"), await newDeck("Other")];
    const rows = Array.from({ length: LIMITS.cardsPerDeck - 1 }, () => ({ userId: userA, deckId: full, ...sides("Front") }));
    await db.insert(flashcards).values(rows);
    const last = await newCard(full);
    expect(await createCardAction(full, last, sides("Changed"))).toEqual(OK);
    expect(await createCardAction(full, randomUUID(), sides("One more"))).toEqual(refused("room for 500 cards"));
    await newCard(other);
  });

  it("can't be added to a deck that another tab has deleted", async () => {
    const deck = await newDeck();
    await deleteDeckAction(deck);
    expect(await createCardAction(deck, randomUUID(), sides("Front"))).toEqual(refused("deck is no longer there"));
  });

  it("can't be added to a deck that another tab deletes at the same moment", async () => {
    const deck = await newDeck();
    const answer = await collide(
      (tx) => tx.delete(flashcardDecks).where(eq(flashcardDecks.id, deck)),
      () => createCardAction(deck, randomUUID(), sides("Front")),
    );
    expect(answer).toEqual(refused("deck is no longer there"));
  });

  it("keep a change from another tab, and say so", async () => {
    const deck = await newDeck();
    const id = await newCard(deck);
    const [{ version }] = await listCards(userA, deck);
    expect(await updateCardAction(id, version, sides("From the other tab"))).toEqual(OK);
    // The same text again, because the answer got lost.
    expect(await updateCardAction(id, version, sides("From the other tab"))).toEqual(OK);
    expect(await updateCardAction(id, version, sides("From this tab"))).toEqual(refused("changed in another tab"));
    expect(await updateCardAction(id, undefined, sides("From this tab"))).toEqual(refused("changed in another tab"));
    expect(await fronts(deck)).toEqual(["From the other tab"]);
    await deleteCardAction(id);
    expect(await updateCardAction(id, version, sides("From this tab"))).toEqual(refused("card is no longer there"));
  });

  it("keep a change that is saved at the same moment", async () => {
    const deck = await newDeck();
    const id = await newCard(deck);
    const [{ version }] = await listCards(userA, deck);
    const answer = await collide(
      (tx) => tx.update(flashcards).set({ backMd: "From the other tab" }).where(eq(flashcards.id, id)),
      () => updateCardAction(id, version, sides("From this tab")),
    );
    expect(answer).toEqual(refused("changed in another tab"));
  });
});

describe("who is asking", () => {
  it("is never someone without a session, and what they typed isn't lost to the login page", async () => {
    session.userId = null;
    const id = randomUUID();
    for (const answer of [
      await createDeckAction(id, "Biology"),
      await renameDeckAction(id, "Biology"),
      await deleteDeckAction(id),
      await createCardAction(id, id, sides("Front")),
      await updateCardAction(id, "", sides("Front")),
      await deleteCardAction(id),
    ]) {
      expect(answer).toEqual(refused("signed out"));
    }
  });

  it("can't see or change what belongs to another student", async () => {
    const deck = await newDeck();
    const card = await newCard(deck);
    const [{ version }] = await listCards(userA, deck);

    session.userId = userB;
    expect(await getDeck(userB, deck)).toBeNull();
    expect(await listCards(userB, deck)).toEqual([]);
    expect(await listDecks(userB)).toEqual([]);
    expect(await renameDeckAction(deck, "Mine")).toEqual(refused("no longer there"));
    expect(await createDeckAction(deck, "Mine")).toMatchObject({ ok: false });
    expect(await createCardAction(deck, randomUUID(), sides("Mine"))).toEqual(refused("no longer there"));
    await expect(createCardAction(await newDeck("My own"), card, sides("Mine"))).rejects.toThrow();
    expect(await updateCardAction(card, version, sides("Mine"))).toEqual(refused("no longer there"));
    await deleteCardAction(card);
    await deleteDeckAction(deck);

    expect(await getDeck(userA, deck)).toEqual({ id: deck, name: "Biology" });
    expect(await listCards(userA, deck)).toEqual([{ id: card, ...sides("Front"), version }]);
  });

  it("gets a message for an id that is none", async () => {
    expect(await createDeckAction("1", "Biology")).toMatchObject({ ok: false });
    expect(await renameDeckAction(null, "Biology")).toMatchObject({ ok: false });
    expect(await createCardAction("1", randomUUID(), sides("Front"))).toMatchObject({ ok: false });
    expect(await updateCardAction({}, "", sides("Front"))).toMatchObject({ ok: false });
    expect(await deleteCardAction("1")).toEqual(OK);
    expect(await deleteDeckAction("1")).toEqual(OK);
  });
});
