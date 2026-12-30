import type { CalendarTask } from "@/db/queries/calendar";
import type { Reminder } from "@/db/queries/own-reminders";
import type { DayItem } from "@/lib/calendar/agenda";
import { isOver } from "@/lib/calendar/upcoming";
import { dayIn } from "@/lib/journal/day";
import { dueAt } from "@/lib/reminders/display";
import type { ReminderEntry } from "@/lib/reminders/place";
import { isOverdue } from "@/lib/tasks/deadline";

type Item = DayItem<CalendarTask>;

/** `now` is null until the browser has told the time. Nothing is past due or over before that. */
export const isLate = (item: Item, now: number | null, timeZone: string): boolean =>
  now !== null && item.kind === "task" && isOverdue(item.task, now, timeZone);

/** Whether this is the time that the reminder is due for. Only the latest one ever is. */
export const isDue = (reminder: Reminder | undefined, { time }: ReminderEntry, now: number | null): boolean =>
  reminder !== undefined && dueAt(reminder, now)?.getTime() === time.getTime();

/** `reminder` is the one that the item is a time of, if it is one. */
export function hasPassed(
  item: Item,
  now: number | null,
  timeZone: string,
  reminder?: Reminder,
): boolean {
  if (now === null || item.kind === "task") return false;
  if (item.kind === "reminder") return item.entry.time.getTime() <= now && !isDue(reminder, item.entry, now);
  return isOver(item.entry, new Date(now), dayIn(timeZone, new Date(now)));
}
