"use client";

import { useId, useRef } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OpenNote } from "@/db/queries/notes";
import { useIsLoaded } from "@/lib/hooks/use-is-loaded";
import { MAX_TITLE_LENGTH } from "@/lib/notes/draft";

import { BodyField } from "./body-field";
import { SaveProblem } from "./save-problem";
import { StatusBar } from "./status-bar";
import { noteToText, useNoteDraft } from "./use-note-draft";

/** An open note as a form, for the panel on the Focus page. Give it the note's id as `key`. */
export function NoteFields({ note }: { note: OpenNote }) {
  const id = useId();
  const isLoaded = useIsLoaded();
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const problemRef = useRef<HTMLDivElement>(null);
  const { saver, ...state } = useNoteDraft(note, titleRef);
  const { draft } = state;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <StatusBar state={state} problemRef={problemRef} />
      <SaveProblem
        ref={problemRef}
        state={state}
        saver={saver}
        noun="note"
        toText={noteToText}
        textRef={bodyRef}
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-title`} className="text-muted-foreground">
          Title
        </Label>
        <Input
          ref={titleRef}
          id={`${id}-title`}
          value={draft.title}
          readOnly={!isLoaded}
          maxLength={MAX_TITLE_LENGTH}
          onChange={(event) => saver.change({ ...draft, title: event.target.value })}
          className="text-lg font-extrabold touch:text-lg"
        />
      </div>
      <BodyField
        ref={bodyRef}
        id={`${id}-body`}
        value={draft.bodyMd}
        onChange={(bodyMd) => saver.change({ ...draft, bodyMd })}
      />
    </div>
  );
}
