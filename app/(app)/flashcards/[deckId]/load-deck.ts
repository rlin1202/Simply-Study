import { notFound } from "next/navigation";
import { cache } from "react";

import { getDeck, type Deck } from "@/db/queries/flashcards";
import { requireUserId } from "@/lib/auth/session";
import { idSchema } from "@/lib/flashcards/input";

/** `cache` makes a page and its title share one query. */
export const findDeck = cache(async (deckId: string): Promise<{ userId: string; deck: Deck } | null> => {
  const userId = await requireUserId();
  // Postgres fails on a uuid it cannot parse, so check before asking.
  const id = idSchema.safeParse(deckId);
  const deck = id.success ? await getDeck(userId, id.data) : null;
  return deck && { userId, deck };
});

export async function loadDeck(deckId: string) {
  return (await findDeck(deckId)) ?? notFound();
}
