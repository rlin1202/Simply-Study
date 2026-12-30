import type { CalendarTask } from "@/db/queries/calendar";
import type { DayItem } from "@/lib/calendar/agenda";
import { isOver } from "@/lib/calendar/upcoming";
import { dayIn } from "@/lib/journal/day";
import { isOverdue } from "@/lib/tasks/deadline";

type Item = DayItem<CalendarTask>;

/** `now` is null until the browser has told the time. Nothing is past due or over before that. */
export const isLate = (item: Item, now: number | null, timeZone: string): boolean =>
  now !== null && item.kind === "task" && isOverdue(item.task, now, timeZone);

export const hasPassed = (item: Item, now: number | null, timeZone: string): boolean =>
  now !== null &&
  item.kind === "event" &&
  isOver(item.entry, new Date(now), dayIn(timeZone, new Date(now)));
