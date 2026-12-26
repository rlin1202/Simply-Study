import type { CalendarTask } from "@/db/queries/calendar";
import { formatDate } from "@/lib/calendar/agenda";
import { buildHomeAgenda, type AgendaRow } from "@/lib/home/agenda";

export type WeekTask = Pick<AgendaRow, "id" | "title" | "when" | "isPastDue">;

/** Tasks under one heading, such as "Today" or "Tue, Dec 29". */
export type WeekGroup = { label: string; tasks: WeekTask[] };

/**
 * The open tasks that are past due, due today or due in the seven days after it, by day. Home
 * already decides what each of these means, so the two pages cannot disagree.
 *
 * `tasks` must come from `listOpenTasksDueBy`. O(n log n) for n tasks, because of the sorting.
 */
export function buildWeek(tasks: CalendarTask[], now: Date, timeZone: string): WeekGroup[] {
  const { pastDue, today, upcoming } = buildHomeAgenda({
    tasks,
    entries: [],
    titles: new Map(),
    now,
    timeZone,
  });
  return [
    { label: "Past due", rows: pastDue },
    { label: "Today", rows: today },
    ...upcoming.map(({ day, rows }) => ({
      label: formatDate(day, { weekday: "short", month: "short", day: "numeric" }),
      rows,
    })),
  ]
    .filter(({ rows }) => rows.length > 0)
    .map(({ label, rows }) => ({
      label,
      tasks: rows.map(({ id, title, when, isPastDue }) => ({
        id,
        title,
        // Under a day's heading, "Due" alone says nothing new.
        when: when === "Due" ? "" : when,
        isPastDue,
      })),
    }));
}
