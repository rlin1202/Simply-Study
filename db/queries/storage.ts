import { and, eq, isNotNull, isNull, ne, or } from "drizzle-orm";

import { db } from "@/db";
import type { Transaction } from "@/db/locks";
import { calendarEvents, calendarSources, flashcardDecks, flashcards, focusSessions, journalEntries, noteFolders, notes, quizzes, reminders, tags, taskDoBlocks, tasks } from "@/db/schema";
import { MAX_PER_USER, type Limited } from "@/lib/storage-limits";

const TABLES = {
  tasks,
  tags,
  notes,
  "note folders": noteFolders,
  "journal entries": journalEntries,
  calendars: calendarSources,
  events: calendarEvents,
  "planned times": taskDoBlocks,
  reminders,
  "focus sessions": focusSessions,
  decks: flashcardDecks,
  flashcards,
  quizzes,
};

/**
 * True if the user has no room for another one. O(rows of this user), read from an index.
 *
 * Call it before creating something. Requests at the same moment can all see the last free place and
 * go over the limit by as many as they are. Where that does no harm it is not worth a lock. Where a
 * page works through all rows, take `lockForUser` first, in the same transaction.
 *
 * Inside a transaction, pass it on. Otherwise this waits for a second connection.
 */
export async function isFull(
  userId: string,
  kind: Limited,
  on: Transaction | typeof db = db,
): Promise<boolean> {
  const table = TABLES[kind];
  const isCounted = {
    events: or(
      isNull(calendarEvents.icsUid),
      and(isNotNull(calendarEvents.deletedAt), ne(calendarEvents.recurrenceId, "")),
    ),
    // makeRoom removes the deleted ones when their place is needed.
    notes: isNull(notes.deletedAt),
    "journal entries": isNull(journalEntries.deletedAt),
  }[kind as string];
  const count = await on.$count(table, and(eq(table.userId, userId), isCounted));
  return count >= MAX_PER_USER[kind];
}

/** Earlier than isFull, so that what a student is deleting to make room doesn't go out of sight. */
export async function isNearlyFull(userId: string, kind: "notes" | "journal entries"): Promise<boolean> {
  const table = TABLES[kind];
  return (await db.$count(table, and(eq(table.userId, userId), isNull(table.deletedAt)))) >= 0.9 * MAX_PER_USER[kind];
}
