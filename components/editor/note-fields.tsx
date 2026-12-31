"use client";

import { useId, useRef } from "react";

import { TextArea } from "@/components/rich-text/text-area";
import { TextToolbar } from "@/components/rich-text/text-toolbar";
import { type TextHandle, useTextEditor } from "@/components/rich-text/use-text-editor";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OpenNote } from "@/db/queries/notes";
import { useIsLoaded } from "@/lib/hooks/use-is-loaded";
import { MAX_TITLE_LENGTH } from "@/lib/notes/draft";

import { SaveProblem } from "./save-problem";
import { StatusBar } from "./status-bar";
import { noteToText, useNoteDraft } from "./use-note-draft";

/** An open note as a form, for the panel on the Focus page. Give it the note's id as `key`. */
export function NoteFields({ note }: { note: OpenNote }) {
  const id = useId();
  const isLoaded = useIsLoaded();
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<TextHandle>(null);
  const problemRef = useRef<HTMLDivElement>(null);
  const { saver, ...state } = useNoteDraft(note, titleRef);
  const { draft } = state;
  const text = useTextEditor({
    ref: bodyRef,
    value: draft.bodyMd,
    onChange: (bodyMd) => saver.change({ ...saver.getState().draft, bodyMd }),
    attributes: { "aria-label": "Text", "data-on-paper": "" },
  });

  return (
    <div className="group/writing flex flex-1 flex-col gap-4">
      <StatusBar state={state} problemRef={problemRef} toolbar={<TextToolbar editor={text} />} />
      <SaveProblem
        ref={problemRef}
        state={state}
        saver={saver}
        noun="note"
        kind="notes"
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
      <div className="flex flex-1 flex-col gap-2">
        {/* The text isn't a form field, so it takes its name from `attributes`. */}
        <span aria-hidden className="text-sm font-medium text-muted-foreground">
          Text
        </span>
        <TextArea
          editor={text}
          value={draft.bodyMd}
          className="rounded-md border border-input px-3 py-2 leading-6 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
        />
      </div>
    </div>
  );
}
