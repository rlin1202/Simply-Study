"use client";

import { GraduationCapIcon, PencilIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useId, useRef } from "react";

import { FormError } from "@/components/auth/form-parts";
import { DeleteButton } from "@/components/delete-button";
import { EmptyState } from "@/components/empty-state";
import { FlashcardsArt } from "@/components/illustrations/section-icons";
import { AppPage } from "@/components/shell/app-page";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import type { Deck, Flashcard } from "@/db/queries/flashcards";
import { LIMITS } from "@/lib/flashcards/limits";
import { countOf } from "@/lib/flashcards/text";
import { useShowAll } from "@/lib/hooks/use-show-all";
import { excerptOf } from "@/lib/text/markdown";

import { deleteCardAction, deleteDeckAction, renameDeckAction } from "../actions";
import { CardText } from "../card-text";
import { ItemHeader } from "../item-header";
import { NameDialog } from "../name-dialog";
import { NewQuizButton } from "../quizzes/new-quiz-button";
import { useItemList } from "../use-item-list";
import { CardDialog } from "./card-dialog";

/** More would make the page slow on a phone, and "Show all" is there for the rest. */
const SHOWN = 50;

const explainDelete = (name: string, cardCount: number) =>
  cardCount === 0
    ? `“${name}” is empty. This can't be undone.`
    : `“${name}” will be deleted with its ${countOf(cardCount, "card")}. Quizzes you made from it stay. This can't be undone.`;

export function DeckScreen({ deck, cards }: { deck: Deck; cards: Flashcard[] }) {
  const id = useId();
  const newButton = `${id}-new`;
  const items = useItemList<Flashcard>({
    names: { all: "Deck", item: "Card" },
    length: cards.length,
    newButton,
    listHref: "/flashcards",
    deleteAll: () => deleteDeckAction(deck.id),
    deleteItem: deleteCardAction,
  });
  const { opened, failed } = items;

  const list = useRef<HTMLUListElement>(null);
  const [showsAll, showAll] = useShowAll(() => list.current?.children[SHOWN]?.querySelector("button")?.focus());
  const shown = showsAll ? cards : cards.slice(0, SHOWN);

  return (
    <AppPage
      title="Flashcards"
      action={
        <Button id={newButton} aria-haspopup="dialog" onClick={() => items.open({ form: "item", item: null })}>
          <PlusIcon aria-hidden />
          New card
        </Button>
      }
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <ItemHeader
          back={{ href: "/flashcards", name: "All decks" }}
          name={deck.name}
          question="Delete this deck?"
          explanation={explainDelete(deck.name, cards.length)}
          isDeleting={items.isDeleting}
          error={items.error}
          onRename={() => items.open({ form: "name" })}
          onDelete={items.removeAll}
        />
        {cards.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href={`/flashcards/${deck.id}/study`}>
                <GraduationCapIcon aria-hidden />
                Study
              </Link>
            </Button>
            <NewQuizButton deck={{ ...deck, cardCount: cards.length }} />
          </div>
        )}
        {cards.length === 0 ? (
          <EmptyState
            icon={FlashcardsArt}
            heading="No cards in this deck yet"
            guidance="Write a question or a word on the front, and the answer on the back."
          />
        ) : (
          <Panel role="region" aria-labelledby={`${id}-cards`}>
            <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-2 px-2">
              <h3 id={`${id}-cards`} className="text-sm font-bold tabular-nums">
                {countOf(cards.length, "card")}
              </h3>
              {shown.length < cards.length && (
                <span className="flex items-center text-xs font-medium text-muted-foreground tabular-nums">
                  Newest {SHOWN} shown
                  <Button variant="ghost" onClick={showAll}>
                    Show all
                  </Button>
                </span>
              )}
            </div>
            <ul ref={list} className="flex flex-col gap-2">
              {shown.map((card) => {
                const name = excerptOf(card.frontMd);
                return (
                  <li key={card.id} className="rounded-md border border-border bg-card p-3">
                    <div className="flex items-start gap-2">
                      {/* Front and back stand beside each other where there is room. */}
                      <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 py-1.5 sm:grid-cols-2 sm:gap-4">
                        <div className="min-w-0">
                          <span className="sr-only">Front: </span>
                          <CardText markdown={card.frontMd} className="text-sm font-bold" />
                        </div>
                        <div className="min-w-0">
                          <span className="sr-only">Back: </span>
                          <CardText markdown={card.backMd} className="text-sm" />
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-haspopup="dialog"
                        aria-label={`Edit ${name}`}
                        onClick={() => items.open({ form: "item", item: card })}
                      >
                        <PencilIcon aria-hidden />
                      </Button>
                      <DeleteButton
                        id={items.deleteId(card.id)}
                        name={name}
                        question="Delete this card?"
                        explanation={`“${name}” will be deleted. Questions made from it stay in their quiz. This can't be undone.`}
                        disabled={items.isDeleting}
                        className=""
                        onConfirm={() => items.removeItem(card.id, cards)}
                      />
                    </div>
                    {failed?.id === card.id && <FormError>{failed.error}</FormError>}
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
      </div>
      {opened?.form === "name" && (
        <NameDialog
          title="Rename deck"
          description="Its cards stay in it."
          currentName={deck.name}
          maxLength={LIMITS.deckName}
          submitLabel="Save"
          savedMessage="Deck renamed"
          save={(name) => renameDeckAction(deck.id, name)}
          onClose={items.close}
          returnFocus={items.returnFocus}
        />
      )}
      {opened?.form === "item" && (
        <CardDialog
          deckId={deck.id}
          card={opened.item}
          onClose={items.close}
          returnFocus={items.returnFocus}
        />
      )}
    </AppPage>
  );
}
