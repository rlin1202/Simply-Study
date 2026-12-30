import type { Metadata } from "next";

import { RefreshOnNewDay } from "@/components/shell/refresh-on-new-day";
import { listMonthEvents, listMonthTasks, listOpenTasksDueBy } from "@/db/queries/calendar";
import { listUploadedCalendars } from "@/db/queries/calendar-import";
import { requireProfile, requireUserId } from "@/lib/auth/session";
import { daySchema } from "@/lib/calendar/input";
import { monthGrid, placeEvents } from "@/lib/calendar/month";
import { buildUpcoming, isPastDue, upcomingRange } from "@/lib/calendar/upcoming";
import { dayIn } from "@/lib/journal/day";

import { CalendarScreen } from "./calendar-screen";
import type { CalendarEvent } from "./day-agenda";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const userId = await requireUserId();
  const [{ timezone }, { date }] = await Promise.all([requireProfile(), searchParams]);
  const now = new Date();
  const today = dayIn(timezone, now);
  // A made-up address shows this month instead of an error.
  const month = monthGrid(daySchema.catch(today).parse(date));
  // Always counted from today, whatever month is open.
  const ahead = upcomingRange(today);

  const [events, tasks, calendars, comingEvents, openTasks] = await Promise.all([
    listMonthEvents(userId, month, timezone),
    listMonthTasks(userId, month, timezone),
    listUploadedCalendars(userId),
    listMonthEvents(userId, ahead, timezone),
    // Goes back to the oldest open task, so the past due ones can be counted too.
    listOpenTasksDueBy(userId, ahead.to, timezone),
  ]);
  return (
    <>
      <RefreshOnNewDay day={today} timeZone={timezone} />
      <CalendarScreen
        days={month.days}
        today={today}
        timeZone={timezone}
        events={events.map(toCalendarEvent)}
        // An event that repeats is sent once, and its dates only refer to it.
        entries={placeEvents(events, month, timezone)}
        tasks={tasks}
        calendars={calendars}
        pastDueCount={openTasks.filter((task) => isPastDue(task, now, today)).length}
        upcoming={buildUpcoming({
          tasks: openTasks,
          entries: placeEvents(comingEvents, ahead, timezone),
          titles: new Map(comingEvents.map(({ id, title }) => [id, title])),
          now,
          timeZone: timezone,
        })}
      />
    </>
  );
}

/** Leaves out what only the server needs, such as the repeat rule. */
const toCalendarEvent = ({
  id,
  title,
  description,
  url,
  rrule,
  calendarName,
  colorToken,
  canBecomeTask,
  seriesId,
  isOwn,
  linkedTask,
}: Awaited<ReturnType<typeof listMonthEvents>>[number]): CalendarEvent => ({
  id,
  title,
  description,
  url,
  repeats: rrule !== null,
  calendarName,
  colorToken,
  canBecomeTask,
  seriesId,
  isOwn,
  linkedTask,
});
