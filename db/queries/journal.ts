import { and, asc, desc, eq, gt, isNull, lt, not, sql } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { lockForUser } from "@/db/locks";
import { journalEntries } from "@/db/schema";
import type { SaveResult } from "@/lib/autosave/types";
import { countWords, excerptOf } from "@/lib/text/markdown";

type JournalEntry = typeof journalEntries.$inferSelect;

export type JournalEntryType = JournalEntry["entryType"];
export type JournalListItem = Pick<
  JournalEntry,
  "id" | "entryNumber" | "entryDate" | "entryType" | "moodLevel" | "wordCount"
> & {
  /** The start of the text on one line. */
  excerpt: string;
};
/** From before "New entry" opened a blank one again, there can be many. */
const MAX_BLANK = 20;
// Twice what an excerpt shows, for the Markdown that is removed from it.
const EXCERPT_SOURCE_LENGTH = 280;
/** What autosave writes. The type and the mood travel with the text, so one version covers all. */
export type JournalDraft = Pick<JournalEntry, "bodyMd" | "entryType" | "moodLevel">;
export type OpenJournalEntry = Pick<JournalEntry, "id" | "entryNumber" | "entryDate"> & {
  version: number;
  draft: JournalDraft;
  /** The entries written just before and just after this one, to turn the page. */
  older: JournalNeighbor | null;
  newer: JournalNeighbor | null;
};
export type JournalNeighbor = Pick<JournalEntry, "id" | "entryDate">;

/** Opened with "New entry", but nothing was ever saved in it. */
const blank = (entries: Record<"contentVersion" | "bodyMd" | "moodLevel", AnyPgColumn>) =>
  and(eq(entries.contentVersion, 1), eq(entries.bodyMd, ""), isNull(entries.moodLevel))!;

/**
 * The user's entries without blank ones, newest first, or only the first `limit` of them. Postgres sends only the
 * start of each text, so the list stays small however long the entries are.
 */
export async function listJournalEntries(
  userId: string,
  limit?: number,
): Promise<JournalListItem[]> {
  const query = db
    .select({
      id: journalEntries.id,
      entryNumber: journalEntries.entryNumber,
      entryDate: journalEntries.entryDate,
      entryType: journalEntries.entryType,
      moodLevel: journalEntries.moodLevel,
      wordCount: journalEntries.wordCount,
      start: sql<string>`left(${journalEntries.bodyMd}, ${EXCERPT_SOURCE_LENGTH})`,
    })
    .from(journalEntries)
    .where(and(eq(journalEntries.userId, userId), not(blank(journalEntries))))
    .orderBy(desc(journalEntries.entryNumber));
  const rows = await (limit === undefined ? query : query.limit(limit));
  return rows.map(({ start, ...entry }) => ({ ...entry, excerpt: excerptOf(start) }));
}

/**
 * The entry, its version and the entries around it, or null if the user has no such entry. It is
 * one query, so the entry never opens without the way to the others. The unique index on
 * (user_id, entry_number) finds each of them in O(log n), also when numbers in between were deleted.
 */
export async function getJournalEntry(
  userId: string,
  entryId: string,
): Promise<OpenJournalEntry | null> {
  const other = alias(journalEntries, "other");
  const nextTo = (compare: typeof lt, order: typeof desc) =>
    db
      .select({ id: other.id, entryDate: other.entryDate })
      .from(other)
      .where(
        and(
          eq(other.userId, userId),
          compare(other.entryNumber, journalEntries.entryNumber),
          not(blank(other)),
        ),
      )
      .orderBy(order(other.entryNumber))
      .limit(1);
  const older = nextTo(lt, desc).as("older");
  const newer = nextTo(gt, asc).as("newer");

  const [entry] = await db
    .select({
      id: journalEntries.id,
      entryNumber: journalEntries.entryNumber,
      entryDate: journalEntries.entryDate,
      older: { id: older.id, entryDate: older.entryDate },
      newer: { id: newer.id, entryDate: newer.entryDate },
      version: journalEntries.contentVersion,
      bodyMd: journalEntries.bodyMd,
      entryType: journalEntries.entryType,
      moodLevel: journalEntries.moodLevel,
    })
    .from(journalEntries)
    .leftJoinLateral(older, sql`true`)
    .leftJoinLateral(newer, sql`true`)
    .where(ownEntry(userId, entryId));
  if (!entry) return null;
  const { bodyMd, entryType, moodLevel, ...rest } = entry;
  return { ...rest, draft: { bodyMd, entryType, moodLevel } };
}

/** The user's blank entries, newest first. Like listBlankNotes. */
export async function listBlankEntries(userId: string): Promise<{ id: string }[]> {
  return db
    .select({ id: journalEntries.id })
    .from(journalEntries)
    .where(and(eq(journalEntries.userId, userId), blank(journalEntries)))
    .orderBy(desc(journalEntries.entryNumber))
    .limit(MAX_BLANK);
}

/**
 * Turns the user's newest entry into one for `entryDate` if it is blank, and returns its id. Only
 * the newest, or the numbers would no longer follow the days.
 */
export async function reuseBlankEntry(userId: string, entryDate: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    // Without the lock, a newer entry could be created in between.
    await lockForUser(tx, "journal", userId);
    const [newest] = await tx
      .select({ id: journalEntries.id })
      .from(journalEntries)
      .where(eq(journalEntries.userId, userId))
      .orderBy(desc(journalEntries.entryNumber))
      .limit(1);
    if (!newest) return null;
    const [reused] = await tx
      .update(journalEntries)
      .set({ entryDate })
      .where(and(ownEntry(userId, newest.id), blank(journalEntries)))
      .returning({ id: journalEntries.id });
    return reused?.id ?? null;
  });
}

/**
 * Creates an empty entry with the user's next number and returns its id. `entryDate` is the day
 * in the user's own timezone, from dayIn().
 *
 * Without the lock, two requests at once would read the same highest number and one would fail.
 * The unique index on (user_id, entry_number) finds that number in O(log n).
 */
export async function createJournalEntry(userId: string, entryDate: string): Promise<string> {
  return db.transaction(async (tx) => {
    await lockForUser(tx, "journal", userId);
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${journalEntries.entryNumber}), 0) + 1` })
      .from(journalEntries)
      .where(eq(journalEntries.userId, userId));
    const [{ id }] = await tx
      .insert(journalEntries)
      .values({ userId, entryDate, entryNumber: next })
      .returning({ id: journalEntries.id });
    return id;
  });
}

/** Saves the entry if nobody has changed it since `baseVersion`. Works like saveNote. */
export async function saveJournalEntry(
  userId: string,
  entryId: string,
  baseVersion: number,
  draft: JournalDraft,
): Promise<SaveResult<JournalDraft>> {
  const { bodyMd, entryType, moodLevel } = draft;
  const [saved] = await db
    .update(journalEntries)
    .set({
      bodyMd,
      entryType,
      moodLevel,
      wordCount: countWords(bodyMd),
      contentVersion: sql`${journalEntries.contentVersion} + 1`,
    })
    .where(and(ownEntry(userId, entryId), eq(journalEntries.contentVersion, baseVersion)))
    .returning({ version: journalEntries.contentVersion });
  if (saved) return { status: "saved", version: saved.version };

  const current = await getJournalEntry(userId, entryId);
  if (!current) return { status: "missing" };
  const { version, draft: theirs } = current;
  // The same content is already there: an earlier try was saved, but its answer never arrived.
  const isSame =
    theirs.bodyMd === bodyMd && theirs.entryType === entryType && theirs.moodLevel === moodLevel;
  return isSame ? { status: "saved", version } : { status: "conflict", version, draft: theirs };
}

/** Deletes the entry for good. Returns false if the user has no such entry. */
export async function deleteJournalEntry(userId: string, entryId: string): Promise<boolean> {
  const result = await db.delete(journalEntries).where(ownEntry(userId, entryId));
  return result.rowCount === 1;
}

const ownEntry = (userId: string, entryId: string) =>
  and(eq(journalEntries.userId, userId), eq(journalEntries.id, entryId));
