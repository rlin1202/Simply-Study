import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense } from "react";

import { CreateButton } from "@/components/editor/create-button";
import { ListErrorBoundary } from "@/components/editor/load-error";
import { AppPage } from "@/components/shell/app-page";
import { Skeleton } from "@/components/ui/skeleton";
import { insetFocusRing } from "@/components/ui/styles";
import { listMonthEvents, listOpenTasksDueBy } from "@/db/queries/calendar";
import { getActiveFocusSession, getReadyToResumeNote } from "@/db/queries/focus";
import { listJournalEntries } from "@/db/queries/journal";
import { listNotes } from "@/db/queries/notes";
import { requireAccount, requireProfile } from "@/lib/auth/session";
import { formatDate } from "@/lib/calendar/agenda";
import { placeEvents } from "@/lib/calendar/month";
import { buildHomeAgenda, homeRange, type HomeAgenda } from "@/lib/home/agenda";
import { describeSession } from "@/lib/home/focus";
import { greeting } from "@/lib/home/greeting";
import { dayIn, formatDay } from "@/lib/journal/day";

import { createJournalEntryAction } from "../journal/actions";
import { AgendaList } from "./agenda-list";
import { FocusCard } from "./focus-card";
import { CardEmpty, HomeCard } from "./home-card";

export const metadata: Metadata = { title: "Home" };

const RECENT_NOTES = 3;
const MAX_TODAY = 8;
const MAX_PAST_DUE = 5;
const MAX_PER_DAY = 4;

/** Every card is its own async component, so they load side by side and appear when ready. */
export default function HomePage() {
  return (
    <AppPage title="Home">
      <div className="flex flex-col gap-6">
        <Suspense fallback={<Skeleton className="h-12 w-60" />}>
          <Greeting />
        </Suspense>
        <ListErrorBoundary what="your focus session">
          <Suspense fallback={<Skeleton className="h-24" />}>
            <Focus />
          </Suspense>
        </ListErrorBoundary>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <HomeCard title="Today" link={{ href: "/tasks", label: "All tasks" }} what="today">
            <Today />
          </HomeCard>
          <HomeCard
            title="Next 7 days"
            link={{ href: "/calendar", label: "Calendar" }}
            what="the next 7 days"
          >
            <Upcoming />
          </HomeCard>
          <HomeCard
            title="Recent notes"
            link={{ href: "/notes", label: "All notes" }}
            what="your notes"
          >
            <RecentNotes />
          </HomeCard>
          <HomeCard
            title="Journal"
            link={{ href: "/journal", label: "All entries" }}
            what="your journal"
          >
            <Journal />
          </HomeCard>
        </div>
      </div>
    </AppPage>
  );
}

async function Greeting() {
  const [{ firstName }, { timezone }] = await Promise.all([requireAccount(), requireProfile()]);
  const now = new Date();
  return (
    <div>
      <p className="text-lg font-semibold break-words">{greeting(firstName, now, timezone)}</p>
      <p className="text-sm text-muted-foreground tabular-nums">
        {formatDate(dayIn(timezone, now), { weekday: "long", month: "long", day: "numeric" })}
      </p>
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

/** Two cards show parts of this. `cache` makes them share one load. */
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

async function Today() {
  const { pastDue, today } = await loadAgenda();
  if (pastDue.length + today.length === 0) return <CardEmpty>Nothing due today.</CardEmpty>;
  return (
    <div className="divide-y divide-border">
      {pastDue.length > 0 && (
        <AgendaList
          rows={pastDue}
          max={MAX_PAST_DUE}
          more={{ href: "/tasks", label: "past due" }}
        />
      )}
      {today.length > 0 && (
        <AgendaList rows={today} max={MAX_TODAY} more={{ href: "/calendar", label: "today" }} />
      )}
    </div>
  );
}

async function Upcoming() {
  const { upcoming } = await loadAgenda();
  if (upcoming.length === 0) return <CardEmpty>Nothing in the next 7 days.</CardEmpty>;
  return (
    <div className="flex flex-col gap-3">
      {upcoming.map(({ day, rows }) => (
        <section key={day} aria-labelledby={`home-${day}`}>
          <h3 id={`home-${day}`} className="text-xs font-medium text-muted-foreground tabular-nums">
            {formatDate(day, { weekday: "long", month: "short", day: "numeric" })}
          </h3>
          <AgendaList
            rows={rows}
            max={MAX_PER_DAY}
            more={{ href: `/calendar?date=${day}`, label: "on this day" }}
          />
        </section>
      ))}
    </div>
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
            className={`${insetFocusRing} flex min-h-11 items-center gap-3 rounded-md py-2 hover:bg-accent hover:text-accent-foreground`}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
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
    <div className="flex flex-col items-start gap-3">
      {latest ? (
        <Link
          href={`/journal/${latest.id}`}
          className={`${insetFocusRing} flex min-h-9 w-full items-center gap-3 rounded-md py-1.5 text-sm hover:bg-accent hover:text-accent-foreground max-md:min-h-11`}
        >
          <span className="flex-1 font-semibold tabular-nums">Entry #{latest.entryNumber}</span>{" "}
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
      <CreateButton action={createJournalEntryAction} label="New entry" variant="outline" />
    </div>
  );
}
