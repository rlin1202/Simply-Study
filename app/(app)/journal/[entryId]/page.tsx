import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { getJournalEntry, newJournalEntry } from "@/db/queries/journal";
import { listFocusTaskOptions } from "@/db/queries/focus";
import { requireProfile, requireUserId } from "@/lib/auth/session";
import { daySchema } from "@/lib/calendar/input";
import { idSchema } from "@/lib/focus/input";
import { journalEntryIdSchema } from "@/lib/journal/draft";

import { EntryEditor } from "./entry-editor";

type Props = PageProps<"/journal/[entryId]">;

/**
 * `cache` makes the page and its title share one query. It compares ids, not `params`. `newOn` is the
 * day of an entry that "New entry" opened, as with `?new` for a note. `about` is the focus session that it
 * is about, if it was opened from one.
 */
const loadEntry = cache(async (id: string, newOn: string | null, about: string | null) => {
  const userId = await requireUserId();
  // Postgres fails on a uuid it cannot parse, so check before asking.
  const entryId = journalEntryIdSchema.safeParse(id);
  if (!entryId.success) return null;
  return (
    (await getJournalEntry(userId, entryId.data)) ??
    (newOn ? newJournalEntry(userId, entryId.data, newOn, about) : null)
  );
});
const load = async ({ params, searchParams }: Props) => {
  const [{ entryId }, { new: newOn, session }] = await Promise.all([params, searchParams]);
  return loadEntry(entryId, daySchema.safeParse(newOn).data ?? null, idSchema.safeParse(session).data ?? null);
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  const entry = await load(props);
  if (!entry) return { title: "Entry not found" };
  return { title: entry.entryNumber ? `Journal entry #${entry.entryNumber}` : "New journal entry" };
}

/** loading.tsx is the Suspense boundary around this page. */
export default async function EntryPage(props: Props) {
  const entry = await load(props);
  if (!entry) notFound();

  const { userId, timezone } = await requireProfile();
  const taskOptions = await listFocusTaskOptions(userId, entry.draft.taskId);

  return <EntryEditor key={entry.id} entry={entry} taskOptions={taskOptions} timeZone={timezone} />;
}
