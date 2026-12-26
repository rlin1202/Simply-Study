"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { createJournalEntry, deleteJournalEntry } from "@/db/queries/journal";
import { isFull } from "@/db/queries/storage";
import { requireProfile, requireUserId } from "@/lib/auth/session";
import { dayIn } from "@/lib/journal/day";
import { journalEntryIdSchema } from "@/lib/journal/draft";
import { fullMessage } from "@/lib/storage-limits";

/**
 * Creates an empty entry with the next number and today's date, and opens it. Returns a message
 * if there is no room for one.
 */
export async function createJournalEntryAction(): Promise<string> {
  const { userId, timezone } = await requireProfile();
  if (await isFull(userId, "journal entries")) return fullMessage("journal entries");
  const id = await createJournalEntry(userId, dayIn(timezone, new Date()));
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
