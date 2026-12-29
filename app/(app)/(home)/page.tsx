import type { Metadata } from "next";
import { cn } from "cn";
import Link from "next/link";
import { cache, Suspense } from "react";

import { UpcomingDayCard, upcomingDayName, upcomingDayTarget } from "@/components/calendar/upcoming-day";
import { CreateButton } from "@/components/editor/create-button";
import { ListErrorBoundary } from "@/components/editor/load-error";
import { JournalArt, NotesArt } from "@/components/illustrations/section-icons";
import { StudyView } from "@/components/illustrations/study-view";
import { AppPage } from "@/components/shell/app-page";
import { RefreshOnNewDay } from "@/components/shell/refresh-on-new-day";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { listMonthEvents, listOpenTasksDueBy } from "@/db/queries/calendar";
import { getActiveFocusSession, getReadyToResumeNote } from "@/db/queries/focus";
import { listJournalEntries } from "@/db/queries/journal";
import { listNotes } from "@/db/queries/notes";
import { requireAccount, requireProfile } from "@/lib/auth/session";
import { formatDate } from "@/lib/calendar/agenda";
import { placeEvents } from "@/lib/calendar/month";
import { buildHomeAgenda, homeRange, type HomeAgenda } from "@/lib/home/agenda";
import { describeSession } from "@/lib/home/focus";
import { greeting, partOfDay } from "@/lib/home/greeting";
import { dayIn, formatDay } from "@/lib/journal/day";

import { createJournalEntryAction } from "../journal/actions";
import { cardRow, PastDueList } from "./agenda-list";
import { FocusCard } from "./focus-card";
import { CardEmpty, HomePanel, LoadsAlone, SectionHeader } from "./home-card";

export const metadata: Metadata = { title: "Home" };

const RECENT_NOTES = 3;
const MAX_TODAY = 8;
const MAX_PAST_DUE = 5;
const MAX_PER_DAY = 4;

/** Every part is its own async component, so they load side by side and appear when ready. */
export default function HomePage() {
  return (
    <AppPage title="Home" hideTitleOnDesktop>
      <div className="flex flex-col gap-6">
        {/* Placeholders as high as what replaces them, or the page jumps when it arrives. */}
        <Suspense fallback={<Skeleton className="h-90.5 rounded-xl md:h-72" />}>
          <Banner>
            <ListErrorBoundary what="your focus session">
              <Suspense fallback={<Skeleton className="h-36.5 md:h-21.5" />}>
                <Focus />
              </Suspense>
            </ListErrorBoundary>
          </Banner>
        </Suspense>
        {/* On a phone past due tasks come before the week. Moving one copy with CSS would leave
            the keyboard order behind, so there are two and one is always hidden. This one appears
            together with the week, which would jump down otherwise. */}
        <Suspense fallback={<Skeleton className="h-56 rounded-lg" />}>
          <div className="empty:hidden lg:hidden">
            <ListErrorBoundary what="your past due tasks">
              <PastDuePanel />
            </ListErrorBoundary>
          </div>
          <Week />
        </Suspense>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <HomePanel title="Recent notes" link={{ href: "/notes", label: "All notes" }}>
            <LoadsAlone what="your notes">
              <RecentNotes />
            </LoadsAlone>
          </HomePanel>
          <div className="flex min-w-0 flex-col gap-6">
            <div className="empty:hidden max-lg:hidden">
              <ListErrorBoundary what="your past due tasks">
                <Suspense fallback={null}>
                  <PastDuePanel />
                </Suspense>
              </ListErrorBoundary>
            </div>
            <HomePanel title="Journal" link={{ href: "/journal", label: "All entries" }}>
              <LoadsAlone what="your journal">
                <Journal />
              </LoadsAlone>
            </HomePanel>
          </div>
        </div>
      </div>
    </AppPage>
  );
}

/**
 * The view with the greeting on it. On a phone it runs from edge to edge and the focus card
 * overlaps its lower end. From 768px the card sits inside it.
 */
async function Banner({ children }: { children: React.ReactNode }) {
  const [{ firstName }, { timezone }] = await Promise.all([requireAccount(), requireProfile()]);
  const now = new Date();
  const time = partOfDay(now, timezone);
  const today = dayIn(timezone, now);
  return (
    <div className="relative -mx-4 -mt-4 flex flex-col gap-6 md:mx-0 md:mt-0 md:min-h-72 md:justify-between md:p-6">
      <RefreshOnNewDay day={today} timeZone={timezone} />
      <StudyView time={time} className="absolute inset-x-0 top-0 h-68 w-full md:h-full md:rounded-xl" />
      <div
        data-scene={time}
        className="relative min-h-52 px-4 pt-6 text-scene-foreground md:min-h-0 md:p-0"
      >
        <p className="line-clamp-2 text-3xl font-extrabold tracking-tight break-words lg:text-4xl">
          {greeting(firstName, now, timezone)}
        </p>
        <p className="text-base font-semibold tabular-nums">
          {formatDate(today, { weekday: "long", month: "long", day: "numeric" })}
        </p>
      </div>
      <div className="relative px-4 md:w-full md:max-w-xl md:px-0">{children}</div>
    </div>
  );
}

async function Focus() {
  const { userId, timezone } = await requireProfile();
  const now = new Date();
  const [session, note] = await Promise.all([
    getActiveFocusSession(userId, now),
    getReadyToResumeNote(userId),
  ]);
  return <FocusCard session={session && describeSession(session, now, timezone)} note={note} />;
}

/** Past due and the week show parts of this. `cache` makes them share one load. */
const loadAgenda = cache(async (): Promise<HomeAgenda> => {
  const { userId, timezone: timeZone } = await requireProfile();
  const now = new Date();
  const range = homeRange(dayIn(timeZone, now));
  const [tasks, events] = await Promise.all([
    listOpenTasksDueBy(userId, range.to, timeZone),
    listMonthEvents(userId, range, timeZone),
  ]);
  return buildHomeAgenda({
    tasks,
    entries: placeEvents(events, range, timeZone),
    titles: new Map(events.map(({ id, title }) => [id, title])),
    now,
    timeZone,
  });
});

/** Nothing at all when nothing is past due, so the panel never scolds anyone for no reason. */
async function PastDuePanel() {
  const { pastDue } = await loadAgenda();
  if (pastDue.length === 0) return null;
  return (
    <HomePanel title="Past due" link={{ href: "/tasks", label: "All tasks" }}>
      <PastDueList tasks={pastDue} max={MAX_PAST_DUE} />
    </HomePanel>
  );
}

function Week() {
  return (
    <Panel role="region" aria-labelledby="home-week">
      <div className="px-2">
        <SectionHeader
          id="home-week"
          title="Today and the next 7 days"
          link={{ href: "/calendar", label: "Calendar" }}
        />
      </div>
      <ListErrorBoundary what="your week">
        <Days />
      </ListErrorBoundary>
    </Panel>
  );
}

/** Today, and the days after it that have something on them. As many columns as fit. */
async function Days() {
  const { day: today, today: items, upcoming } = await loadAgenda();
  return (
    <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2">
      {[{ day: today, items }, ...upcoming].map(({ day, items }) => (
        <UpcomingDayCard
          key={day}
          items={items}
          max={day === today ? MAX_TODAY : MAX_PER_DAY}
          emptyText="Nothing today."
          className={cn(day === today && "bg-highlight")}
        >
          <Link href={`/calendar?date=${day}`} className={upcomingDayTarget}>
            {upcomingDayName(day, today)}
          </Link>
        </UpcomingDayCard>
      ))}
    </ol>
  );
}

async function RecentNotes() {
  const { userId, timezone } = await requireProfile();
  const notes = await listNotes(userId, RECENT_NOTES);
  if (notes.length === 0) return <CardEmpty>No notes yet.</CardEmpty>;
  return (
    <ul className="divide-y divide-border">
      {notes.map((note) => (
        <li key={note.id}>
          <Link
            href={`/notes/${note.id}`}
            className={cardRow}
          >
            <NotesArt />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">
                {note.title || "Untitled note"}
              </span>{" "}
              {note.excerpt && (
                <span className="block truncate text-sm text-muted-foreground">{note.excerpt}</span>
              )}
            </span>{" "}
            <time
              dateTime={note.lastEditedAt.toISOString()}
              className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums"
            >
              {formatDay(dayIn(timezone, note.lastEditedAt))}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Journal() {
  const { userId, timezone } = await requireProfile();
  const [latest] = await listJournalEntries(userId, 1);
  const wroteToday = latest?.entryDate === dayIn(timezone, new Date());
  return (
    <div className="divide-y divide-border">
      {latest ? (
        <Link
          href={`/journal/${latest.id}`}
          className={cardRow}
        >
          <JournalArt />
          <span className="flex-1 font-bold tabular-nums">Entry #{latest.entryNumber}</span>{" "}
          <time
            dateTime={latest.entryDate}
            className="text-xs font-medium text-muted-foreground tabular-nums"
          >
            {wroteToday ? "Today" : formatDay(latest.entryDate)}
          </time>
        </Link>
      ) : (
        <CardEmpty>No entries yet.</CardEmpty>
      )}
      <div className="p-3">
        <CreateButton action={createJournalEntryAction} label="New entry" variant="outline" />
      </div>
    </div>
  );
}
