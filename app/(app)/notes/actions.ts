"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { createNote, deleteNote, listBlankNotes } from "@/db/queries/notes";
import { isFull } from "@/db/queries/storage";
import { requireUserId } from "@/lib/auth/session";
import { noteIdSchema } from "@/lib/notes/draft";
import { fullMessage } from "@/lib/storage-limits";

/** Opens an empty note, a new one if there is none. Returns a message if there is no room for one. */
export async function createNoteAction(): Promise<string> {
  const userId = await requireUserId();
  const [blank] = await listBlankNotes(userId);
  if (!blank && (await isFull(userId, "notes"))) return fullMessage("notes");
  const id = blank?.id ?? (await createNote(userId));
  // The list is in the layout, which would otherwise stay as it is.
  refresh();
  redirect(`/notes/${id}`);
}

/**
 * Deletes a note for good. A note that is already gone counts as deleted, because the student
 * has what they asked for.
 */
export async function deleteNoteAction(noteId: unknown): Promise<void> {
  const userId = await requireUserId();
  const id = noteIdSchema.safeParse(noteId);
  if (id.success) await deleteNote(userId, id.data);
}
