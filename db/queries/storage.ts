import { eq } from "drizzle-orm";

import { db } from "@/db";
import type { Transaction } from "@/db/locks";
import { calendarSources, journalEntries, notes, tags, tasks } from "@/db/schema";
import { MAX_PER_USER, type Limited } from "@/lib/storage-limits";

const TABLES = {
  tasks,
  tags,
  notes,
  "journal entries": journalEntries,
  calendars: calendarSources,
};

/**
 * True if the user has no room for another one. O(rows of this user), read from an index.
 *
 * Call it before creating something. Two requests at once can both see the last free place and go
 * one over. That does no harm, so it is not worth a lock.
 *
 * Inside a transaction, pass it on. Otherwise this waits for a second connection.
 */
export async function isFull(
  userId: string,
  kind: Limited,
  on: Transaction | typeof db = db,
): Promise<boolean> {
  const table = TABLES[kind];
  return (await on.$count(table, eq(table.userId, userId))) >= MAX_PER_USER[kind];
}
