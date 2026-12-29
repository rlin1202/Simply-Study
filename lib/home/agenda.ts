import type { CalendarTask } from "@/db/queries/calendar";
import { formatDate, formatTime } from "@/lib/calendar/agenda";
import type { DayRange, EventEntry } from "@/lib/calendar/month";
import {
  buildUpcoming,
  isPastDue,
  upcomingRange,
  type UpcomingDay,
  type UpcomingItem,
} from "@/lib/calendar/upcoming";
import { dayIn } from "@/lib/journal/day";

export type PastDueTask = {
  id: string;
  title: string;
  /** When it was due, in words, such as "Dec 23" or "9:59 AM". */
  when: string;
} & Pick<CalendarTask, "status" | "dueDate" | "dueAt">;

export type HomeAgenda = {
  /** Today's date, which `today` belongs to. */
  day: string;
  /** The most recently late first, so that old ones never hide what became late today. */
  pastDue: PastDueTask[];
  /** What is still to come today. */
  today: UpcomingItem[];
  /** Those of the seven days after today that have something on them. */
  upcoming: UpcomingDay[];
};

const DAYS_AHEAD = 7;

type Late = { task: CalendarTask; day: string };

/**
 * A task due on a day is late once that day is over, so after those due at a time on it. sort()
 * keeps the order of tasks that became late together.
 */
function byNewestLate(a: Late, b: Late): number {
  // Days in this format sort as text in date order.
  if (a.day !== b.day) return a.day < b.day ? 1 : -1;
  if (a.task.dueAt && b.task.dueAt) return b.task.dueAt.getTime() - a.task.dueAt.getTime();
  return Number(a.task.dueAt !== null) - Number(b.task.dueAt !== null);
}

/** Today and the seven days after it. */
export const homeRange = (today: string): DayRange => upcomingRange(today, DAYS_AHEAD);

/**
 * Splits open tasks and events into past due, today and the coming days, which follow the same
 * rules as on the calendar. `tasks` must be in the order of `listOpenTasksDueBy` and `entries` in
 * that of `placeEvents`.
 *
 * O(n log n) time and O(n) space for n tasks and entries.
 */
export function buildHomeAgenda({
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
}): HomeAgenda {
  const today = dayIn(timeZone, now);
  const dayOf = (task: CalendarTask) => (task.dueAt ? dayIn(timeZone, task.dueAt) : task.dueDate);

  const pastDue = tasks
    .filter((task) => isPastDue(task, now, today))
    .map((task) => ({ task, day: dayOf(task) ?? today }))
    .sort(byNewestLate)
    .map(({ task, day }) => ({ ...task, when: pastDueLabel(task, day) }));

  function pastDueLabel({ dueAt }: CalendarTask, day: string): string {
    if (dueAt && day === today) return formatTime(dueAt, timeZone);
    return formatDate(day, {
      month: "short",
      day: "numeric",
      ...(day.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }),
    });
  }

  const days = buildUpcoming({ tasks, entries, titles, now, timeZone, daysAhead: DAYS_AHEAD });
  return {
    day: today,
    pastDue,
    today: days.find(({ day }) => day === today)?.items ?? [],
    upcoming: days.filter(({ day }) => day !== today),
  };
}
