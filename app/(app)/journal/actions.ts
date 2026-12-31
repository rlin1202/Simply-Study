"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { createJournalEntry, deleteJournalEntry, findBlankEntry } from "@/db/queries/journal";
import { isFull } from "@/db/queries/storage";
import { requireProfile, requireUserId } from "@/lib/auth/session";
import { dayIn } from "@/lib/journal/day";
import { journalEntryIdSchema } from "@/lib/journal/draft";
import { fullMessage } from "@/lib/storage-limits";

/**
 * Opens an empty entry with today's date: the newest one if it is from today and still blank, or
 * else a new one with the next number. Returns a message if there is no room for one.
 */
export async function createJournalEntryAction(): Promise<string> {
  const { userId, timezone } = await requireProfile();
  const today = dayIn(timezone, new Date());
  const blankId = await findBlankEntry(userId, today);
  if (!blankId && (await isFull(userId, "journal entries"))) return fullMessage("journal entries");
  const id = blankId ?? (await createJournalEntry(userId, today));
  // The list is in the layout, which would otherwise stay as it is.
  refresh();
  redirect(`/journal/${id}`);
}

/** Deletes an entry for good. An entry that is already gone counts as deleted. */
export async function deleteJournalEntryAction(entryId: unknown): Promise<void> {
  const userId = await requireUserId();
  const id = journalEntryIdSchema.safeParse(entryId);
  if (id.success) await deleteJournalEntry(userId, id.data);
}
