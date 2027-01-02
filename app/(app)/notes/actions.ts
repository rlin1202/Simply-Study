"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";

import { deleteNote } from "@/db/queries/notes";
import { isFull } from "@/db/queries/storage";
import { requireUserId } from "@/lib/auth/session";
import { folderIdSchema, noteIdSchema } from "@/lib/notes/draft";
import { fullMessage } from "@/lib/storage-limits";

/**
 * Opens a page for a new note, or returns a message if there is no room for one. The note itself is
 * created by its first save, so nothing stays behind if the student types nothing. That save also puts
 * it in the folder, which only counts if it is the student's own.
 */
export async function createNoteAction(folderId?: unknown): Promise<string> {
  const userId = await requireUserId();
  if (await isFull(userId, "notes")) return fullMessage("notes");
  const folder = folderIdSchema.safeParse(folderId);
  redirect(`/notes/${randomUUID()}?new${folder.success ? `&folder=${folder.data}` : ""}`);
}

/**
 * Deletes a note, and says whether there was one that restoreNoteAction can bring back. One that is
 * already gone counts as deleted, because the student has what they asked for.
 */
export async function deleteNoteAction(noteId: unknown): Promise<boolean> {
  const userId = await requireUserId();
  const id = noteIdSchema.safeParse(noteId);
  return id.success && (await deleteNote(userId, id.data));
}
