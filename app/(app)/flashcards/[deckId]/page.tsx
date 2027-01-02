import type { Metadata } from "next";

import { listCards } from "@/db/queries/flashcards";

import { DeckScreen } from "./deck-screen";
import { findDeck, loadDeck } from "./load-deck";

type Props = PageProps<"/flashcards/[deckId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await findDeck((await params).deckId);
  return { title: found ? found.deck.name : "Deck not found" };
}

/** loading.tsx is the Suspense boundary around this page. */
export default async function DeckPage({ params }: Props) {
  const { userId, deck } = await loadDeck((await params).deckId);
  return <DeckScreen key={deck.id} deck={deck} cards={await listCards(userId, deck.id)} />;
}
