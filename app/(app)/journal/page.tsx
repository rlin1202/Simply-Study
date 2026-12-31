import { cn } from "cn";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CreateButton } from "@/components/editor/create-button";
import { ListErrorBoundary } from "@/components/editor/load-error";
import { UnsavedDrafts } from "@/components/editor/unsaved-drafts";
import { EmptyState } from "@/components/empty-state";
import { JournalArt } from "@/components/illustrations/section-icons";
import { Book, BookSkeleton } from "@/components/journal/book";
import { MoodCalendar } from "@/components/journal/mood-calendar";
import { MoodFace } from "@/components/journal/mood-face";
import { AppPage } from "@/components/shell/app-page";
import { KeepPlace } from "@/components/shell/keep-place";
import { focusRing } from "@/components/ui/styles";
import { listBlankEntries, listJournalEntries, type JournalListItem } from "@/db/queries/journal";
import { isNearlyFull } from "@/db/queries/storage";
import { requireUserId } from "@/lib/auth/session";
import { formatDay, formatLongDay, formatMonth } from "@/lib/journal/day";
import { ENTRY_TYPE_LABELS, moodText } from "@/lib/journal/draft";
import { groupByMonth } from "@/lib/journal/month";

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
  ]);
  // Blank ones take room too, and only what is listed can be deleted.
  const entries = await listJournalEntries(userId, undefined, isAccountNearlyFull);
  const unsaved = <UnsavedDrafts blank={blank} kind="journal entry" owner={userId} />;
  if (entries.length === 0) {
    return (
      <>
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
    <Book
      className={TO_THE_EDGES}
      left={
        <div className="md:sticky md:top-16 lg:top-6">
          <MoodCalendar
            entries={entries.map(({ id, entryDate, moodLevel }) => ({ id, entryDate, moodLevel }))}
          />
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
                  <EntryLine key={entry.id} entry={entry} />
                ))}
              </ul>
            </section>
          ))}
        </section>
      }
    />
  );
}

function EntryLine({ entry }: { entry: JournalListItem }) {
  return (
    <li className="border-b border-journal-line">
      <Link
        href={`/journal/${entry.id}`}
        className={cn("-mx-2 flex flex-col gap-1 rounded-md px-2 py-3 hover:bg-journal-soft", focusRing)}
      >
        <span className="flex min-h-6 items-center justify-between gap-2">
          <time dateTime={entry.entryDate} className="font-extrabold">
            {formatLongDay(entry.entryDate)}
          </time>
          {entry.moodLevel !== null && <MoodFace level={entry.moodLevel} />}
        </span>
        {entry.excerpt && (
          <span dir="auto" className="line-clamp-2 text-sm wrap-anywhere">{entry.excerpt}</span>
        )}
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {summaryOf(entry)}
        </span>
      </Link>
    </li>
  );
}

function summaryOf({ entryNumber, entryType, moodLevel, wordCount }: JournalListItem): string {
  const parts = [
    `Entry #${entryNumber}`,
    ENTRY_TYPE_LABELS[entryType],
    `${wordCount.toLocaleString("en-US")} ${wordCount === 1 ? "word" : "words"}`,
  ];
  if (moodLevel !== null) parts.splice(1, 0, moodText(moodLevel));
  return parts.join(" · ");
}
