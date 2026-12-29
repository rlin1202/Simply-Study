import type { Metadata } from "next";
import { cn } from "cn";
import Link from "next/link";
import { cache, Suspense } from "react";

import { CreateButton } from "@/components/editor/create-button";
import { ListErrorBoundary } from "@/components/editor/load-error";
import { JournalArt, NotesArt } from "@/components/illustrations/section-icons";
import { StudyView } from "@/components/illustrations/study-view";
import { AppPage } from "@/components/shell/app-page";
import { RefreshOnNewDay } from "@/components/shell/refresh-on-new-day";
import { Skeleton } from "@/components/ui/skeleton";
import { listMonthEvents, listOpenTasksDueBy } from "@/db/queries/calendar";
import { getActiveFocusSession, getReadyToResumeNote } from "@/db/queries/focus";
import { listJournalEntries } from "@/db/queries/journal";
import { listNotes } from "@/db/queries/notes";
import { requireAccount, requireProfile } from "@/lib/auth/session";
import { formatDate } from "@/lib/calendar/agenda";
import { placeEvents } from "@/lib/calendar/month";
import { buildHomeAgenda, homeRange, type AgendaRow, type HomeAgenda } from "@/lib/home/agenda";
import { describeSession } from "@/lib/home/focus";
import { greeting, partOfDay } from "@/lib/home/greeting";
import { dayIn, formatDay } from "@/lib/journal/day";

import { createJournalEntryAction } from "../journal/actions";
import { cardRow, DayList, PastDueList } from "./agenda-list";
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
      <PastDueList
        rows={pastDue}
        max={MAX_PAST_DUE}
        more={{ href: "/tasks", label: "past due" }}
      />
    </HomePanel>
  );
}

function Week() {
  return (
    <section aria-labelledby="home-week" className="flex flex-col gap-2">
      <SectionHeader
        id="home-week"
        title="Today and the next 7 days"
        link={{ href: "/calendar", label: "Calendar" }}
      />
      <ListErrorBoundary what="your week">
        <Days />
      </ListErrorBoundary>
    </section>
  );
}

/** Eight columns from 1280px. Below that one row per day, without the empty days. */
async function Days() {
  const { day: today, today: rows, upcoming } = await loadAgenda();
  return (
    <div className="grid gap-2 xl:grid-cols-8">
      <Day day={today} rows={rows} isToday />
      {upcoming.map(({ day, rows }) => (
        <Day key={day} day={day} rows={rows} />
      ))}
    </div>
  );
}

function Day({ day, rows, isToday = false }: { day: string; rows: AgendaRow[]; isToday?: boolean }) {
  const id = `home-${day}`;
  const isFirstOfMonth = day.endsWith("-01");
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "flex min-w-0 gap-2 rounded-lg p-2 xl:min-h-36 xl:flex-col xl:p-1.5",
        isToday ? "bg-highlight" : "bg-muted",
        rows.length === 0 && !isToday && "max-xl:hidden",
      )}
    >
      <h3 id={id} className={cn("w-14 shrink-0 xl:w-full", isToday && "text-primary")}>
        <span className="sr-only">
          {isToday && "Today, "}
          {formatDate(day, { weekday: "long", month: "long", day: "numeric" })}
        </span>
        <span
          aria-hidden
          className="flex flex-col items-center xl:flex-row xl:items-baseline xl:justify-between xl:px-1.5"
        >
          <span className={cn("text-sm font-bold", !isToday && "text-muted-foreground")}>
            {isToday
              ? "Today"
              : formatDate(day, { weekday: "short" }) +
                (isFirstOfMonth ? `, ${formatDate(day, { month: "short" })}` : "")}
          </span>
          <span className="text-2xl font-extrabold tabular-nums">{Number(day.slice(-2))}</span>
        </span>
      </h3>
      <div className="min-w-0 flex-1">
        {rows.length > 0 ? (
          <DayList
            rows={rows}
            max={isToday ? MAX_TODAY : MAX_PER_DAY}
            more={{ href: `/calendar?date=${day}`, label: isToday ? "today" : "on this day" }}
          />
        ) : (
          <p className={isToday ? "p-1.5 text-sm text-muted-foreground" : "sr-only"}>
            {isToday ? "Nothing today." : "Nothing on this day."}
          </p>
        )}
      </div>
    </section>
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
