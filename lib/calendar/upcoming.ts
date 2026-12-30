import type { CalendarTask } from "@/db/queries/calendar";
import { dayIn } from "@/lib/journal/day";
import type { ReminderEntry } from "@/lib/reminders/place";

import { formatDate, formatTime, groupByDay, reminderTime, timeLabel } from "./agenda";
import { toDate, toDayNumber } from "./days";
import type { DayRange, EventEntry } from "./month";

/** How far ahead the calendar looks, after today. Home looks seven days ahead. */
export const UPCOMING_DAYS = 30;

export type UpcomingItem = {
  key: string;
  /** The id of the task, event or reminder. */
  id: string;
  kind: "task" | "event" | "reminder";
  title: string;
  /** Already in words, such as "Due 11:59 PM" or "Until Jan 9". */
  when: string;
};

export type UpcomingDay = { day: string; items: UpcomingItem[] };

export const upcomingRange = (today: string, daysAhead = UPCOMING_DAYS): DayRange => ({
  from: today,
  to: toDate(toDayNumber(today) + daysAhead),
});

/** The same rule as on the board: a day is late once it is over, a time right after it. */
export const isPastDue = ({ dueAt, dueDate }: CalendarTask, now: Date, today: string): boolean =>
  dueAt ? dueAt < now : dueDate !== null && dueDate < today;

/**
 * Whether an event has passed. Events are never "past due", because the app can't know if there
 * was anything left to do. `today` is the day in the student's time zone.
 */
export const isOver = (
  { startsAt, endsAt, lastDay }: Pick<EventEntry, "startsAt" | "endsAt" | "lastDay">,
  now: Date,
  today: string,
): boolean =>
  // An event can end the moment it starts, such as a deadline. It is not over at that moment.
  startsAt && endsAt ? startsAt < now && endsAt <= now : lastDay < today;

/**
 * The days that have something still to come, the soonest first. Days without anything are left
 * out, and so are finished and past due tasks and what is already over today.
 *
 * An event over several days is listed once, on the first of them that isn't over. Otherwise a
 * three-week break would fill the list and push out what the student has to do.
 *
 * `tasks` must be in the order of `listMonthTasks` or `listOpenTasksDueBy`, and `entries` in that of `placeEvents`.
 * O(n log n) time and O(n) space for n tasks and entries, however long the events are.
 */
export function buildUpcoming({
  tasks,
  entries,
  reminders,
  titles,
  now,
  timeZone,
  daysAhead,
}: {
  tasks: CalendarTask[];
  entries: EventEntry[];
  /** From `nextReminders`, so that each is there once. */
  reminders?: ReminderEntry[];
  /** The title of each event and reminder, by its id. */
  titles: ReadonlyMap<string, string>;
  now: Date;
  timeZone: string;
  daysAhead?: number;
}): UpcomingDay[] {
  const today = dayIn(timeZone, now);
  const range = upcomingRange(today, daysAhead);

  const lastDays = new Map(entries.map(({ key, lastDay }) => [key, lastDay]));
  const byDay = groupByDay(
    entries.filter((entry) => !isOver(entry, now, today)).map((entry) => ({
      ...entry,
      lastDay: entry.firstDay < today ? today : entry.firstDay,
    })),
    tasks.filter((task) => task.status !== "done" && !isPastDue(task, now, today)),
    range,
    timeZone,
    reminders,
  );

  function taskLabel({ dueAt }: CalendarTask, day: string): string {
    if (dueAt) return `Due ${formatTime(dueAt, timeZone)}`;
    return day === today ? "Due today" : "Due";
  }

  function eventLabel(entry: EventEntry, day: string): string {
    const lastDay = lastDays.get(entry.key) ?? day;
    const label = timeLabel({ ...entry, lastDay }, day, timeZone);
    if (lastDay === day) return label;
    const until = formatDate(lastDay, { month: "short", day: "numeric" });
    return label === "All day" ? `Until ${until}` : `${label} until ${until}`;
  }

  return [...byDay]
    .filter(([day]) => day <= range.to)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, items]) => ({
      day,
      items: items.map((item): UpcomingItem => {
        const { key, kind } = item;
        if (kind === "task") {
          return { key, id: item.task.id, kind, title: item.task.title, when: taskLabel(item.task, day) };
        }
        if (kind === "reminder") {
          const { reminderId: id } = item.entry;
          return { key, id, kind, title: titles.get(id) ?? "", when: reminderTime(item.entry, timeZone) };
        }
        const { eventId: id } = item.entry;
        return { key, id, kind, title: titles.get(id) ?? "", when: eventLabel(item.entry, day) };
      }),
    }));
}
