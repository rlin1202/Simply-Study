import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ListErrorBoundary } from "@/components/editor/load-error";
import { EmptyState } from "@/components/empty-state";
import { FlashcardsArt } from "@/components/illustrations/section-icons";
import { AppPage } from "@/components/shell/app-page";
import { KeepPlace } from "@/components/shell/keep-place";
import { focusRing } from "@/components/ui/styles";
import { listDecks } from "@/db/queries/flashcards";
import { requireUserId } from "@/lib/auth/session";
import { countOf } from "@/lib/flashcards/text";

import { CardGrid, ListSkeleton } from "./card-grid";
import { FlashcardsTabs } from "./flashcards-tabs";
import { NewDeckButton } from "./new-deck-button";

export const metadata: Metadata = { title: "Flashcards" };

export default function FlashcardsPage() {
  return (
    <AppPage title="Flashcards" action={<NewDeckButton />}>
      <FlashcardsTabs />
      <ListErrorBoundary what="your decks">
        <Suspense fallback={<ListSkeleton label="Loading your decks" />}>
          <DeckList />
        </Suspense>
      </ListErrorBoundary>
    </AppPage>
  );
}

async function DeckList() {
  const decks = await listDecks(await requireUserId());
  if (decks.length === 0) {
    return (
      <EmptyState
        icon={FlashcardsArt}
        heading="No decks yet"
        guidance="Put the cards of one subject in a deck, then turn them one by one to study."
        action={<NewDeckButton />}
      />
    );
  }
  return (
    <section aria-labelledby="decks-heading">
      <h2 id="decks-heading" className="sr-only">
        Your decks
      </h2>
      <KeepPlace />
      <CardGrid>
        {decks.map(({ id, name, cardCount }) => (
          <li key={id} className="min-w-0">
            <Link
              href={`/flashcards/${id}`}
              className={`flex h-full min-h-24 flex-col justify-between gap-3 rounded-md border border-border bg-card p-4 text-card-foreground hover:border-input ${focusRing}`}
            >
              <h3 dir="auto" className="line-clamp-3 text-base font-bold wrap-anywhere">
                {name}
              </h3>
              <p className="text-xs font-medium text-muted-foreground tabular-nums">
                {countOf(cardCount, "card")}
              </p>
            </Link>
          </li>
        ))}
      </CardGrid>
    </section>
  );
}
