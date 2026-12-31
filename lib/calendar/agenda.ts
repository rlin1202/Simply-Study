import { dayIn } from "@/lib/journal/day";
import type { ReminderEntry } from "@/lib/reminders/place";

import { toDate, toDayNumber, weekdayOf } from "./days";
import { formatterFor } from "./formatters";
import { addMonths, type DayRange, type EventEntry } from "./month";

/** What a task needs to be placed on a day. It is due on a whole day or at a moment. */
export type DatedTask = { id: string; dueDate: string | null; dueAt: Date | null };

export type DayItem<Task extends DatedTask> =
  | { kind: "event"; key: string; entry: EventEntry }
  | { kind: "task"; key: string; task: Task }
  | { kind: "reminder"; key: string; entry: ReminderEntry };

/**
 * Lists what to show on each day: whole days first, then by time. `entries` and `tasks` must
 * already be in that order. At the same time tasks come first and reminders last.
 *
 * O(entries × days they cover + tasks + reminders) time and space, plus the sort of each day.
 */
export function groupByDay<Task extends DatedTask>(
  entries: EventEntry[],
  tasks: Task[],
  range: DayRange,
  timeZone: string,
  reminders: ReminderEntry[] = [],
): Map<string, DayItem<Task>[]> {
  const byDay = new Map<string, DayItem<Task>[]>();
  const add = (day: string, item: DayItem<Task>) => {
    const items = byDay.get(day);
    if (items) items.push(item);
    else byDay.set(day, [item]);
  };

  // An event that began before a day comes first on it, like an all-day one.
  const timeOn = (day: string, item: DayItem<Task>): number => {
    if (item.kind === "task") return item.task.dueAt?.getTime() ?? 0;
    if (item.kind === "reminder") return item.entry.isAllDay ? 0 : item.entry.time.getTime();
    return item.entry.firstDay < day ? 0 : (item.entry.startsAt?.getTime() ?? 0);
  };

  for (const task of tasks) {
    const day = task.dueAt ? dayIn(timeZone, task.dueAt) : task.dueDate;
    if (day) add(day, { kind: "task", key: `task/${task.id}`, task });
  }
  for (const entry of entries) {
    const first = Math.max(toDayNumber(entry.firstDay), toDayNumber(range.from));
    const last = Math.min(toDayNumber(entry.lastDay), toDayNumber(range.to));
    for (let day = first; day <= last; day++) {
      add(toDate(day), { kind: "event", key: entry.key, entry });
    }
  }
  for (const entry of reminders) add(entry.day, { kind: "reminder", key: entry.key, entry });
  // Sorting keeps the order of items with the same time, so tasks stay before events.
  for (const [day, items] of byDay) items.sort((a, b) => timeOn(day, a) - timeOn(day, b));
  return byDay;
}

/** "9:00 AM". The same text on the server and in every browser, which differ in the space used. */
export const formatTime = (moment: Date, timeZone: string): string =>
  formatterFor({ hour: "numeric", minute: "2-digit", timeZone })
    .format(moment)
    .replace(/\s/g, " ");

export const reminderTime = ({ isAllDay, time }: ReminderEntry, timeZone: string): string =>
  isAllDay ? "All day" : formatTime(time, timeZone);

/** When an event takes place, as seen from one of the days it covers. */
export function timeLabel(entry: EventEntry, day: string, timeZone: string): string {
  const { startsAt, endsAt, firstDay, lastDay } = entry;
  const startsBefore = firstDay < day;
  const endsAfter = lastDay > day;
  if (!startsAt || !endsAt || (startsBefore && endsAfter)) return "All day";

  const start = formatTime(startsAt, timeZone);
  const end = formatTime(endsAt, timeZone);
  if (startsBefore) return `Until ${end}`;
  if (endsAfter) return `From ${start}`;
  return startsAt.getTime() === endsAt.getTime() ? start : `${start} to ${end}`;
}

/** Shows a day in words, for example with `{ month: "long", year: "numeric" }`. */
export const formatDate = (day: string, options: Intl.DateTimeFormatOptions): string =>
  // The day has no time zone, so read and write it in the same one. Any other could shift it.
  formatterFor({ ...options, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/** The day that a key moves to in the month grid. Null for keys that the grid ignores. */
export function dayAfterKey(day: string, key: string): string | null {
  if (key === "PageUp") return addMonths(day, -1);
  if (key === "PageDown") return addMonths(day, 1);
  const number = toDayNumber(day);
  const weekday = weekdayOf(number);
  const steps = new Map([
    ["ArrowLeft", -1],
    ["ArrowRight", 1],
    ["ArrowUp", -7],
    ["ArrowDown", 7],
    ["Home", -weekday],
    ["End", 6 - weekday],
  ]);
  const step = steps.get(key);
  return step === undefined ? null : toDate(number + step);
}
