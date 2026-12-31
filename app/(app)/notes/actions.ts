"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";

import { deleteNote } from "@/db/queries/notes";
import { isFull } from "@/db/queries/storage";
import { requireUserId } from "@/lib/auth/session";
import { noteIdSchema } from "@/lib/notes/draft";
import { fullMessage } from "@/lib/storage-limits";

/**
 * Opens a page for a new note, or returns a message if there is no room for one. The note itself is
 * created by its first save, so nothing stays behind if the student types nothing.
 */
export async function createNoteAction(): Promise<string> {
  const userId = await requireUserId();
  if (await isFull(userId, "notes")) return fullMessage("notes");
  redirect(`/notes/${randomUUID()}?new`);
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
