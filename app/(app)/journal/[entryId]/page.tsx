import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { getJournalEntry, newJournalEntry } from "@/db/queries/journal";
import { requireUserId } from "@/lib/auth/session";
import { daySchema } from "@/lib/calendar/input";
import { journalEntryIdSchema } from "@/lib/journal/draft";

import { EntryEditor } from "./entry-editor";

type Props = PageProps<"/journal/[entryId]">;

/**
 * `cache` makes the page and its title share one query. It compares ids, not `params`. `newOn` is the
 * day of an entry that "New entry" opened, as with `?new` for a note.
 */
const loadEntry = cache(async (id: string, newOn: string | null) => {
  const userId = await requireUserId();
  // Postgres fails on a uuid it cannot parse, so check before asking.
  const entryId = journalEntryIdSchema.safeParse(id);
  if (!entryId.success) return null;
  return (
    (await getJournalEntry(userId, entryId.data)) ??
    (newOn ? newJournalEntry(userId, entryId.data, newOn) : null)
  );
});
const load = async ({ params, searchParams }: Props) =>
  loadEntry((await params).entryId, daySchema.safeParse((await searchParams).new).data ?? null);

export async function generateMetadata(props: Props): Promise<Metadata> {
  const entry = await load(props);
  if (!entry) return { title: "Entry not found" };
  return { title: entry.entryNumber ? `Journal entry #${entry.entryNumber}` : "New journal entry" };
}

/** loading.tsx is the Suspense boundary around this page. */
export default async function EntryPage(props: Props) {
  const entry = await load(props);
  if (!entry) notFound();

  return <EntryEditor key={entry.id} entry={entry} />;
}
