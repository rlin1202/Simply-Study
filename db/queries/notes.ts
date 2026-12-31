import { and, asc, desc, eq, isNull, not, sql } from "drizzle-orm";

import { db } from "@/db";
import { notes } from "@/db/schema";
import type { SaveResult } from "@/lib/autosave/types";
import { countWords, excerptOf } from "@/lib/text/markdown";

type Note = typeof notes.$inferSelect;

export type NoteListItem = Pick<Note, "id" | "title" | "excerpt" | "lastEditedAt">;
export type NoteDraft = Pick<Note, "title" | "bodyMd">;
export type OpenNote = { id: string; version: number; draft: NoteDraft };

const openNoteColumns = {
  version: notes.contentVersion,
  title: notes.title,
  bodyMd: notes.bodyMd,
};

/** Opened with "New note", but nothing was ever saved in it. */
const isBlank = and(eq(notes.contentVersion, 1), eq(notes.title, ""), eq(notes.bodyMd, ""))!;

/**
 * The user's notes, last edited first, or only the first `limit` of them. The body is left out,
 * because it can be long. So are blank ones, unless `withBlank` is set: on a full account a student
 * has to see them to delete them.
 */
export async function listNotes(
  userId: string,
  limit?: number,
  withBlank = false,
): Promise<NoteListItem[]> {
  const query = db
    .select({
      id: notes.id,
      title: notes.title,
      excerpt: notes.excerpt,
      lastEditedAt: notes.lastEditedAt,
    })
    .from(notes)
    .where(and(eq(notes.userId, userId), isNull(notes.archivedAt), withBlank ? undefined : not(isBlank)))
    .orderBy(desc(notes.lastEditedAt), asc(notes.id));
  return limit === undefined ? query : query.limit(limit);
}

/** The note and its version, or null if the user has no such note. */
export async function getNote(userId: string, noteId: string): Promise<OpenNote | null> {
  const [note] = await db.select(openNoteColumns).from(notes).where(ownNote(userId, noteId));
  if (!note) return null;
  const { version, ...draft } = note;
  return { id: noteId, version, draft };
}

/**
 * The user's blank notes, newest first, all of them because a browser can still have text for any.
 *
 * They stay when a student leaves without typing. To delete one then could take away a note that
 * another tab has just started, and to open it again for the next "New note" would let two tabs write
 * over each other's text. The server can't know which ones are safe to delete, so it never does.
 */
export async function listBlankNotes(userId: string): Promise<{ id: string }[]> {
  return db
    .select({ id: notes.id })
    .from(notes)
    .where(and(eq(notes.userId, userId), isNull(notes.archivedAt), isBlank))
    .orderBy(desc(notes.createdAt), asc(notes.id));
}

/** Creates an empty note and returns its id. */
export async function createNote(userId: string): Promise<string> {
  const [{ id }] = await db.insert(notes).values({ userId }).returning({ id: notes.id });
  return id;
}

/**
 * Saves the note if nobody has changed it since `baseVersion`.
 *
 * The version check and the write are one UPDATE, so of two saves from the same version exactly
 * one succeeds, without holding a lock while the student types.
 */
export async function saveNote(
  userId: string,
  noteId: string,
  baseVersion: number,
  draft: NoteDraft,
): Promise<SaveResult<NoteDraft>> {
  const { title, bodyMd } = draft;
  const [saved] = await db
    .update(notes)
    .set({
      title,
      bodyMd,
      excerpt: excerptOf(bodyMd),
      wordCount: countWords(bodyMd),
      contentVersion: sql`${notes.contentVersion} + 1`,
      lastEditedAt: new Date(),
    })
    .where(and(ownNote(userId, noteId), eq(notes.contentVersion, baseVersion)))
    .returning({ version: notes.contentVersion });
  if (saved) return { status: "saved", version: saved.version };

  const current = await getNote(userId, noteId);
  if (!current) return { status: "missing" };
  // The same text is already there: an earlier try was saved, but its answer never arrived.
  if (current.draft.title === title && current.draft.bodyMd === bodyMd) {
    return { status: "saved", version: current.version };
  }
  return { status: "conflict", version: current.version, draft: current.draft };
}

/** Deletes the note for good. Returns false if the user has no such note. */
export async function deleteNote(userId: string, noteId: string): Promise<boolean> {
  const result = await db.delete(notes).where(ownNote(userId, noteId));
  return result.rowCount === 1;
}

const ownNote = (userId: string, noteId: string) =>
  and(eq(notes.userId, userId), eq(notes.id, noteId));
