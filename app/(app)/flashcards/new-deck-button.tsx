"use client";

import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useLayoutEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { backStepGone } from "@/lib/back-step";
import { LIMITS } from "@/lib/flashcards/limits";

import { createDeckAction } from "./actions";
import { NameDialog } from "./name-dialog";

export function NewDeckButton() {
  const id = useId();
  const router = useRouter();
  /** The id of the deck in the form. Trying again after a lost answer then can't add a second one. */
  const [deckId, setDeckId] = useState<string | null>(null);
  // Next.js keeps a page that you leave, so an open dialog would still be there.
  useLayoutEffect(() => () => setDeckId(null), []);
  return (
    <>
      <Button id={id} aria-haspopup="dialog" onClick={() => setDeckId(crypto.randomUUID())}>
        <PlusIcon aria-hidden />
        New deck
      </Button>
      {deckId && (
        <NameDialog
          title="New deck"
          description="One for each subject or chapter works well."
          maxLength={LIMITS.deckName}
          submitLabel="Add deck"
          savedMessage="Deck added"
          save={(name) => createDeckAction(deckId, name)}
          onClose={() => setDeckId(null)}
          onSaved={() =>
            // The dialog has a step of its own in the history, which goes away first.
            void backStepGone().then(() => router.push(`/flashcards/${deckId}`))
          }
          returnFocus={() => document.getElementById(id)?.focus()}
        />
      )}
    </>
  );
}
