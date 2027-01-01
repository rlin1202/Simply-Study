import { and, asc, desc, eq, gt, isNotNull, isNull, lt, not, sql } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { lockForUser } from "@/db/locks";
import { journalEntries } from "@/db/schema";
import { FIRST_SAVED, NOT_CREATED, type SaveResult } from "@/lib/autosave/types";
import { countWords, excerptOf } from "@/lib/text/markdown";

import { makeRoom } from "./deleted";
import { isFull } from "./storage";

type JournalEntry = typeof journalEntries.$inferSelect;

export type JournalEntryType = JournalEntry["entryType"];
export type JournalListItem = Pick<
  JournalEntry,
  "id" | "entryNumber" | "entryDate" | "entryType" | "moodLevel" | "wordCount"
> & {
  /** The start of the text on one line. */
  excerpt: string;
};
// Twice what an excerpt shows, for the Markdown that is removed from it.
const EXCERPT_SOURCE_LENGTH = 280;
/** What autosave writes. The type and the mood travel with the text, so one version covers all. */
export type JournalDraft = Pick<JournalEntry, "bodyMd" | "entryType" | "moodLevel">;
export type OpenJournalEntry = Pick<JournalEntry, "id" | "entryDate"> & {
  owner: string;
  /** Null until the first save, which gives the entry its number. */
  entryNumber: number | null;
  version: number;
  draft: JournalDraft;
  /** The entries written just before and just after this one, to turn the page. */
  older: JournalNeighbor | null;
  newer: JournalNeighbor | null;
};
export type JournalNeighbor = Pick<JournalEntry, "id" | "entryDate">;

/** Opened with "New entry" when that still created one at once, and nothing was ever saved in it. */
const blank = (entries: Record<"contentVersion" | "bodyMd" | "moodLevel", AnyPgColumn>) =>
  and(eq(entries.contentVersion, 1), eq(entries.bodyMd, ""), isNull(entries.moodLevel))!;

/** The user's entries without the deleted ones. Every query starts from this, or from ownEntry. */
const entriesOf = (userId: string, entries: Record<"userId" | "deletedAt", AnyPgColumn> = journalEntries) =>
  and(eq(entries.userId, userId), isNull(entries.deletedAt));

/**
 * The user's entries, newest first, or only the first `limit` of them. Blank ones are left out unless
 * `withBlank` is set, as in listNotes. Postgres sends only the start of each text, so the list stays
 * small however long the entries are.
 */
export async function listJournalEntries(
  userId: string,
  limit?: number,
  withBlank = false,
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
    .where(and(entriesOf(userId), withBlank ? undefined : not(blank(journalEntries))))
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
          entriesOf(userId, other),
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
  return { ...rest, owner: userId, draft: { bodyMd, entryType, moodLevel } };
}

/** An entry to write in that isn't in the database, after the newest one. The first save creates it. */
export async function newJournalEntry(
  userId: string,
  entryId: string,
  entryDate: string,
): Promise<OpenJournalEntry> {
  const [older] = await db
    .select({ id: journalEntries.id, entryDate: journalEntries.entryDate })
    .from(journalEntries)
    .where(and(entriesOf(userId), not(blank(journalEntries))))
    .orderBy(desc(journalEntries.entryNumber))
    .limit(1);
  return {
    id: entryId,
    owner: userId,
    entryNumber: null,
    entryDate,
    version: NOT_CREATED,
    draft: { bodyMd: "", entryType: "freeform", moodLevel: null },
    older: older ?? null,
    newer: null,
  };
}

/** The user's blank entries, newest first. Like listBlankNotes. */
export async function listBlankEntries(userId: string): Promise<{ id: string }[]> {
  return db
    .select({ id: journalEntries.id })
    .from(journalEntries)
    .where(and(entriesOf(userId), blank(journalEntries)))
    .orderBy(desc(journalEntries.entryNumber));
}

/**
 * Creates the entry with the user's next number. `entryDate` is the day in the student's own timezone
 * on which it was opened, from dayIn().
 *
 * Without the lock, two requests at once would read the same highest number and one would fail.
 * The unique index on (user_id, entry_number) finds that number in O(log n). Deleted entries count,
 * because Undo can bring one back with its number.
 *
 * Null if the id is taken, as in createNote.
 */
export async function createJournalEntry(
  userId: string,
  entryId: string,
  entryDate: string,
  draft: JournalDraft,
) {
  return db.transaction(async (tx) => {
    await lockForUser(tx, "journal", userId);
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${journalEntries.entryNumber}), 0) + 1` })
      .from(journalEntries)
      .where(eq(journalEntries.userId, userId));
    const [created] = await tx
      .insert(journalEntries)
      .values({
        id: entryId,
        userId,
        entryDate,
        entryNumber: next,
        contentVersion: FIRST_SAVED,
        wordCount: countWords(draft.bodyMd),
        ...draft,
      })
      .onConflictDoNothing({ target: journalEntries.id })
      .returning({ version: journalEntries.contentVersion });
    return created ?? null;
  });
}

/**
 * Saves the entry if nobody has changed it since `baseVersion`, or creates it with the day `entryDate`
 * if that is NOT_CREATED. Works like saveNote.
 */
export async function saveJournalEntry(
  userId: string,
  entryId: string,
  baseVersion: number,
  { bodyMd, entryType, moodLevel }: JournalDraft,
  entryDate?: string,
): Promise<SaveResult<JournalDraft>> {
  const draft = { bodyMd, entryType, moodLevel };
  if (baseVersion === NOT_CREATED) {
    if (entryDate && !(await getJournalEntry(userId, entryId))) {
      if (await isFull(userId, "journal entries")) return { status: "full" };
      await makeRoom(userId, "journal entries");
      const created = await createJournalEntry(userId, entryId, entryDate, draft);
      if (created) return { status: "saved", ...created };
    }
  } else {
    const [saved] = await db
      .update(journalEntries)
      .set({
        ...draft,
        wordCount: countWords(bodyMd),
        contentVersion: sql`${journalEntries.contentVersion} + 1`,
      })
      .where(and(ownEntry(userId, entryId), eq(journalEntries.contentVersion, baseVersion)))
      .returning({ version: journalEntries.contentVersion });
    if (saved) return { status: "saved", version: saved.version };
  }

  const current = await getJournalEntry(userId, entryId);
  if (!current) return { status: "missing" };
  const { version, draft: theirs } = current;
  // The same content is already there: an earlier try was saved, but its answer never arrived.
  const isSame =
    theirs.bodyMd === bodyMd && theirs.entryType === entryType && theirs.moodLevel === moodLevel;
  return isSame ? { status: "saved", version } : { status: "conflict", version, draft: theirs };
}

/** Undo can bring it back for a day, see deleted.ts. Returns false if the user has no such entry. */
export async function deleteJournalEntry(userId: string, entryId: string): Promise<boolean> {
  const result = await db
    .update(journalEntries)
    .set({ deletedAt: new Date() })
    .where(ownEntry(userId, entryId));
  return result.rowCount === 1;
}

/** Brings a deleted entry back with its number. Returns false if it isn't there any more. */
export async function restoreJournalEntry(userId: string, entryId: string): Promise<boolean> {
  const result = await db
    .update(journalEntries)
    .set({ deletedAt: null })
    .where(
      and(
        eq(journalEntries.userId, userId),
        eq(journalEntries.id, entryId),
        isNotNull(journalEntries.deletedAt),
      ),
    );
  return result.rowCount === 1;
}

const ownEntry = (userId: string, entryId: string) =>
  and(entriesOf(userId), eq(journalEntries.id, entryId));
