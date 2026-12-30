import type { CalendarTask } from "@/db/queries/calendar";
import { formatDate } from "@/lib/calendar/agenda";
import type { UpcomingItem } from "@/lib/calendar/upcoming";
import { buildHomeAgenda } from "@/lib/home/agenda";

export type WeekTask = { id: string; title: string; when: string; isPastDue: boolean };

/** Tasks under one heading, such as "Today" or "Tue, Dec 29". */
export type WeekGroup = { label: string; tasks: WeekTask[] };

/**
 * The open tasks that are past due, due today or due in the seven days after it, by day. Home
 * already decides what each of these means, so the two pages cannot disagree.
 *
 * `tasks` must come from `listOpenTasksDueBy`. O(n log n) for n tasks, because of the sorting.
 */
export function buildWeek(tasks: CalendarTask[], now: Date, timeZone: string): WeekGroup[] {
  const { day: today, pastDue, upcoming } = buildHomeAgenda({
    tasks,
    entries: [],
    titles: new Map(),
    now,
    timeZone,
  });
  // Under a day's heading, "Due" alone says nothing new.
  const toTasks = (items: UpcomingItem[]): WeekTask[] =>
    items.map(({ id, title, when }) => ({
      id,
      title,
      when: when === "Due" ? "" : when,
      isPastDue: false,
    }));
  return [
    { label: "Past due", tasks: pastDue.map(({ id, title, when }) => ({ id, title, when, isPastDue: true })) },
    ...upcoming.map(({ day, items }) => ({
      label:
        day === today
          ? "Today"
          : formatDate(day, { weekday: "short", month: "short", day: "numeric" }),
      tasks: toTasks(items),
    })),
  ].filter(({ tasks }) => tasks.length > 0);
}
