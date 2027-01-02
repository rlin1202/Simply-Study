"use client";

import { ArrowLeftIcon, ArrowRightIcon, RotateCcwIcon, ShuffleIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";

import { BackLink } from "@/components/editor/back-link";
import { EmptyState } from "@/components/empty-state";
import { FlashcardsArt } from "@/components/illustrations/section-icons";
import { AppPage } from "@/components/shell/app-page";
import { Button } from "@/components/ui/button";
import type { Deck, Flashcard } from "@/db/queries/flashcards";
import { inOrder, placeOf, shuffle } from "@/lib/flashcards/order";
import { countOf } from "@/lib/flashcards/text";
import { showTop } from "@/lib/show-top";

import { ignoreHeldKey } from "../../../focus/held-key";
import { CardText } from "../../card-text";

/** Instead of an id, until the student has gone on from the first card. */
const FIRST = "first";
const idsOf = (cards: Flashcard[]) => cards.map(({ id }) => id);

/** Shows the cards one by one. Nothing is saved. */
export function StudyScreen({ deck, cards }: { deck: Deck; cards: Flashcard[] }) {
  const [order, setOrder] = useState(() => idsOf(cards));
  const [isShuffled, setIsShuffled] = useState(false);
  /** The card that is shown, by its id, so that it stays when another one is deleted. Null after the last one. */
  const [current, setCurrent] = useState<string | null>(FIRST);
  /** The card whose back is shown. Kept by its id, or the next card would open with its answer. */
  const [turned, setTurned] = useState<string | null>(null);
  const cardId = useId();
  const turnButton = useRef<HTMLButtonElement>(null);
  const againButton = useRef<HTMLButtonElement>(null);

  // The page may load again meanwhile, with a card that another tab has changed or deleted.
  const inThisOrder = inOrder(cards, order);
  const index = current === FIRST ? 0 : current === null ? cards.length : placeOf(inThisOrder, order, current);
  const card = inThisOrder.at(index);
  const isFinished = cards.length > 0 && !card;

  function start(withShuffle: boolean) {
    setOrder(withShuffle ? shuffle(idsOf(cards)) : idsOf(cards));
    setIsShuffled(withShuffle);
    setCurrent(FIRST);
    setTurned(null);
  }
  function goTo(next: number) {
    if (next < 0 || next > cards.length) return;
    setCurrent(inThisOrder.at(next)?.id ?? null);
    setTurned(null);
  }
  const turn = () => setTurned(card && turned !== card.id ? card.id : null);

  const pressKey = useEffectEvent((event: KeyboardEvent) => {
    // Alt and an arrow is Back in the browser.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
    // An open menu or message has its own use for these keys.
    if ((event.target as Element).closest("[role=dialog], [role=alertdialog], [role=menu]")) return;
    if (event.key === "ArrowRight" && card) goTo(index + 1);
    if (event.key === "ArrowLeft") goTo(index - 1);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => pressKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // The buttons of a card and those of the end take each other's place, and the focus with it.
  const wasFinished = useRef(isFinished);
  useEffect(() => {
    if (wasFinished.current !== isFinished) (isFinished ? againButton : turnButton).current?.focus();
    wasFinished.current = isFinished;
  }, [isFinished]);

  // A long text was scrolled down, and the next one starts at its top.
  const cardBox = useRef<HTMLDivElement>(null);
  const shown = `${card?.id} ${turned}`;
  const lastShown = useRef(shown);
  useEffect(() => {
    if (lastShown.current !== shown) showTop(cardBox.current);
    lastShown.current = shown;
  }, [shown]);

  // Next.js keeps a page that you leave. A round that is over starts again, and one that isn't goes on.
  const leave = useEffectEvent(() => {
    if (isFinished) start(isShuffled);
  });
  useLayoutEffect(() => () => leave(), []);

  const back = `/flashcards/${deck.id}`;
  const isTurned = card !== undefined && turned === card.id;
  return (
    <AppPage title="Flashcards">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4">
        <div className="-ml-2 flex min-w-0">
          <BackLink href={back} name={deck.name} />
        </div>
        {cards.length === 0 && (
          <EmptyState
            icon={FlashcardsArt}
            heading="No cards to study"
            guidance="Add a few cards to this deck first."
            action={
              <Button asChild>
                <Link href={back}>Open the deck</Link>
              </Button>
            }
          />
        )}
        {card && (
          <>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold tabular-nums">
                Card {index + 1} of {cards.length}
              </h2>
              <Button
                variant="ghost"
                aria-pressed={isShuffled}
                className="aria-pressed:bg-accent aria-pressed:text-primary forced-colors:aria-pressed:border"
                onClick={() => start(!isShuffled)}
              >
                <ShuffleIcon aria-hidden />
                Shuffle
              </Button>
            </div>
            {/* The button below does the same for the keyboard. A click on a link only follows it. */}
            <div
              ref={cardBox}
              onClick={(event) => {
                const isLink = (event.target as Element).closest("a") !== null;
                if (!isLink && window.getSelection()?.isCollapsed !== false) turn();
              }}
              className="flex min-h-72 scroll-mt-16 cursor-pointer flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm very-low:min-h-40 sm:p-6"
            >
              {/* A screen reader hears the new side without leaving the button. */}
              <div id={cardId} aria-live="polite" aria-atomic className="flex flex-1 flex-col gap-3">
                <span className="sr-only">
                  Card {index + 1} of {cards.length}.
                </span>
                <span className="text-xs font-bold text-muted-foreground">{isTurned ? "Back" : "Front"}</span>
                <div className="flex flex-1 flex-col items-center justify-center">
                  <CardText
                    markdown={isTurned ? card.backMd : card.frontMd}
                    className={isTurned ? "max-w-full text-lg" : "max-w-full text-lg font-bold"}
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous card"
                aria-disabled={index === 0}
                className="aria-disabled:opacity-50"
                onClick={() => goTo(index - 1)}
              >
                <ArrowLeftIcon aria-hidden />
              </Button>
              <Button
                ref={turnButton}
                // The live region says nothing when it comes back together with its text, after the end.
                aria-describedby={cardId}
                className="flex-1"
                onClick={turn}
                onKeyDown={ignoreHeldKey}
              >
                {isTurned ? "Show the front" : "Show the back"}
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label={index + 1 < cards.length ? "Next card" : "Finish"}
                onClick={() => goTo(index + 1)}
                onKeyDown={ignoreHeldKey}
              >
                <ArrowRightIcon aria-hidden />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground touch:hidden">
              The left and right arrow keys also go to the previous and next card.
            </p>
          </>
        )}
        {isFinished && (
          // The focus goes to a button in here, and a screen reader then names the group.
          <div role="group" aria-label="You reached the end">
          <EmptyState
            icon={FlashcardsArt}
            heading="You reached the end"
            guidance={`You went through ${countOf(cards.length, "card")}.`}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="outline" asChild>
                  <Link href={back}>Open the deck</Link>
                </Button>
                <Button ref={againButton} onClick={() => start(isShuffled)} onKeyDown={ignoreHeldKey}>
                  <RotateCcwIcon aria-hidden />
                  Study again
                </Button>
              </div>
            }
          />
          </div>
        )}
      </div>
    </AppPage>
  );
}
