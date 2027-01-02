import type { Metadata } from "next";
import { Suspense } from "react";

import { CreateButton } from "@/components/editor/create-button";
import { ListFocus } from "@/components/editor/list-focus";
import { ListErrorBoundary } from "@/components/editor/load-error";
import { UnsavedDrafts } from "@/components/editor/unsaved-drafts";
import { EmptyState } from "@/components/empty-state";
import { JournalArt } from "@/components/illustrations/section-icons";
import { Book, BookSkeleton } from "@/components/journal/book";
import { EntryLine } from "@/components/journal/entry-line";
import { MoodCalendar } from "@/components/journal/mood-calendar";
import { AppPage } from "@/components/shell/app-page";
import { KeepPlace } from "@/components/shell/keep-place";
import { removeOldDeleted } from "@/db/queries/deleted";
import { listBlankEntries, listJournalEntries } from "@/db/queries/journal";
import { isNearlyFull } from "@/db/queries/storage";
import { requireUserId } from "@/lib/auth/session";
import { formatDay, formatMonth } from "@/lib/journal/day";
import { groupByMonth } from "@/lib/journal/month";

import { entryLinkId } from "./[entryId]/section";
import { createJournalEntryAction } from "./actions";

export const metadata: Metadata = { title: "Journal" };

/** On phones the book covers the padding of the page. */
const TO_THE_EDGES = "max-md:-m-4";

/** An open book: a month of moods on the left, every entry on the right. */
export default function JournalPage() {
  return (
    <AppPage
      title="Journal"
      action={<CreateButton action={createJournalEntryAction} label="New entry" />}
    >
      <ListErrorBoundary what="your journal">
        <Suspense fallback={<BookSkeleton label="Loading the list…" className={TO_THE_EDGES} />}>
          <EntryList />
        </Suspense>
      </ListErrorBoundary>
    </AppPage>
  );
}

async function EntryList() {
  const userId = await requireUserId();
  const [blank, isAccountNearlyFull] = await Promise.all([
    listBlankEntries(userId),
    isNearlyFull(userId, "journal entries"),
    removeOldDeleted(userId, "journal entries"),
  ]);
  // Blank ones take room too, and only what is listed can be deleted.
  const entries = await listJournalEntries(userId, undefined, isAccountNearlyFull);
  const unsaved = <UnsavedDrafts blank={blank} kind="journal entry" owner={userId} />;
  const focus = <ListFocus key="focus" shown={String(entries.length)} fallback="main-content" />;
  if (entries.length === 0) {
    return (
      <>
        {focus}
        {unsaved}
        <EmptyState
          icon={JournalArt}
          heading="No entries yet"
          guidance="Write down how your day or your studying went. Only you can see it."
          action={<CreateButton action={createJournalEntryAction} label="New entry" />}
        />
      </>
    );
  }

  const oldest = entries[entries.length - 1];
  return (
    <>
      {focus}
      <Book
        className={TO_THE_EDGES}
        left={
          // It scrolls by itself when a day's entries make it higher than the window. The padding leaves
          // room for the focus rings, also at the sides of an entry, which reaches 8px into it.
          <div className="md:sticky md:top-16 md:-mx-3 md:-my-2 md:max-h-[calc(100dvh-5rem)] md:overflow-y-auto md:px-3 md:py-2 lg:top-6 lg:max-h-[calc(100dvh-3rem)]">
            <MoodCalendar entries={entries} />
          </div>
        }
        right={
          <section aria-labelledby="entry-list-heading" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline gap-x-2">
              {/* Not the highest number, which stays higher after an entry is deleted. */}
              <h2 id="entry-list-heading" className="text-lg font-extrabold tabular-nums">
                {entries.length} {entries.length === 1 ? "entry" : "entries"}
              </h2>
              <p className="text-sm text-muted-foreground">since {formatDay(oldest.entryDate)}</p>
            </div>
            <KeepPlace />
            {unsaved}
            {groupByMonth(entries).map(({ month, entries }) => (
              <section key={`${month}/${entries[0].id}`}>
                <h3 className="text-sm font-extrabold text-journal">{formatMonth(month)}</h3>
                <ul>
                  {entries.map((entry) => (
                    <EntryLine key={entry.id} id={entryLinkId(entry.id)} entry={entry} />
                  ))}
                </ul>
              </section>
            ))}
          </section>
        }
      />
    </>
  );
}
