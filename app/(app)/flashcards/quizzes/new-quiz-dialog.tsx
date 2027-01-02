"use client";

import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";
import { useId, useRef, useState } from "react";

import { FieldError } from "@/components/field-error";
import { FormDialog } from "@/components/form-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LIMITS } from "@/lib/flashcards/limits";

import { LinkSelect } from "../../focus/link-select";
import { useTextForm } from "../use-text-form";
import { createQuizAction } from "./actions";

/** A deck that questions can be made from. */
export type DeckToAsk = { id: string; name: string; cardCount: number };

const DEFAULT_COUNT = 20;

/** 5, 10, 20 and so on, and then as many as the deck has. */
function countsFor(cardCount: number): number[] {
  const most = Math.min(cardCount, LIMITS.questionsPerQuiz);
  return [...[5, 10, 20, 30].filter((count) => count < most), most];
}

/** Names a quiz and picks the deck for its questions, or none to write them by hand. */
export function NewQuizDialog({
  decks: offered,
  startsWith,
  onClose,
  onSaved,
  returnFocus,
}: {
  decks: DeckToAsk[];
  startsWith: DeckToAsk | null;
  onClose: () => void;
  /** Called after closing. */
  onSaved: (quizId: string) => void;
  returnFocus: () => void;
}) {
  const id = useId();
  // Kept as it was when the form opened, also if the page behind it loads again.
  const [decks] = useState(() => offered.filter(({ cardCount }) => cardCount > 0));
  const [startName] = useState(startsWith?.name ?? "");
  const [title, setTitle] = useState(startName);
  const [deckId, setDeckId] = useState(startsWith?.id ?? null);
  const [wanted, setWanted] = useState(DEFAULT_COUNT);
  /** The id stays the same while the questions would. Trying again after a lost answer then can't add a second quiz. */
  const lastTry = useRef<{ from: string; quizId: string } | null>(null);

  const deck = decks.find((one) => one.id === deckId) ?? null;
  const counts = countsFor(deck?.cardCount ?? LIMITS.questionsPerQuiz);
  const count = counts.findLast((one) => one <= wanted) ?? counts[0];

  function chooseDeck(next: string | null) {
    const name = decks.find((one) => one.id === next)?.name ?? "";
    // Follows the deck until the student has typed a title.
    if (title === (deck?.name ?? "")) setTitle(name);
    setDeckId(next);
  }

  const { error, isSaving, save } = useTextForm({
    noun: "Quiz",
    isNew: true,
    send() {
      // The server made the questions on the first try, so another deck needs another quiz.
      const from = `${deckId} ${count}`;
      if (lastTry.current?.from !== from) lastTry.current = { from, quizId: crypto.randomUUID() };
      return createQuizAction(lastTry.current.quizId, { title, deckId, count });
    },
    focusOn: (field) => document.getElementById(`${id}-${field === "deckId" ? "deck" : "title"}`)?.focus(),
    onClose() {
      onClose();
      if (lastTry.current) onSaved(lastTry.current.quizId);
    },
    onNext() {},
  });

  const titleError = error?.field === "title" && error.error;
  const otherError = error && error.field !== "title" && error.error;
  return (
    <FormDialog
      title={startsWith ? "Make a quiz" : "New quiz"}
      description={
        startsWith
          ? "The fronts of random cards become the questions. You can change them later."
          : "Make the questions from a deck, or write them yourself."
      }
      isDirty={title !== startName || deckId !== (startsWith?.id ?? null)}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save(false);
        }}
      >
        {/* What is changed now would be lost when the dialog closes. */}
        <fieldset disabled={isSaving} className="flex min-w-0 flex-col gap-4">
          {!startsWith && (
            <LinkSelect
              id={`${id}-deck`}
              label="Questions from"
              none="No deck, I'll write them"
              value={deckId}
              options={decks.map(({ id, name }) => ({ id, title: name }))}
              onChange={chooseDeck}
            />
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-title`}>Title</Label>
            <Input
              id={`${id}-title`}
              dir="auto"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={LIMITS.quizTitle}
              autoComplete="off"
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? `${id}-title-error` : undefined}
            />
            {titleError && <FieldError inputId={`${id}-title`}>{titleError}</FieldError>}
          </div>
          {deck && (
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-count`}>Number of questions</Label>
              <Select value={String(count)} onValueChange={(next) => setWanted(Number(next))}>
                <SelectTrigger id={`${id}-count`} aria-describedby={`${id}-help`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {counts.map((one) => (
                    <SelectItem key={one} value={String(one)}>
                      {one === deck.cardCount ? `${one} (all cards)` : one}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p id={`${id}-help`} className="text-sm text-muted-foreground">
                The backs of other cards become the wrong answers. Where there are fewer than three of
                them, you check your answer yourself.
              </p>
            </div>
          )}
          {otherError && (
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden />
              {otherError}
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" aria-busy={isSaving}>
              {isSaving && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
              Add quiz
            </Button>
          </DialogFooter>
        </fieldset>
      </form>
    </FormDialog>
  );
}
