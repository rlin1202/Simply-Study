import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { getDeck, listCards } from "@/db/queries/flashcards";
import { requireUserId } from "@/lib/auth/session";
import { idSchema } from "@/lib/flashcards/input";

import { DeckScreen } from "./deck-screen";

type Props = PageProps<"/flashcards/[deckId]">;

/** `cache` makes the page and its title share one query. */
const loadDeck = cache(async (deckId: string) => {
  const userId = await requireUserId();
  // Postgres fails on a uuid it cannot parse, so check before asking.
  const id = idSchema.safeParse(deckId);
  const deck = id.success ? await getDeck(userId, id.data) : null;
  return deck && { userId, deck };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await loadDeck((await params).deckId);
  return { title: found ? found.deck.name : "Deck not found" };
}

/** loading.tsx is the Suspense boundary around this page. */
export default async function DeckPage({ params }: Props) {
  const found = await loadDeck((await params).deckId);
  if (!found) notFound();
  const { userId, deck } = found;
  return <DeckScreen key={deck.id} deck={deck} cards={await listCards(userId, deck.id)} />;
}
