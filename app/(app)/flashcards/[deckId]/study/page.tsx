import type { Metadata } from "next";

import { listCards } from "@/db/queries/flashcards";

import { findDeck, loadDeck } from "../load-deck";
import { StudyScreen } from "./study-screen";

type Props = PageProps<"/flashcards/[deckId]/study">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await findDeck((await params).deckId);
  return { title: found ? `Study ${found.deck.name}` : "Deck not found" };
}

export default async function StudyPage({ params }: Props) {
  const { userId, deck } = await loadDeck((await params).deckId);
  // In the order in which they were written. The list of the deck has the newest first.
  const cards = (await listCards(userId, deck.id)).reverse();
  return <StudyScreen key={deck.id} deck={deck} cards={cards} />;
}
