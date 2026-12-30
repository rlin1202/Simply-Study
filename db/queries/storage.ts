import { and, eq, isNotNull, isNull, ne, or } from "drizzle-orm";

import { db } from "@/db";
import type { Transaction } from "@/db/locks";
import { calendarEvents, calendarSources, journalEntries, notes, reminders, tags, taskDoBlocks, tasks } from "@/db/schema";
import { MAX_PER_USER, type Limited } from "@/lib/storage-limits";

const TABLES = {
  tasks,
  tags,
  notes,
  "journal entries": journalEntries,
  calendars: calendarSources,
  events: calendarEvents,
  "planned times": taskDoBlocks,
  reminders,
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
  const isCounted =
    kind === "events"
      ? or(
          isNull(calendarEvents.icsUid),
          and(isNotNull(calendarEvents.deletedAt), ne(calendarEvents.recurrenceId, "")),
        )
      : undefined;
  const count = await on.$count(table, and(eq(table.userId, userId), isCounted));
  return count >= MAX_PER_USER[kind];
}
