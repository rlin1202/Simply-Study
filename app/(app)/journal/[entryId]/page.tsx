import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { getJournalEntry, getJournalNeighbors } from "@/db/queries/journal";
import { requireUserId } from "@/lib/auth/session";
import { journalEntryIdSchema } from "@/lib/journal/draft";

import { EntryEditor } from "./entry-editor";

/** `cache` makes the page and its title share one query. It compares ids, not `params`. */
const loadEntry = cache(async (id: string) => {
  const userId = await requireUserId();
  // Postgres fails on a uuid it cannot parse, so check before asking.
  const entryId = journalEntryIdSchema.safeParse(id);
  return entryId.success ? getJournalEntry(userId, entryId.data) : null;
});

export async function generateMetadata({
  params,
}: PageProps<"/journal/[entryId]">): Promise<Metadata> {
  const entry = await loadEntry((await params).entryId);
  return { title: entry ? `Journal entry #${entry.entryNumber}` : "Entry not found" };
}

/** loading.tsx is the Suspense boundary around this page. */
export default async function EntryPage({ params }: PageProps<"/journal/[entryId]">) {
  const entry = await loadEntry((await params).entryId);
  if (!entry) notFound();

  const neighbors = await getJournalNeighbors(await requireUserId(), entry.entryNumber);
  return <EntryEditor key={entry.id} entry={entry} neighbors={neighbors} />;
}
