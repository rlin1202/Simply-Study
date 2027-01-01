import { useRouter } from "next/navigation";
import { useEffect } from "react";

import type { NoteDraft, OpenNote } from "@/db/queries/notes";
import { backupKey } from "@/lib/autosave/backup-key";
import { FIRST_SAVED } from "@/lib/autosave/types";
import { useAutosave } from "@/lib/autosave/use-autosave";
import { noteBackupSchema } from "@/lib/notes/draft";

const isSame = (a: NoteDraft, b: NoteDraft) => a.title === b.title && a.bodyMd === b.bodyMd;
const parseDraft = (value: unknown) => noteBackupSchema.safeParse(value).data ?? null;

/** The whole note as plain text, to compare or copy. */
export const noteToText = ({ title, bodyMd }: NoteDraft) =>
  [title, bodyMd].filter(Boolean).join("\n\n");

/**
 * An open note that saves while the student types, for its own page and for the panel beside the
 * Focus timer. Give the component the note's id as `key`.
 */
export function useNoteDraft(
  note: OpenNote,
  titleRef: React.RefObject<HTMLElement | null>,
  /** Where a new note goes with its first save. */
  folderId?: string | null,
) {
  const router = useRouter();
  const result = useAutosave<NoteDraft>({
    initial: note,
    url: `/api/notes/${note.id}`,
    storageKey: backupKey("note", note.id),
    owner: note.owner,
    folder: folderId ?? undefined,
    parseDraft,
    isSame,
    onSaved: router.refresh,
  });

  // A new note is ready to type in. An existing one keeps the focus where it was.
  const isNew = note.version < FIRST_SAVED;
  useEffect(() => {
    if (isNew) titleRef.current?.focus();
  }, [isNew, titleRef]);

  return result;
}
