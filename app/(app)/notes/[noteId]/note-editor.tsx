"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef } from "react";

import { BackLink } from "@/components/editor/back-link";
import { BodyField } from "@/components/editor/body-field";
import { DeleteButton } from "@/components/editor/delete-button";
import { SaveProblem } from "@/components/editor/save-problem";
import { SaveStatus } from "@/components/editor/save-status";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NoteDraft, OpenNote } from "@/db/queries/notes";
import { useAutosave } from "@/lib/autosave/use-autosave";
import { MAX_TITLE_LENGTH, noteBackupSchema } from "@/lib/notes/draft";

import { deleteNoteAction } from "../actions";

const isSame = (a: NoteDraft, b: NoteDraft) => a.title === b.title && a.bodyMd === b.bodyMd;
const parseDraft = (value: unknown) => noteBackupSchema.safeParse(value).data ?? null;
const toText = ({ title, bodyMd }: NoteDraft) => [title, bodyMd].filter(Boolean).join("\n\n");

export function NoteEditor({ note }: { note: OpenNote }) {
  const router = useRouter();
  const id = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const { saver, ...state } = useAutosave<NoteDraft>({
    initial: note,
    url: `/api/notes/${note.id}`,
    storageKey: `simply-study:note:${note.id}`,
    parseDraft,
    isSame,
    onSaved: router.refresh,
  });
  const { draft, status, hasBackup } = state;

  // A new note is ready to type in. An existing one keeps the focus where it was.
  const isNew = note.version === 1;
  useEffect(() => {
    if (isNew) titleRef.current?.focus();
  }, [isNew]);

  return (
    <div className="flex min-h-full max-w-[68ch] flex-col gap-4">
      <div className="flex items-center gap-2">
        <BackLink href="/notes" />
        <div className="flex-1">
          <SaveStatus status={status} hasBackup={hasBackup} />
        </div>
        <DeleteButton
          noun="note"
          onDelete={async () => {
            await deleteNoteAction(note.id);
            saver.discard();
            router.replace("/notes");
            router.refresh();
          }}
        />
      </div>
      <SaveProblem
        state={state}
        saver={saver}
        noun="note"
        toText={toText}
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-title`} className="text-muted-foreground">
          Title
        </Label>
        <Input
          ref={titleRef}
          id={`${id}-title`}
          value={draft.title}
          maxLength={MAX_TITLE_LENGTH}
          onChange={(event) => saver.change({ ...draft, title: event.target.value })}
          className="-mx-2 w-[calc(100%+1rem)] border-0 px-2 text-lg font-semibold md:text-lg"
        />
      </div>
      <BodyField
        id={`${id}-body`}
        label="Text"
        value={draft.bodyMd}
        onChange={(bodyMd) => saver.change({ ...draft, bodyMd })}
      />
    </div>
  );
}
