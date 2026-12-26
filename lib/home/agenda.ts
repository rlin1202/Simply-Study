import type { CalendarTask } from "@/db/queries/calendar";
import { formatDate, formatTime, groupByDay, timeLabel } from "@/lib/calendar/agenda";
import { toDate, toDayNumber } from "@/lib/calendar/days";
import type { DayRange, EventEntry } from "@/lib/calendar/month";
import { dayIn } from "@/lib/journal/day";

/** One line of the Home page, with everything already in words. */
export type AgendaRow = {
  key: string;
  /** The id of the task or event. */
  id: string;
  kind: "task" | "event";
  title: string;
  href: string;
  /** When it is due or takes place, such as "Due today" or "2:00 PM to 3:30 PM". */
  when: string;
  isPastDue: boolean;
};

export type HomeAgenda = {
  /** Today's date, which `today` belongs to. */
  day: string;
  pastDue: AgendaRow[];
  today: AgendaRow[];
  /** Each of the seven days after today, also when nothing is on it. */
  upcoming: { day: string; rows: AgendaRow[] }[];
};

const UPCOMING_DAYS = 7;

/** Today and the seven days after it. */
export const homeRange = (today: string): DayRange => ({
  from: today,
  to: toDate(toDayNumber(today) + UPCOMING_DAYS),
});

/**
 * Splits open tasks and events into past due, today and the coming days. `tasks` must be in the
 * order of `listOpenTasksDueBy` and `entries` in that of `placeEvents`.
 *
 * O(tasks + entries × days they cover), plus sorting each day.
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
  const range = homeRange(today);
  const dayOf = (task: CalendarTask) => (task.dueAt ? dayIn(timeZone, task.dueAt) : task.dueDate);
  // The same rule as on the board: a day is late once it is over, a time right after it.
  const isPastDue = ({ dueAt, dueDate }: CalendarTask) =>
    dueAt ? dueAt < now : dueDate !== null && dueDate < today;

  const pastDue = tasks
    .filter(isPastDue)
    .map((task) => ({ task, day: dayOf(task) ?? today }))
    // The oldest first. Days in this format sort as text in date order, and sort() keeps the
    // order of tasks on the same day.
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
    .map(({ task, day }) => ({ ...taskRow(task, pastDueLabel(task, day)), isPastDue: true }));

  function pastDueLabel({ dueAt }: CalendarTask, day: string): string {
    if (dueAt && day === today) return formatTime(dueAt, timeZone);
    return formatDate(day, {
      month: "short",
      day: "numeric",
      ...(day.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }),
    });
  }

  function dueLabel({ dueAt }: CalendarTask, day: string): string {
    if (dueAt) return `Due ${formatTime(dueAt, timeZone)}`;
    return day === today ? "Due today" : "Due";
  }

  const byDay = groupByDay(
    entries,
    tasks.filter((task) => !isPastDue(task)),
    range,
    timeZone,
  );
  const rowsOn = (day: string): AgendaRow[] =>
    (byDay.get(day) ?? []).map((item) =>
      item.kind === "task"
        ? taskRow(item.task, dueLabel(item.task, day))
        : {
            key: item.key,
            id: item.entry.eventId,
            kind: "event",
            title: titles.get(item.entry.eventId) ?? "",
            href: `/calendar?date=${day}`,
            when: timeLabel(item.entry, day, timeZone),
            isPastDue: false,
          },
    );

  const upcoming = Array.from({ length: UPCOMING_DAYS }, (_, i) => {
    const day = toDate(toDayNumber(today) + 1 + i);
    return { day, rows: rowsOn(day) };
  });

  return { day: today, pastDue, today: rowsOn(today), upcoming };
}

const taskRow = ({ id, title }: CalendarTask, when: string): AgendaRow => ({
  key: `task/${id}`,
  id,
  kind: "task",
  title,
  href: "/tasks",
  when,
  isPastDue: false,
});
