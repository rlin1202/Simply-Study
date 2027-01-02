import { and, asc, count, desc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { lockForUser } from "@/db/locks";
import { flashcardDecks, flashcards } from "@/db/schema";
import { versionOf } from "@/db/version";
import type { CardInput } from "@/lib/flashcards/input";
import { LIMITS } from "@/lib/flashcards/limits";

import { postgresCode, UNIQUE_VIOLATION } from "./postgres-code";
import { isFull } from "./storage";

export type Deck = { id: string; name: string };
export type DeckWithCount = Deck & { cardCount: number };
export type Flashcard = CardInput & {
  id: string;
  /** Changes with the text. `updateCard` compares it. */
  version: string;
};

/** The student's decks by name. O(cards), which has a limit, and read from an index. */
export async function listDecks(userId: string): Promise<DeckWithCount[]> {
  return (
    db
      .select({ id: flashcardDecks.id, name: flashcardDecks.name, cardCount: count(flashcards.id) })
      .from(flashcardDecks)
      // A left join keeps decks without cards.
      .leftJoin(
        flashcards,
        and(eq(flashcards.userId, flashcardDecks.userId), eq(flashcards.deckId, flashcardDecks.id)),
      )
      .where(eq(flashcardDecks.userId, userId))
      .groupBy(flashcardDecks.id)
      .orderBy(asc(sql`lower(${flashcardDecks.name})`))
  );
}

export async function getDeck(userId: string, deckId: string): Promise<Deck | null> {
  const [deck] = await db
    .select({ id: flashcardDecks.id, name: flashcardDecks.name })
    .from(flashcardDecks)
    .where(ownDeck(userId, deckId));
  return deck ?? null;
}

/** The cards of a deck, the newest first. */
export async function listCards(userId: string, deckId: string): Promise<Flashcard[]> {
  const rows = await db
    .select({ id: flashcards.id, frontMd: flashcards.frontMd, backMd: flashcards.backMd })
    .from(flashcards)
    .where(and(eq(flashcards.userId, userId), eq(flashcards.deckId, deckId)))
    .orderBy(desc(flashcards.createdAt), desc(flashcards.id));
  return rows.map((row) => ({ ...row, version: versionOfCard(row) }));
}

/**
 * `deckId` comes from the form, so trying again after a lost answer doesn't make a second deck: the
 * one that is there gets the name. The unique index decides whether the name is free.
 */
export async function createDeck(
  userId: string,
  deckId: string,
  name: string,
): Promise<"saved" | "name-taken" | "full"> {
  const again = await renameDeck(userId, deckId, name);
  if (again !== "not-found") return again;
  if (await isFull(userId, "decks")) return "full";
  const { rowCount } = await db
    .insert(flashcardDecks)
    .values({ id: deckId, userId, name })
    .onConflictDoNothing();
  return rowCount === 1 ? "saved" : "name-taken";
}

export async function renameDeck(
  userId: string,
  deckId: string,
  name: string,
): Promise<"saved" | "name-taken" | "not-found"> {
  try {
    const { rowCount } = await db.update(flashcardDecks).set({ name }).where(ownDeck(userId, deckId));
    return rowCount === 1 ? "saved" : "not-found";
  } catch (error) {
    if (postgresCode(error) === UNIQUE_VIOLATION) return "name-taken";
    throw error;
  }
}

/** Deletes a deck with its cards. Quizzes made from it stay: the foreign keys clear their links. */
export async function deleteDeck(userId: string, deckId: string): Promise<boolean> {
  const { rowCount } = await db.delete(flashcardDecks).where(ownDeck(userId, deckId));
  return rowCount === 1;
}

/**
 * Adds a card. As in createDeck, `cardId` comes from the form, and a second try saves the text that
 * is in the form by then.
 */
export async function createCard(
  userId: string,
  deckId: string,
  cardId: string,
  input: CardInput,
): Promise<"saved" | "deck-missing" | "deck-full" | "full"> {
  return db.transaction(async (tx) => {
    // A page works through all cards of a deck, so many requests at once may not get past the limit.
    await lockForUser(tx, "flashcards", userId);
    const again = await tx
      .update(flashcards)
      .set(input)
      .where(and(ownCard(userId, cardId), eq(flashcards.deckId, deckId)));
    if (again.rowCount === 1) return "saved";

    // Keeps another tab from deleting the deck before the card is in it.
    const [deck] = await tx
      .select({ id: flashcardDecks.id })
      .from(flashcardDecks)
      .where(ownDeck(userId, deckId))
      .for("key share");
    if (!deck) return "deck-missing";
    const inDeck = await tx.$count(
      flashcards,
      and(eq(flashcards.userId, userId), eq(flashcards.deckId, deckId)),
    );
    if (inDeck >= LIMITS.cardsPerDeck) return "deck-full";
    if (await isFull(userId, "flashcards", tx)) return "full";
    await tx.insert(flashcards).values({ id: cardId, userId, deckId, ...input });
    return "saved";
  });
}

/** Saves the form if the card is still as it was when the form loaded it. */
export async function updateCard(
  userId: string,
  cardId: string,
  version: string,
  input: CardInput,
): Promise<"saved" | "missing" | "changed"> {
  return db.transaction(async (tx) => {
    const [card] = await tx
      .select({ frontMd: flashcards.frontMd, backMd: flashcards.backMd })
      .from(flashcards)
      .where(ownCard(userId, cardId))
      .for("update");
    if (!card) return "missing";
    // The answer to the first try got lost, and this is the second.
    if (versionOfCard(card) === versionOfCard(input)) return "saved";
    if (versionOfCard(card) !== version) return "changed";
    await tx.update(flashcards).set(input).where(ownCard(userId, cardId));
    return "saved";
  });
}

export async function deleteCard(userId: string, cardId: string): Promise<boolean> {
  const { rowCount } = await db.delete(flashcards).where(ownCard(userId, cardId));
  return rowCount === 1;
}

const versionOfCard = ({ frontMd, backMd }: CardInput) => versionOf([frontMd, backMd]);

const ownDeck = (userId: string, deckId: string) =>
  and(eq(flashcardDecks.userId, userId), eq(flashcardDecks.id, deckId));
const ownCard = (userId: string, cardId: string) =>
  and(eq(flashcards.userId, userId), eq(flashcards.id, cardId));
