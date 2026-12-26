"use client";

import { useRouter } from "next/navigation";

import { BackLink } from "@/components/editor/back-link";
import { DeleteButton } from "@/components/editor/delete-button";
import { NoteFields } from "@/components/editor/note-fields";
import { SaveStatus } from "@/components/editor/save-status";
import type { OpenNote } from "@/db/queries/notes";

import { deleteNoteAction } from "../actions";

export function NoteEditor({ note }: { note: OpenNote }) {
  const router = useRouter();
  return (
    <NoteFields
      note={note}
      toolbar={({ status, hasBackup }, saver) => (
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
      )}
    />
  );
}
