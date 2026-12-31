import { eq, max } from "drizzle-orm";

import { db } from "@/db";
import { journalEntries, notes } from "@/db/schema";

/*
 * "New note" and "New entry" used to create these at once. The app no longer does, but the ones from
 * then are still in the database.
 */

export async function blankNote(userId: string): Promise<string> {
  const [{ id }] = await db.insert(notes).values({ userId }).returning({ id: notes.id });
  return id;
}

export async function blankEntry(userId: string, entryDate: string): Promise<string> {
  const [{ last }] = await db
    .select({ last: max(journalEntries.entryNumber) })
    .from(journalEntries)
    .where(eq(journalEntries.userId, userId));
  const [{ id }] = await db
    .insert(journalEntries)
    .values({ userId, entryDate, entryNumber: (last ?? 0) + 1 })
    .returning({ id: journalEntries.id });
  return id;
}
