"use client";

import { ListChecksIcon, PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useLayoutEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { backStepGone } from "@/lib/back-step";

import { NewQuizDialog, type DeckToAsk } from "./new-quiz-dialog";

/** Opens the form for a new quiz. With `deck` the questions come from that one. */
export function NewQuizButton(props: { deck: DeckToAsk } | { decks: DeckToAsk[] }) {
  const id = useId();
  const router = useRouter();
  const [isAdding, setIsAdding] = useState(false);
  // Next.js keeps a page that you leave, so an open dialog would still be there.
  useLayoutEffect(() => () => setIsAdding(false), []);
  const isFromDeck = "deck" in props;
  const Icon = isFromDeck ? ListChecksIcon : PlusIcon;
  return (
    <>
      <Button
        id={id}
        variant={isFromDeck ? "outline" : "default"}
        aria-haspopup="dialog"
        onClick={() => setIsAdding(true)}
      >
        <Icon aria-hidden />
        {isFromDeck ? "Make a quiz" : "New quiz"}
      </Button>
      {isAdding && (
        <NewQuizDialog
          decks={isFromDeck ? [props.deck] : props.decks}
          startsWith={isFromDeck ? props.deck : null}
          onClose={() => setIsAdding(false)}
          onSaved={(quizId) =>
            // The dialog has a step of its own in the history, which goes away first.
            void backStepGone().then(() => router.push(`/flashcards/quizzes/${quizId}`))
          }
          returnFocus={() => document.getElementById(id)?.focus()}
        />
      )}
    </>
  );
}
