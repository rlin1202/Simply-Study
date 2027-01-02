import { and, eq, isNotNull, lt, ne } from "drizzle-orm";

import { db } from "@/db";
import { journalEntries, notes } from "@/db/schema";
import { MAX_PER_USER } from "@/lib/storage-limits";

/*
 * A deleted note or journal entry keeps its row for a day, so that Undo can bring it back. These two
 * really remove such rows.
 */

const TABLES = { notes, "journal entries": journalEntries };
type Undoable = keyof typeof TABLES;

/** Far longer than Undo is offered, for a message that stays open under the pointer. */
const KEPT_MS = 24 * 60 * 60 * 1_000;

/**
 * Removes what the user deleted more than a day ago. Their list calls it, so no job is needed.
 * O(rows of this user), like the list itself.
 */
export async function removeOldDeleted(userId: string, kind: Undoable, now = new Date()): Promise<void> {
  const table = TABLES[kind];
  const isOld = lt(table.deletedAt, new Date(now.getTime() - KEPT_MS));
  await db.delete(table).where(and(eq(table.userId, userId), isOld));
}

/**
 * Call this before creating one. Deleted rows take room in the database, so they count for the limit.
 * On an account without room they are removed now, or deleting one would not make room for another.
 * Undo then comes too late, and says so.
 *
 * `newId` itself stays if it is a deleted one. A first save that arrives after its delete would else
 * remove the row that refuses it, and take its place.
 */
export async function makeRoom(userId: string, kind: Undoable, newId: string): Promise<void> {
  const table = TABLES[kind];
  const isOwn = eq(table.userId, userId);
  if ((await db.$count(table, isOwn)) < MAX_PER_USER[kind]) return;
  await db.delete(table).where(and(isOwn, isNotNull(table.deletedAt), ne(table.id, newId)));
}
