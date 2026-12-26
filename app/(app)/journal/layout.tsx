import { Suspense } from "react";

import { CreateButton } from "@/components/editor/create-button";
import { ListDetail } from "@/components/editor/list-detail";
import { ListLink } from "@/components/editor/list-link";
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

/** The list is in the layout, so opening another entry loads only that entry. */
export default function JournalLayout({ children }: LayoutProps<"/journal">) {
  return (
    <AppPage
      title="Journal"
      action={<CreateButton action={createJournalEntryAction} label="New entry" />}
    >
      <ListDetail
        list={
          <ListErrorBoundary what="your journal">
            <Suspense fallback={<ListSkeleton />}>
              <EntryList />
            </Suspense>
          </ListErrorBoundary>
        }
      >
        {children}
      </ListDetail>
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
      <h2 id="entry-list-heading" className="px-3 text-lg font-extrabold tabular-nums">
        {entries.length} {entries.length === 1 ? "entry" : "entries"}
      </h2>
      <ul className="flex flex-col gap-1">
        {entries.map((entry) => (
          <li key={entry.id}>
            <ListLink id={entry.id} href={`/journal/${entry.id}`}>
              <h3 className="text-base font-bold tabular-nums">Entry #{entry.entryNumber}</h3>
              <p className="text-sm text-muted-foreground">
                <time dateTime={entry.entryDate} className="tabular-nums">
                  {formatDay(entry.entryDate)}
                </time>
              </p>
              <p className="text-xs font-medium text-muted-foreground tabular-nums">
                {summaryOf(entry)}
              </p>
            </ListLink>
          </li>
        ))}
      </ul>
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
