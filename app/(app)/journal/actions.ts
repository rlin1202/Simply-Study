"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";

import { deleteJournalEntry, findEntryAbout } from "@/db/queries/journal";
import { isFull } from "@/db/queries/storage";
import { requireProfile, requireUserId } from "@/lib/auth/session";
import { idSchema } from "@/lib/focus/input";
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

/**
 * Opens the entry about a focus session, or a page for a new one. Another tab can have written it since
 * the button was shown, so it looks again.
 */
export async function writeAboutSessionAction(sessionId: string): Promise<string> {
  const { userId, timezone } = await requireProfile();
  const id = idSchema.parse(sessionId);
  const entryId = await findEntryAbout(userId, id);
  if (entryId) redirect(`/journal/${entryId}`);
  if (await isFull(userId, "journal entries")) return fullMessage("journal entries");
  redirect(`/journal/${randomUUID()}?new=${dayIn(timezone, new Date())}&session=${id}`);
}

/** Deletes an entry. Works like deleteNoteAction. */
export async function deleteJournalEntryAction(entryId: unknown): Promise<boolean> {
  const userId = await requireUserId();
  const id = journalEntryIdSchema.safeParse(entryId);
  return id.success && (await deleteJournalEntry(userId, id.data));
}
