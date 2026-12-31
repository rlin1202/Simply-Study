"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";

import { deleteJournalEntry } from "@/db/queries/journal";
import { isFull } from "@/db/queries/storage";
import { requireProfile, requireUserId } from "@/lib/auth/session";
import { dayIn } from "@/lib/journal/day";
import { journalEntryIdSchema } from "@/lib/journal/draft";
import { fullMessage } from "@/lib/storage-limits";

/**
 * Opens a page for a new entry with today's date, or returns a message if there is no room for one.
 * As with notes, the first save creates the entry. The day is in the address, so it is still the
 * same if the text is saved after midnight.
 */
export async function createJournalEntryAction(): Promise<string> {
  const { userId, timezone } = await requireProfile();
  if (await isFull(userId, "journal entries")) return fullMessage("journal entries");
  redirect(`/journal/${randomUUID()}?new=${dayIn(timezone, new Date())}`);
}

/** Deletes an entry for good. An entry that is already gone counts as deleted. */
export async function deleteJournalEntryAction(entryId: unknown): Promise<void> {
  const userId = await requireUserId();
  const id = journalEntryIdSchema.safeParse(entryId);
  if (id.success) await deleteJournalEntry(userId, id.data);
}
