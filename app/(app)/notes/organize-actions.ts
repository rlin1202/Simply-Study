"use server";

import { refresh } from "next/cache";

import {
  createNoteFolder,
  deleteNoteFolder,
  renameNoteFolder,
  type NoteFolder,
} from "@/db/queries/note-folders";
import { organizeNote, restoreNote } from "@/db/queries/notes";
import { isFull } from "@/db/queries/storage";
import type { RestoreResult } from "@/components/editor/undo-delete";
import { getUserId } from "@/lib/auth/session";
import { folderIdSchema, folderNameSchema, noteIdSchema, notePlaceSchema } from "@/lib/notes/draft";
import { fullMessage } from "@/lib/storage-limits";

/*
 * Where notes are kept: folders, pins and the archive. The user comes from the session, and the
 * arguments are unknown until they are checked. None of this sends a signed-out student to the login
 * page, because that would drop what is typed in the dialog or in the open note.
 */

type Result<Data = undefined> = { ok: true; data: Data } | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });
const DONE = { ok: true as const, data: undefined };
const SIGNED_OUT = "You're signed out. Sign in again in another tab, then try again.";
const NOTE_GONE = "This note is no longer there. It may have been deleted in another tab.";
const FOLDER_GONE = "This folder is no longer there. It may have been deleted in another tab.";
const NAME_TAKEN = "You already have a folder with this name.";

export async function createFolderAction(name: unknown): Promise<Result<NoteFolder>> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const input = folderNameSchema.safeParse(name);
  if (!input.success) return fail(input.error.issues[0].message);

  if (await isFull(userId, "note folders")) return fail(fullMessage("note folders"));
  const folder = await createNoteFolder(userId, input.data);
  if (!folder) return fail(NAME_TAKEN);
  refresh();
  return { ok: true, data: folder };
}

export async function renameFolderAction(folderId: unknown, name: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = folderIdSchema.safeParse(folderId);
  if (!id.success) return fail(FOLDER_GONE);
  const input = folderNameSchema.safeParse(name);
  if (!input.success) return fail(input.error.issues[0].message);

  const outcome = await renameNoteFolder(userId, id.data, input.data);
  if (outcome === "name-taken") return fail(NAME_TAKEN);
  refresh();
  return outcome === "saved" ? DONE : fail(FOLDER_GONE);
}

/** One that another tab has deleted counts as deleted, because the student has what they asked for. */
export async function deleteFolderAction(folderId: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = folderIdSchema.safeParse(folderId);
  if (id.success) await deleteNoteFolder(userId, id.data);
  refresh();
  return DONE;
}

/** Undo after deleting. "gone" means that trying again won't help. */
export async function restoreNoteAction(noteId: unknown): Promise<RestoreResult> {
  const userId = await getUserId();
  if (!userId) return "signed-out";
  const id = noteIdSchema.safeParse(noteId);
  if (!id.success || !(await restoreNote(userId, id.data))) return "gone";
  refresh();
  return "restored";
}

/** Moves, pins or archives a note. `change` has only what the student changed. */
export async function organizeNoteAction(noteId: unknown, change: unknown): Promise<Result> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = noteIdSchema.safeParse(noteId);
  const input = notePlaceSchema.safeParse(change);
  if (!id.success || !input.success) return fail(NOTE_GONE);

  const outcome = await organizeNote(userId, id.data, input.data);
  refresh();
  if (outcome === "folder-gone") return fail(FOLDER_GONE);
  return outcome === "saved" ? DONE : fail(NOTE_GONE);
}
