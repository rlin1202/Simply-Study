import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getJournalEntry } from "@/db/queries/journal";
import { requireUserId } from "@/lib/auth/session";
import { journalEntryIdSchema } from "@/lib/journal/draft";

import { EntryEditor } from "./entry-editor";

export const metadata: Metadata = { title: "Edit journal entry" };

/** loading.tsx is the Suspense boundary around this page. */
export default async function EntryPage({ params }: PageProps<"/journal/[entryId]">) {
  const userId = await requireUserId();
  // Postgres fails on a uuid it cannot parse, so check before asking.
  const entryId = journalEntryIdSchema.safeParse((await params).entryId);
  const entry = entryId.success ? await getJournalEntry(userId, entryId.data) : null;
  if (!entry) notFound();

  return <EntryEditor key={entry.id} entry={entry} />;
}
