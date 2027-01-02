"use server";

import { refresh } from "next/cache";

import {
  createCard,
  createDeck,
  deleteCard,
  deleteDeck,
  renameDeck,
  updateCard,
} from "@/db/queries/flashcards";
import { getUserId } from "@/lib/auth/session";
import { cardInputSchema, deckNameSchema, idSchema } from "@/lib/flashcards/input";
import { LIMITS } from "@/lib/flashcards/limits";
import { fullMessage } from "@/lib/storage-limits";

import { DECK_GONE, DONE, fail, SIGNED_OUT, type Result } from "./result";

/*
 * Decks and their cards. The user comes from the session, and the arguments are unknown until they
 * are checked. A signed-out student gets a message, because the login page would drop what they typed.
 */

const NAME_TAKEN = "You already have a deck with this name.";
const CARD_GONE = "This card is no longer there. It may have been deleted in another tab.";
const CARD_CHANGED =
  "This card was changed in another tab or on another device. Copy what you need, then close this and open the card again.";

/** `deckId` is a new one from the form. */
export async function createDeckAction(deckId: unknown, name: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(deckId);
  const input = deckNameSchema.safeParse(name);
  if (!id.success) return fail(DECK_GONE);
  if (!input.success) return fail(input.error.issues[0].message);

  const outcome = await createDeck(userId, id.data, input.data);
  if (outcome === "full") return fail(fullMessage("decks"));
  // The page behind the form is a list, which Back leads to. With a taken name too: that can be the
  // student's own deck, whose answer got lost.
  refresh();
  return outcome === "saved" ? DONE : fail(NAME_TAKEN);
}

export async function renameDeckAction(deckId: unknown, name: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(deckId);
  if (!id.success) return fail(DECK_GONE);
  const input = deckNameSchema.safeParse(name);
  if (!input.success) return fail(input.error.issues[0].message);

  const outcome = await renameDeck(userId, id.data, input.data);
  if (outcome === "name-taken") return fail(NAME_TAKEN);
  if (outcome === "not-found") return fail(DECK_GONE);
  refresh();
  return DONE;
}

/** One that another tab has deleted counts as deleted, because the student has what they asked for. */
export async function deleteDeckAction(deckId: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(deckId);
  if (id.success) await deleteDeck(userId, id.data);
  // No refresh: the page of the deck would say that it is missing before the student has left it.
  return DONE;
}

/** `cardId` is a new one from the form. */
export async function createCardAction(
  deckId: unknown,
  cardId: unknown,
  values: unknown,
): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const [deck, card] = [idSchema.safeParse(deckId), idSchema.safeParse(cardId)];
  if (!deck.success || !card.success) return fail(DECK_GONE);
  const input = cardInputSchema.safeParse(values);
  if (!input.success) return refused(input.error.issues[0]);

  const outcome = await createCard(userId, deck.data, card.data, input.data);
  if (outcome === "deck-missing") return fail(DECK_GONE);
  if (outcome === "full") return fail(fullMessage("flashcards"));
  if (outcome === "deck-full") {
    return fail(`A deck has room for ${LIMITS.cardsPerDeck} cards. Start another one for the rest.`);
  }
  refresh();
  return DONE;
}

/** `version` comes from `listCards`. */
export async function updateCardAction(
  cardId: unknown,
  version: unknown,
  values: unknown,
): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(cardId);
  if (!id.success) return fail(CARD_GONE);
  const input = cardInputSchema.safeParse(values);
  if (!input.success) return refused(input.error.issues[0]);

  // Anything that is not a version matches none, so it can't be used to skip the check.
  const outcome = await updateCard(userId, id.data, String(version), input.data);
  if (outcome === "missing") return fail(CARD_GONE);
  if (outcome === "changed") return fail(CARD_CHANGED);
  refresh();
  return DONE;
}

export async function deleteCardAction(cardId: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = idSchema.safeParse(cardId);
  if (id.success) await deleteCard(userId, id.data);
  refresh();
  return DONE;
}

const refused = ({ message, path }: { message: string; path: PropertyKey[] }) =>
  fail(message, String(path[0] ?? ""));
