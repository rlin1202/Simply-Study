import type { Metadata } from "next";
import { Suspense } from "react";

import { CreateButton } from "@/components/editor/create-button";
import { DocumentCard, DocumentGrid } from "@/components/editor/document-card";
import { ListErrorBoundary } from "@/components/editor/load-error";
import { ListSkeleton } from "@/components/editor/skeletons";
import { EmptyState } from "@/components/empty-state";
import { JournalArt } from "@/components/illustrations/section-icons";
import { AppPage } from "@/components/shell/app-page";
import { listJournalEntries, type JournalListItem } from "@/db/queries/journal";
import { requireUserId } from "@/lib/auth/session";
import { formatDay } from "@/lib/journal/day";
import { ENTRY_TYPE_LABELS } from "@/lib/journal/draft";

import { createJournalEntryAction } from "./actions";

export const metadata: Metadata = { title: "Journal" };

/** Every entry as a card. An open entry is a page of its own. */
export default function JournalPage() {
  return (
    <AppPage
      title="Journal"
      action={<CreateButton action={createJournalEntryAction} label="New entry" />}
    >
      <ListErrorBoundary what="your journal">
        <Suspense fallback={<ListSkeleton />}>
          <EntryList />
        </Suspense>
      </ListErrorBoundary>
    </AppPage>
  );
}

async function EntryList() {
  const entries = await listJournalEntries(await requireUserId());
  if (entries.length === 0) {
    return (
      <EmptyState
        icon={JournalArt}
        heading="No entries yet"
        guidance="Write down how your day or your studying went. Only you can see it."
        action={<CreateButton action={createJournalEntryAction} label="New entry" />}
      />
    );
  }

  return (
    <section aria-labelledby="entry-list-heading" className="flex flex-col gap-3">
      {/* Not the highest number, which stays higher after an entry is deleted. */}
      <h2 id="entry-list-heading" className="text-lg font-extrabold tabular-nums">
        {entries.length} {entries.length === 1 ? "entry" : "entries"}
      </h2>
      <DocumentGrid>
        {entries.map((entry) => (
          <DocumentCard
            key={entry.id}
            href={`/journal/${entry.id}`}
            title={`Entry #${entry.entryNumber}`}
            excerpt={entry.excerpt}
          >
            <p className="text-sm text-muted-foreground tabular-nums">
              <time dateTime={entry.entryDate}>{formatDay(entry.entryDate)}</time>
            </p>
            <p className="text-xs font-medium text-muted-foreground tabular-nums">
              {summaryOf(entry)}
            </p>
          </DocumentCard>
        ))}
      </DocumentGrid>
    </section>
  );
}

function summaryOf({ entryType, moodLevel, wordCount }: JournalListItem): string {
  const parts = [
    ENTRY_TYPE_LABELS[entryType],
    `${wordCount.toLocaleString("en-US")} ${wordCount === 1 ? "word" : "words"}`,
  ];
  if (moodLevel !== null) parts.push(`Mood ${moodLevel}/5`);
  return parts.join(" · ");
}
