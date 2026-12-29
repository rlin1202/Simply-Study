"use client";

import { cn } from "cn";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NoteDraft, OpenNote } from "@/db/queries/notes";
import type { Autosaver } from "@/lib/autosave/autosaver";
import { useAutosave } from "@/lib/autosave/use-autosave";
import { useIsLoaded } from "@/lib/hooks/use-is-loaded";
import { MAX_TITLE_LENGTH, noteBackupSchema } from "@/lib/notes/draft";

import { BodyField } from "./body-field";
import { SaveProblem } from "./save-problem";
import { StatusBar } from "./status-bar";

const isSame = (a: NoteDraft, b: NoteDraft) => a.title === b.title && a.bodyMd === b.bodyMd;
const parseDraft = (value: unknown) => noteBackupSchema.safeParse(value).data ?? null;
const toText = ({ title, bodyMd }: NoteDraft) => [title, bodyMd].filter(Boolean).join("\n\n");

/**
 * An open note that saves while the student types, on the Notes page and beside the Focus timer.
 * Give it the note's id as `key`.
 */
export function NoteFields({
  note,
  isBoxed = false,
  beforeStatus,
  afterStatus,
}: {
  note: OpenNote;
  /** Puts borders around the fields and fills the width, for the panel on the Focus page. */
  isBoxed?: boolean;
  /** What to show around the save status, such as a way back. */
  beforeStatus?: React.ReactNode;
  afterStatus?: (saver: Autosaver<NoteDraft>) => React.ReactNode;
}) {
  const router = useRouter();
  const id = useId();
  const isLoaded = useIsLoaded();
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const problemRef = useRef<HTMLDivElement>(null);
  const { saver, ...state } = useAutosave<NoteDraft>({
    initial: note,
    url: `/api/notes/${note.id}`,
    storageKey: `simply-study:note:${note.id}`,
    parseDraft,
    isSame,
    onSaved: router.refresh,
  });
  const { draft } = state;

  // A new note is ready to type in. An existing one keeps the focus where it was.
  const isNew = note.version === 1;
  useEffect(() => {
    if (isNew) titleRef.current?.focus();
  }, [isNew]);

  return (
    <div className={cn("flex flex-1 flex-col gap-4", !isBoxed && "min-h-full max-w-[68ch]")}>
      <StatusBar
        state={state}
        problemRef={problemRef}
        isBoxed={isBoxed}
        before={beforeStatus}
        after={afterStatus?.(saver)}
      />
      <SaveProblem
        ref={problemRef}
        state={state}
        saver={saver}
        noun="note"
        toText={toText}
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
          className={cn(
            "text-lg font-extrabold touch:text-lg",
            !isBoxed && "-mx-2 w-[calc(100%+1rem)] border-0 px-2",
          )}
        />
      </div>
      <BodyField
        ref={bodyRef}
        id={`${id}-body`}
        label="Text"
        isBoxed={isBoxed}
        value={draft.bodyMd}
        onChange={(bodyMd) => saver.change({ ...draft, bodyMd })}
      />
    </div>
  );
}
