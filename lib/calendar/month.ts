import { TimeZones } from "@/lib/ics/time";
import { dueFromEvent, isSameDue, type TaskDue } from "@/lib/ics/linked-task";
import type { EventTiming, IcsEvent } from "@/lib/ics/types";
import { dayIn } from "@/lib/journal/day";

import { dayNumberOf, partsOf, startOfWeek, toDate, toDayNumber } from "./days";
import { listOccurrences, type Series } from "./occurrences";

/** Days as text, such as "2026-01-15". Both are included. */
export type DayRange = { from: string; to: string };

const DAYS_IN_GRID = 42;

/**
 * The six weeks, from Sunday to Saturday, that show the month of `date`. Always six, so the
 * page keeps its height from month to month.
 */
export function monthGrid(date: string): DayRange & { days: string[] } {
  const { year, month } = partsOf(toDayNumber(date));
  const first = startOfWeek(dayNumberOf(year, month, 1), 0);
  const days = Array.from({ length: DAYS_IN_GRID }, (_, i) => toDate(first + i));
  return { from: days[0], to: days[DAYS_IN_GRID - 1], days };
}

/** The day `count` months away. January 31 plus one month is February 28 or 29. */
export function addMonths(date: string, count: number): string {
  const { year, month, dayOfMonth } = partsOf(toDayNumber(date));
  const lastDay = dayNumberOf(year, month + count + 1, 0);
  return toDate(Math.min(dayNumberOf(year, month + count, dayOfMonth), lastDay));
}

/** An event as the database returns it for a month. A series appears once. */
export type MonthEvent = EventTiming &
  Pick<IcsEvent, "rrule" | "rruleUntilAt" | "exdates"> & {
    id: string;
    /** Original times of occurrences that were changed, so they aren't shown twice. */
    replacedKeys: string[];
    /** The tasks made from single dates of a series, by the key of the date. */
    dateTasks?: ReadonlyMap<string, DateTask>;
    /** Made in the app, and not from a file. */
    isOwn?: boolean;
  };

export type LinkedTask = { id: string; isArchived: boolean };
export type DateTask = LinkedTask & { due: TaskDue };

/** Whether the task stands for the event in the calendar. `listMonthEvents` says why. */
export const isHiddenBy = (task: DateTask, timing: EventTiming, isOwn = false): boolean =>
  !isOwn && !task.isArchived && isSameDue(task.due, dueFromEvent(timing));

/** One bar on the grid. An event that repeats has several, with the same `eventId`. */
export type EventEntry = {
  eventId: string;
  key: string;
  /** Which date of a series this is, as in `recurrence_id`. Empty for everything else. */
  occurrence: string;
  /** In the viewer's time zone. An event over midnight covers more than one day. */
  firstDay: string;
  lastDay: string;
  /** Null for an all-day event. */
  startsAt: Date | null;
  endsAt: Date | null;
  /** The task made from this date of a series. Any other event has its task itself. */
  linkedTask?: LinkedTask;
};

/**
 * How many bars a page gets at most. Far more than anyone can read, and it keeps the page small and
 * quick.
 */
export const MAX_ENTRIES = 3_000;

/**
 * Places events on the viewer's days, in the order a day shows them: all-day events first, then
 * by start time. O(events × days in the range) at most, plus the sort.
 * A date whose task stands for it is left out, see `listMonthEvents`.
 * It stops at MAX_ENTRIES, so events at the end of the list can be missing then.
 */
export function placeEvents(events: MonthEvent[], range: DayRange, timeZone: string): EventEntry[] {
  const zones = new TimeZones();
  const entries: EventEntry[] = [];
  place: for (const event of events) {
    const occurrences = isSeries(event)
      ? listOccurrences(event, new Set(event.replacedKeys), range, zones)
      : [{ key: "", timing: event }];
    for (const { key, timing } of occurrences) {
      const days = daysOf(timing, timeZone);
      // The query and the series both look a little too far, because time zones differ.
      if (days.lastDay < range.from || days.firstDay > range.to) continue;
      const task = event.dateTasks?.get(key);
      if (task && isHiddenBy(task, timing, event.isOwn)) continue;
      if (entries.length === MAX_ENTRIES) break place;
      const { startsAt, endsAt } = timing;
      const entry: EventEntry = { eventId: event.id, key: `${event.id}/${key}`, occurrence: key, ...days, startsAt, endsAt };
      if (task) entry.linkedTask = { id: task.id, isArchived: task.isArchived };
      entries.push(entry);
    }
  }
  return entries.sort(byStart);
}

const isSeries = (event: MonthEvent): event is MonthEvent & Series => event.rrule !== null;

function daysOf(timing: EventTiming, timeZone: string): { firstDay: string; lastDay: string } {
  if (timing.isAllDay) {
    return { firstDay: timing.startDate, lastDay: toDate(toDayNumber(timing.endDate) - 1) };
  }
  const { startsAt, endsAt } = timing;
  // An event that ends at midnight does not reach the next day.
  const lastMoment = new Date(Math.max(startsAt.getTime(), endsAt.getTime() - 1));
  return { firstDay: dayIn(timeZone, startsAt), lastDay: dayIn(timeZone, lastMoment) };
}

const byStart = (a: EventEntry, b: EventEntry): number =>
  Number(a.startsAt !== null) - Number(b.startsAt !== null) ||
  (a.startsAt?.getTime() ?? 0) - (b.startsAt?.getTime() ?? 0) ||
  compare(a.firstDay, b.firstDay) ||
  compare(a.key, b.key);

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
