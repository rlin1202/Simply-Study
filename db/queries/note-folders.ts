import { and, asc, count, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { noteFolders, notes } from "@/db/schema";

import { postgresCode, UNIQUE_VIOLATION } from "./postgres-code";

export type NoteFolder = { id: string; name: string };
export type NoteFolderWithCount = NoteFolder & {
  /** Archived ones included, because they stay in their folder. */
  noteCount: number;
};

const folderColumns = { id: noteFolders.id, name: noteFolders.name };

/** The user's folders by name. O(folders + notes in them), and both have a limit. */
export async function listNoteFolders(userId: string): Promise<NoteFolderWithCount[]> {
  return (
    db
      .select({ ...folderColumns, noteCount: count(notes.id) })
      .from(noteFolders)
      // A left join keeps empty folders.
      .leftJoin(
        notes,
        and(
          eq(notes.userId, noteFolders.userId),
          eq(notes.folderId, noteFolders.id),
          isNull(notes.deletedAt),
        ),
      )
      .where(eq(noteFolders.userId, userId))
      .groupBy(noteFolders.id)
      .orderBy(asc(sql`lower(${noteFolders.name})`))
  );
}

/** Null if the user already has a folder with this name in any letter case. Works like createTag. */
export async function createNoteFolder(userId: string, name: string): Promise<NoteFolder | null> {
  const [folder] = await db
    .insert(noteFolders)
    .values({ userId, name })
    .onConflictDoNothing()
    .returning(folderColumns);
  return folder ?? null;
}

/** Notes refer to the folder's id, so this changes one row however many are in it. */
export async function renameNoteFolder(
  userId: string,
  folderId: string,
  name: string,
): Promise<"saved" | "name-taken" | "not-found"> {
  try {
    const result = await db.update(noteFolders).set({ name }).where(ownFolder(userId, folderId));
    return result.rowCount === 1 ? "saved" : "not-found";
  } catch (error) {
    if (postgresCode(error) === UNIQUE_VIOLATION) return "name-taken";
    throw error;
  }
}

/** Its notes stay, without a folder: the foreign key clears the link. False if there is no such folder. */
export async function deleteNoteFolder(userId: string, folderId: string): Promise<boolean> {
  const result = await db.delete(noteFolders).where(ownFolder(userId, folderId));
  return result.rowCount === 1;
}

const ownFolder = (userId: string, folderId: string) =>
  and(eq(noteFolders.userId, userId), eq(noteFolders.id, folderId));
