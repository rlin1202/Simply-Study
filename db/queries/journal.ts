import { and, desc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { journalEntries } from "@/db/schema";

export async function getJournalEntry(userId: string, entryId: string) {
  const [entry] = await db
    .select()
    .from(journalEntries)
    .where(and(eq(journalEntries.userId, userId), eq(journalEntries.id, entryId)));
  return entry;
}

export async function listJournalEntries(userId: string) {
  return db
    .select({
      id: journalEntries.id,
      entryNumber: journalEntries.entryNumber,
      entryDate: journalEntries.entryDate,
    })
    .from(journalEntries)
    .where(eq(journalEntries.userId, userId))
    .orderBy(desc(journalEntries.entryNumber));
}

/** Adds an entry with the user's next entry number. */
export async function createJournalEntry(userId: string, entryDate: string, bodyMd: string) {
  return db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ next: number }>(sql`
      WITH lock AS MATERIALIZED (
        SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))
      )
      SELECT COALESCE(MAX(${journalEntries.entryNumber}), 0) + 1 AS next
      FROM lock LEFT JOIN ${journalEntries} ON ${journalEntries.userId} = ${userId}
    `);
    const [entry] = await tx
      .insert(journalEntries)
      .values({ userId, entryNumber: Number(rows[0].next), entryDate, bodyMd })
      .returning();
    return entry;
  });
}
