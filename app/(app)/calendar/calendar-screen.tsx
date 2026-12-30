"use client";

import { ChevronLeftIcon, ChevronRightIcon, CircleAlertIcon, PlusIcon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";

import { UpcomingList } from "@/components/calendar/upcoming-list";
import { AppPage } from "@/components/shell/app-page";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { CalendarTask } from "@/db/queries/calendar";
import type { UploadedCalendar } from "@/db/queries/calendar-import";
import { formatDate, groupByDay } from "@/lib/calendar/agenda";
import { addMonths, type EventEntry } from "@/lib/calendar/month";
import { UPCOMING_DAYS, type UpcomingDay } from "@/lib/calendar/upcoming";
import { focusFirst } from "@/lib/focus-first";
import { useNow } from "@/lib/hooks/use-now";

import { CalendarList } from "./calendar-list";
import { DayAgenda, editEventId, type CalendarEvent } from "./day-agenda";
import { EventDialog } from "./event-dialog";
import { MonthGrid } from "./month-grid";
import { UploadDialog } from "./upload-dialog";

const NEW_EVENT_ID = "new-event";

const monthOf = (day: string) => day.slice(0, 7);

/**
 * What to focus once another month has loaded, as a CSS selector. The page can be drawn anew
 * with the new month, which loses keyboard focus, so this has to live outside of it.
 */
let focusAfterLoad: string | null = null;
const requestFocus = (selector: string | null) => {
  focusAfterLoad = selector;
};

export function CalendarScreen({
  days,
  today,
  timeZone,
  events,
  entries,
  tasks,
  calendars,
  pastDueCount,
  upcoming,
}: {
  /** The 42 days of the grid. */
  days: string[];
  today: string;
  timeZone: string;
  events: CalendarEvent[];
  entries: EventEntry[];
  tasks: CalendarTask[];
  calendars: UploadedCalendar[];
  /** All open tasks that are past due, however old. */
  pastDueCount: number;
  upcoming: UpcomingDay[];
}) {
  const router = useRouter();
  const requested = useSearchParams().get("date");
  const [isLoading, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const headingId = useId();
  /** The open form. `eventId` is null for a new event. */
  const [form, setForm] = useState<{ eventId: string | null } | null>(null);
  /** The day of the event that was just saved, to focus once the form has closed. */
  const savedDay = useRef<string | null>(null);
  // Next.js hides a page instead of unmounting it, so Back would otherwise leave this open.
  useLayoutEffect(() => () => setForm(null), []);
  const now = useNow();

  // The second week always lies in the month, whatever weekday the month starts on.
  const month = monthOf(days[7]);
  // The address holds the selected day, so a reload and the Back button keep it.
  const fallback = monthOf(today) === month ? today : `${month}-01`;
  const selected = requested && monthOf(requested) === month && days.includes(requested) ? requested : fallback;

  const eventsById = useMemo(() => new Map(events.map((event) => [event.id, event])), [events]);
  const itemsByDay = useMemo(
    () => groupByDay(entries, tasks, { from: days[0], to: days[days.length - 1] }, timeZone),
    [entries, tasks, days, timeZone],
  );

  useEffect(() => {
    if (!focusAfterLoad) return;
    root.current?.querySelector<HTMLElement>(focusAfterLoad)?.focus();
    requestFocus(null);
  }, [month]);

  function select(day: string, focus: string | null) {
    const address = `/calendar?date=${day}`;
    if (monthOf(day) === month) {
      // Everything about this month is already here, so don't ask the server again.
      window.history.replaceState(null, "", address);
      if (focus) root.current?.querySelector<HTMLElement>(focus)?.focus();
      return;
    }
    requestFocus(focus);
    startTransition(() => router.push(address, { scroll: false }));
  }

  const selectAndFocus = (day: string) => select(day, `[data-day="${day}"]`);

  function onEventSaved(day: string) {
    const eventId = form?.eventId;
    setForm(null);
    // An event that stayed on its day keeps its button, and that is where the focus returns to.
    if (eventId && days.includes(day) && day === selected) return;
    savedDay.current = day;
    select(day, monthOf(day) === month ? null : `[data-day="${day}"]`);
  }

  function returnFocus(event: Event) {
    event.preventDefault();
    const day = savedDay.current;
    savedDay.current = null;
    const cell = day && root.current?.querySelector<HTMLElement>(`[data-day="${day}"]`);
    if (cell) cell.focus();
    else focusFirst(...(form?.eventId ? [editEventId(form.eventId)] : []), NEW_EVENT_ID);
  }

  const monthButton = (label: string, count: number, icon: React.ReactNode) => (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      data-step={count}
      onClick={() => select(addMonths(selected, count), `[data-step="${count}"]`)}
    >
      {icon}
    </Button>
  );

  return (
    <AppPage
      title="Calendar"
      action={
        <div className="flex gap-2">
          <UploadDialog calendars={calendars} />
          <Button id={NEW_EVENT_ID} aria-label="New event" onClick={() => setForm({ eventId: null })}>
            <PlusIcon aria-hidden />
            {/* One child, or the gap of the button would come between the two words. */}
            <span>
              New<span className="max-[359px]:hidden"> event</span>
            </span>
          </Button>
        </div>
      }
    >
      {error && (
        <Alert variant="destructive" className="mb-3">
          <CircleAlertIcon aria-hidden />
          {error}
        </Alert>
      )}
      <div ref={root} className="grid items-start gap-6 min-[1440px]:grid-cols-[1fr_320px] min-[1440px]:grid-rows-[auto_1fr]">
        <section aria-labelledby={headingId} aria-busy={isLoading} className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center gap-2">
            <h2 id={headingId} aria-live="polite" className="min-w-0 flex-1 text-lg font-extrabold">
              <span className="max-[359px]:hidden">
                {formatDate(days[7], { month: "long", year: "numeric" })}
              </span>
              <span className="min-[360px]:hidden">
                {formatDate(days[7], { month: "short", year: "numeric" })}
              </span>
            </h2>
            <Button variant="outline" data-today onClick={() => select(today, "[data-today]")}>
              Today
            </Button>
            {monthButton("Previous month", -1, <ChevronLeftIcon aria-hidden />)}
            {monthButton("Next month", 1, <ChevronRightIcon aria-hidden />)}
          </div>
          <MonthGrid
            labelledBy={headingId}
            days={days}
            month={month}
            today={today}
            now={now}
            timeZone={timeZone}
            selected={selected}
            itemsByDay={itemsByDay}
            eventsById={eventsById}
            onSelect={selectAndFocus}
          />
        </section>
        {/* As high as both rows, so the imported calendars stay right under the month. */}
        <div className="flex min-w-0 flex-col gap-6 min-[1440px]:row-span-2">
          <DayAgenda
            // A new day starts without the last one's open question or busy button.
            key={selected}
            day={selected}
            now={now}
            timeZone={timeZone}
            items={itemsByDay.get(selected) ?? []}
            eventsById={eventsById}
            onEdit={(eventId) => setForm({ eventId })}
            onError={setError}
          />
          <UpcomingList
            days={upcoming}
            today={today}
            daysAhead={UPCOMING_DAYS}
            pastDueCount={pastDueCount}
            onSelect={selectAndFocus}
          />
        </div>
        <CalendarList calendars={calendars} onError={setError} />
      </div>
      {form && (
        <EventDialog
          eventId={form.eventId}
          day={selected}
          timeZone={timeZone}
          onClose={() => setForm(null)}
          onSaved={onEventSaved}
          returnFocus={returnFocus}
        />
      )}
    </AppPage>
  );
}
