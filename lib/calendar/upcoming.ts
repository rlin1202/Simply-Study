import type { CalendarTask } from "@/db/queries/calendar";
import { dayIn } from "@/lib/journal/day";

import { formatDate, formatTime, groupByDay, timeLabel } from "./agenda";
import { toDate, toDayNumber } from "./days";
import type { DayRange, EventEntry } from "./month";

/** How far ahead the list looks, after today. */
export const UPCOMING_DAYS = 30;

export type UpcomingItem = {
  key: string;
  kind: "task" | "event";
  title: string;
  /** Already in words, such as "Due 11:59 PM" or "Until Jan 9". */
  when: string;
};

export type UpcomingDay = { day: string; items: UpcomingItem[] };

export const upcomingRange = (today: string): DayRange => ({
  from: today,
  to: toDate(toDayNumber(today) + UPCOMING_DAYS),
});

/**
 * The days that have something still to come, the soonest first. Days without anything are left
 * out, and so are finished tasks and what is already over today.
 *
 * An event over several days is listed once, on the first of them that isn't over. Otherwise a
 * three-week break would fill the list and push out what the student has to do.
 *
 * `tasks` must be in the order of `listMonthTasks` and `entries` in that of `placeEvents`.
 * O(n log n) time and O(n) space for n tasks and entries, however long the events are.
 */
export function buildUpcoming({
  tasks,
  entries,
  titles,
  now,
  timeZone,
}: {
  tasks: CalendarTask[];
  entries: EventEntry[];
  /** The title of each event, by its id. */
  titles: ReadonlyMap<string, string>;
  now: Date;
  timeZone: string;
}): UpcomingDay[] {
  const today = dayIn(timeZone, now);
  const isAhead = ({ startsAt, endsAt }: EventEntry) =>
    // An event can end the moment it starts, such as a deadline.
    !startsAt || !endsAt || startsAt >= now || endsAt > now;

  const lastDays = new Map(entries.map(({ key, lastDay }) => [key, lastDay]));
  const byDay = groupByDay(
    entries.filter(isAhead).map((entry) => ({
      ...entry,
      lastDay: entry.firstDay < today ? today : entry.firstDay,
    })),
    tasks.filter(({ status, dueAt }) => status !== "done" && (!dueAt || dueAt >= now)),
    upcomingRange(today),
    timeZone,
  );

  function eventLabel(entry: EventEntry, day: string): string {
    const lastDay = lastDays.get(entry.key) ?? day;
    const label = timeLabel({ ...entry, lastDay }, day, timeZone);
    if (lastDay === day) return label;
    const until = formatDate(lastDay, { month: "short", day: "numeric" });
    return label === "All day" ? `Until ${until}` : `${label} until ${until}`;
  }

  return [...byDay]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, items]) => ({
      day,
      items: items.map((item): UpcomingItem =>
        item.kind === "task"
          ? {
              key: item.key,
              kind: "task",
              title: item.task.title,
              when: item.task.dueAt ? `Due ${formatTime(item.task.dueAt, timeZone)}` : "Due",
            }
          : {
              key: item.key,
              kind: "event",
              title: titles.get(item.entry.eventId) ?? "",
              when: eventLabel(item.entry, day),
            },
      ),
    }));
}
