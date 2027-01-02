import { and, asc, desc, eq, isNotNull, isNull, not, sql } from "drizzle-orm";

import { db } from "@/db";
import { notes } from "@/db/schema";
import { FIRST_SAVED, NOT_CREATED, type SaveResult } from "@/lib/autosave/types";
import { countWords, excerptOf } from "@/lib/text/markdown";

import { makeRoom } from "./deleted";
import { FOREIGN_KEY_VIOLATION, postgresCode } from "./postgres-code";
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

/** The user's notes without the deleted ones. Every query starts from this, or from ownNote. */
export const notesOf = (userId: string) => and(eq(notes.userId, userId), isNull(notes.deletedAt));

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
    .where(and(notesOf(userId), isNull(notes.archivedAt), withBlank ? undefined : not(isBlank)))
    .orderBy(desc(notes.lastEditedAt), asc(notes.id));
  return limit === undefined ? query : query.limit(limit);
}

/** Which notes the page of Notes shows. */
export type NoteView = { kind: "all" | "archived" } | { kind: "folder"; folderId: string };
export type NoteCardItem = NoteListItem & NotePlace;
/** Where a note is kept. It isn't part of the text, so it has no version and is changed by itself. */
export type NotePlace = { folderId: string | null; isPinned: boolean; isArchived: boolean };

export const placeColumns = {
  folderId: notes.folderId,
  isPinned: sql<boolean>`${notes.pinnedAt} IS NOT NULL`,
  isArchived: sql<boolean>`${notes.archivedAt} IS NOT NULL`,
};

/**
 * One view of the page of Notes: pinned notes first, the last pinned at the top, and then by the last
 * edit. Blank ones are left out as in listNotes. An archived note keeps its pin for when it comes back,
 * but among the archived ones it counts for nothing.
 */
export async function listNotesIn(
  userId: string,
  view: NoteView,
  withBlank = false,
): Promise<NoteCardItem[]> {
  const isArchived = view.kind === "archived";
  return db
    .select({
      id: notes.id,
      title: notes.title,
      excerpt: notes.excerpt,
      lastEditedAt: notes.lastEditedAt,
      ...placeColumns,
    })
    .from(notes)
    .where(
      and(
        notesOf(userId),
        isArchived ? isNotNull(notes.archivedAt) : isNull(notes.archivedAt),
        view.kind === "folder" ? eq(notes.folderId, view.folderId) : undefined,
        withBlank ? undefined : not(isBlank),
      ),
    )
    .orderBy(
      ...(isArchived ? [] : [sql`${notes.pinnedAt} DESC NULLS LAST`]),
      desc(notes.lastEditedAt),
      asc(notes.id),
    );
}

/** Null if the user has no such note. */
export async function getNotePlace(userId: string, noteId: string): Promise<NotePlace | null> {
  const [place] = await db.select(placeColumns).from(notes).where(ownNote(userId, noteId));
  return place ?? null;
}

/**
 * Moves, pins or archives a note, and leaves alone what is not in `change`. The text keeps its version
 * and the time of its last edit, so an open editor goes on saving and the note keeps its place in the
 * list. The composite foreign key refuses a folder of someone else like one that is gone.
 */
export async function organizeNote(
  userId: string,
  noteId: string,
  { folderId, isPinned, isArchived }: Partial<NotePlace>,
): Promise<"saved" | "not-found" | "folder-gone"> {
  const since = (isSet: boolean | undefined) => (isSet === undefined ? undefined : isSet ? new Date() : null);
  try {
    const result = await db
      .update(notes)
      .set({ id: noteId, folderId, pinnedAt: since(isPinned), archivedAt: since(isArchived) })
      .where(ownNote(userId, noteId));
    return result.rowCount === 1 ? "saved" : "not-found";
  } catch (error) {
    if (postgresCode(error) === FOREIGN_KEY_VIOLATION) return "folder-gone";
    throw error;
  }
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
    .where(and(notesOf(userId), isNull(notes.archivedAt), isBlank))
    .orderBy(desc(notes.createdAt), asc(notes.id));
}

const contentOf = ({ title, bodyMd }: NoteDraft) => ({
  title,
  bodyMd,
  excerpt: excerptOf(bodyMd),
  wordCount: countWords(bodyMd),
});

/**
 * Null if the id is taken: by the same note from another try or tab, or by another student. If the
 * folder was deleted since the page was opened, the note goes into none, because the text matters more.
 */
async function createNote(
  userId: string,
  noteId: string,
  draft: NoteDraft,
  folderId: string | null,
): Promise<{ version: number } | null> {
  try {
    const [created] = await db
      .insert(notes)
      .values({ id: noteId, userId, folderId, contentVersion: FIRST_SAVED, ...contentOf(draft) })
      // Without a target. The id is in two unique indexes, and with only one named here, two tries at the
      // same moment can fail at the other.
      .onConflictDoNothing()
      .returning({ version: notes.contentVersion });
    return created ?? null;
  } catch (error) {
    if (folderId === null || postgresCode(error) !== FOREIGN_KEY_VIOLATION) throw error;
    return createNote(userId, noteId, draft, null);
  }
}

/**
 * Saves the note if nobody has changed it since `baseVersion`, or creates it if that is NOT_CREATED.
 *
 * The version check and the write are one UPDATE, so of two saves from the same version exactly
 * one succeeds, without holding a lock while the student types. Of two that create it, the primary
 * key lets one through, and the other gets the same answer as after a change in another tab. A save
 * that knows a later version never creates, so a deleted note doesn't come back.
 *
 * The row of a deleted note keeps its id taken, so a tab that never heard of the note's first save,
 * such as a copy of the tab, gets "missing" too. Once the row is really gone, such a tab creates the
 * note again. That is left on purpose: all it can send is its own text that isn't saved anywhere.
 */
export async function saveNote(
  userId: string,
  noteId: string,
  baseVersion: number,
  draft: NoteDraft,
  /** Where "New note" was pressed. Only the first save looks at it. */
  folderId: string | null = null,
): Promise<SaveResult<NoteDraft>> {
  if (baseVersion === NOT_CREATED) {
    if (!(await getNote(userId, noteId))) {
      if (await isFull(userId, "notes")) return { status: "full" };
      const created = await createNote(userId, noteId, draft, folderId);
      if (created) {
        await makeRoom(userId, "notes");
        return { status: "saved", ...created };
      }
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

/**
 * Undo can bring it back for a day, see deleted.ts. Returns false if there is nothing to bring back. One
 * that is deleted already counts as deleted, because the answer to the first try can get lost.
 */
export async function deleteNote(userId: string, noteId: string): Promise<boolean> {
  const result = await db
    .update(notes)
    .set({ deletedAt: sql`coalesce(${notes.deletedAt}, now())` })
    .where(and(eq(notes.userId, userId), eq(notes.id, noteId)));
  return result.rowCount === 1;
}

/**
 * Brings a deleted note back where it was. Returns false if it isn't there any more. One that is back
 * already counts as restored, because the answer to the first try can get lost.
 */
export async function restoreNote(userId: string, noteId: string): Promise<boolean> {
  const result = await db
    .update(notes)
    .set({ deletedAt: null })
    .where(and(eq(notes.userId, userId), eq(notes.id, noteId)));
  return result.rowCount === 1;
}

const ownNote = (userId: string, noteId: string) => and(notesOf(userId), eq(notes.id, noteId));
