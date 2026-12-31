import type { CalendarTask } from "@/db/queries/calendar";

import type { DayItem } from "./agenda";

type Item = DayItem<CalendarTask>;

/**
 * The `max` items of a day that matter most, for a place without room for all of them. They stay in
 * the order of the day.
 *
 * What still needs something from the student goes before what is over or done, so a deadline at
 * 11:59 PM isn't hidden by the lectures before it. The first open task goes before everything else,
 * a late one before the others. The rest goes by time, so two pieces of homework due all day can still hide an exam.
 * Reminders get the room that is left, because a daily one would be on every day.
 *
 * O(n log n) time and O(n) space for n items.
 */
export function mostImportant(
  items: Item[],
  max: number,
  { isOver, isLate }: { isOver: (item: Item) => boolean; isLate: (item: Item) => boolean },
): Item[] {
  if (items.length <= max) return items;
  const isOpenTask = (item: Item) => item.kind === "task" && item.task.status !== "done";
  const firstTask = items.find(isLate) ?? items.find(isOpenTask);
  const rank = (item: Item): number => {
    if (item === firstTask) return 0;
    if (item.kind === "reminder") return 3;
    return isOver(item) || (item.kind === "task" && !isOpenTask(item)) ? 2 : 1;
  };
  // Sorting keeps the order of the day among items of the same rank.
  const chosen = new Set(items.toSorted((a, b) => rank(a) - rank(b)).slice(0, max));
  return items.filter((item) => chosen.has(item));
}
