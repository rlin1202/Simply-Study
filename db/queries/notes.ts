import { and, asc, desc, eq, isNull, not, sql } from "drizzle-orm";

import { db } from "@/db";
import { notes } from "@/db/schema";
import { FIRST_SAVED, NOT_CREATED, type SaveResult } from "@/lib/autosave/types";
import { countWords, excerptOf } from "@/lib/text/markdown";

import { isFull } from "./storage";

type Note = typeof notes.$inferSelect;

export type NoteListItem = Pick<Note, "id" | "title" | "excerpt" | "lastEditedAt">;
export type NoteDraft = Pick<Note, "title" | "bodyMd">;
export type OpenNote = { id: string; owner: string; version: number; draft: NoteDraft };

const openNoteColumns = {
  version: notes.contentVersion,
  title: notes.title,
  bodyMd: notes.bodyMd,
};

/** Opened with "New note" when that still created a note at once, and nothing was ever saved in it. */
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
  return { id: noteId, owner: userId, version, draft };
}

/** A note to type in that isn't in the database. The first save creates it. */
export const newNote = (userId: string, noteId: string): OpenNote => ({
  id: noteId,
  owner: userId,
  version: NOT_CREATED,
  draft: { title: "", bodyMd: "" },
});

/**
 * The user's blank notes, newest first, all of them because a browser can still have text for any.
 *
 * None are added any more, because the first save creates a note. The server can't know which of the
 * old ones have text in some browser, so it never deletes them.
 */
export async function listBlankNotes(userId: string): Promise<{ id: string }[]> {
  return db
    .select({ id: notes.id })
    .from(notes)
    .where(and(eq(notes.userId, userId), isNull(notes.archivedAt), isBlank))
    .orderBy(desc(notes.createdAt), asc(notes.id));
}

const contentOf = ({ title, bodyMd }: NoteDraft) => ({
  title,
  bodyMd,
  excerpt: excerptOf(bodyMd),
  wordCount: countWords(bodyMd),
});

/** Null if the id is taken: by the same note from another try or tab, or by another student. */
async function createNote(userId: string, noteId: string, draft: NoteDraft) {
  const [created] = await db
    .insert(notes)
    .values({ id: noteId, userId, contentVersion: FIRST_SAVED, ...contentOf(draft) })
    .onConflictDoNothing({ target: notes.id })
    .returning({ version: notes.contentVersion });
  return created ?? null;
}

/**
 * Saves the note if nobody has changed it since `baseVersion`, or creates it if that is NOT_CREATED.
 *
 * The version check and the write are one UPDATE, so of two saves from the same version exactly
 * one succeeds, without holding a lock while the student types. Of two that create it, the primary
 * key lets one through, and the other gets the same answer as after a change in another tab. A save
 * that knows a later version never creates, so a deleted note doesn't come back.
 *
 * One case is left on purpose: a tab that never heard of the note's first save, such as a copy of the
 * tab, still creates it after it was deleted elsewhere. All it can send is its own text that isn't
 * saved anywhere, and "missing" would throw that away. To tell the two apart, the server would have to
 * remember every deleted id.
 */
export async function saveNote(
  userId: string,
  noteId: string,
  baseVersion: number,
  draft: NoteDraft,
): Promise<SaveResult<NoteDraft>> {
  if (baseVersion === NOT_CREATED) {
    if (!(await getNote(userId, noteId))) {
      if (await isFull(userId, "notes")) return { status: "full" };
      const created = await createNote(userId, noteId, draft);
      if (created) return { status: "saved", ...created };
    }
  } else {
    const [saved] = await db
      .update(notes)
      .set({
        ...contentOf(draft),
        contentVersion: sql`${notes.contentVersion} + 1`,
        lastEditedAt: new Date(),
      })
      .where(and(ownNote(userId, noteId), eq(notes.contentVersion, baseVersion)))
      .returning({ version: notes.contentVersion });
    if (saved) return { status: "saved", version: saved.version };
  }

  const current = await getNote(userId, noteId);
  if (!current) return { status: "missing" };
  // The same text is already there: an earlier try was saved, but its answer never arrived.
  if (current.draft.title === draft.title && current.draft.bodyMd === draft.bodyMd) {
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
