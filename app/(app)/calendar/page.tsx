import type { Metadata } from "next";

import { RefreshOnNewDay } from "@/components/shell/refresh-on-new-day";
import { listMonthEvents, listMonthTasks, listOpenTasksDueBy } from "@/db/queries/calendar";
import { listUploadedCalendars } from "@/db/queries/calendar-import";
import { listPlannedWork, type CalendarPlannedWork } from "@/db/queries/planned-work";
import { listTags } from "@/db/queries/tags";
import { requireProfile, requireUserId } from "@/lib/auth/session";
import { daySchema } from "@/lib/calendar/input";
import { MAX_ENTRIES, monthGrid, placeEvents, type MonthEvent } from "@/lib/calendar/month";
import { buildUpcoming, isPastDue, upcomingRange } from "@/lib/calendar/upcoming";
import { dayIn } from "@/lib/journal/day";
import { nextReminders, placeReminders } from "@/lib/reminders/place";

import { loadReminders } from "../reminders/load";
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

  const [events, planned, tasks, calendars, comingEvents, openTasks, { loaded }, tags] = await Promise.all([
    listMonthEvents(userId, month, timezone),
    listPlannedWork(userId, month, timezone),
    listMonthTasks(userId, month, timezone),
    listUploadedCalendars(userId),
    listMonthEvents(userId, ahead, timezone),
    // Goes back to the oldest open task, so the past due ones can be counted too.
    listOpenTasksDueBy(userId, ahead.to, timezone),
    loadReminders(),
    listTags(userId),
  ]);
  const { reminders } = loaded;
  const reminderEntries = placeReminders(reminders, month, timezone);
  // Planned time first, because what is at the end can be left out.
  const entries = placeEvents([...planned.map(toMonthEvent), ...events], month, timezone);
  const placed = new Set(entries.map(({ eventId }) => eventId));
  return (
    <>
      <RefreshOnNewDay day={today} timeZone={timezone} />
      <CalendarScreen
        days={month.days}
        today={today}
        timeZone={timezone}
        // An event that repeats is sent once, and its dates only refer to it.
        events={[...events.map(toCalendarEvent), ...planned.map(toPlannedEvent)].filter(({ id }) => placed.has(id))}
        entries={entries}
        loaded={loaded}
        reminderEntries={reminderEntries}
        isCut={entries.length === MAX_ENTRIES || reminderEntries.length === MAX_ENTRIES}
        tasks={tasks}
        tags={tags}
        calendars={calendars}
        pastDueCount={openTasks.filter((task) => isPastDue(task, now, today)).length}
        upcoming={buildUpcoming({
          tasks: openTasks,
          entries: placeEvents(comingEvents, ahead, timezone),
          reminders: nextReminders(reminders, now, timezone),
          titles: new Map([...comingEvents, ...reminders].map(({ id, title }) => [id, title])),
          now,
          timeZone: timezone,
        })}
      />
    </>
  );
}

/** Planned time goes on the grid like a one-time event, so it needs no layout of its own. */
const toMonthEvent = ({ id, startsAt, endsAt }: CalendarPlannedWork): MonthEvent => ({
  id,
  isAllDay: false,
  startDate: null,
  endDate: null,
  startsAt,
  endsAt,
  timezone: "UTC",
  rrule: null,
  rruleUntilAt: null,
  exdates: [],
  replacedKeys: [],
});

const toPlannedEvent = ({ id, title, taskId, status }: CalendarPlannedWork): CalendarEvent => ({
  id,
  title,
  description: null,
  url: null,
  repeats: false,
  calendarName: "Planned time",
  colorToken: "neutral",
  canBecomeTask: false,
  seriesId: null,
  isOwn: false,
  linkedTask: null,
  planned: { taskId, status },
});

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
