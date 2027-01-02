"use server";

import { refresh } from "next/cache";

import type { RestoreResult } from "@/components/editor/undo-delete";
import { restoreJournalEntry } from "@/db/queries/journal";
import { getUserId } from "@/lib/auth/session";
import { journalEntryIdSchema } from "@/lib/journal/draft";

/** Undo after deleting. Works like restoreNoteAction. */
export async function restoreJournalEntryAction(entryId: unknown): Promise<RestoreResult> {
  const userId = await getUserId();
  if (!userId) return "signed-out";
  const id = journalEntryIdSchema.safeParse(entryId);
  if (!id.success || !(await restoreJournalEntry(userId, id.data))) return "gone";
  refresh();
  return "restored";
}
