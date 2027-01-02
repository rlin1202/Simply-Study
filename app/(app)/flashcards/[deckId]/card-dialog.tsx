"use client";

import { useRef, useState } from "react";

import { FormDialog } from "@/components/form-dialog";
import type { TextHandle } from "@/components/rich-text/use-text-editor";
import type { Flashcard } from "@/db/queries/flashcards";

import { DescriptionField } from "../../tasks/description-field";
import { createCardAction, updateCardAction } from "../actions";
import { FormButtons } from "../form-buttons";
import { useTextForm } from "../use-text-form";

const BLANK = { frontMd: "", backMd: "" };

/** Adds a card when `card` is null, and otherwise edits it. */
export function CardDialog({
  deckId,
  card,
  onClose,
  returnFocus,
}: {
  deckId: string;
  card: Flashcard | null;
  onClose: () => void;
  returnFocus: (event: Event) => void;
}) {
  // Kept as it was when the form opened, also if the page behind it loads again.
  const [opened] = useState(card);
  const start = opened ?? BLANK;
  const [text, setText] = useState({ frontMd: start.frontMd, backMd: start.backMd });
  /** The id of a new card. Trying again after a lost answer then can't add a second one. */
  const [newId, setNewId] = useState(() => crypto.randomUUID());
  const front = useRef<TextHandle>(null);
  const back = useRef<TextHandle>(null);
  const { error, isSaving, save } = useTextForm({
    noun: "Card",
    isNew: !opened,
    send: () =>
      opened
        ? updateCardAction(opened.id, opened.version, text)
        : createCardAction(deckId, newId, text),
    focusOn: (field) => (field === "backMd" ? back : front).current?.focus(),
    onClose,
    onNext() {
      setText(BLANK);
      setNewId(crypto.randomUUID());
    },
  });

  return (
    <FormDialog
      title={opened ? "Edit card" : "New card"}
      description="The front asks, and the back answers."
      isDirty={text.frontMd !== start.frontMd || text.backMd !== start.backMd}
      focusFirst={() => front.current?.focus()}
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
        {/* Disabled while saving, or edits made in that moment would be lost. */}
        <fieldset disabled={isSaving} className="flex min-w-0 flex-col gap-4">
          <DescriptionField
            ref={front}
            label="Front"
            value={text.frontMd}
            onChange={(frontMd) => setText((before) => ({ ...before, frontMd }))}
            error={error?.field === "frontMd" ? error.error : null}
            disabled={isSaving}
          />
          <DescriptionField
            ref={back}
            label="Back"
            value={text.backMd}
            onChange={(backMd) => setText((before) => ({ ...before, backMd }))}
            error={error?.field === "backMd" ? error.error : null}
            disabled={isSaving}
          />
          <FormButtons
            noun="Card"
            isNew={!opened}
            isSaving={isSaving}
            error={error}
            onSaveAndGoOn={() => save(true)}
          />
        </fieldset>
      </form>
    </FormDialog>
  );
}
