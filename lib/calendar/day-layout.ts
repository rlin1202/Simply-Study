import { TimeZones } from "@/lib/ics/time";

import type { DatedTask, DayItem } from "./agenda";
import { startOfWeek, toDate, toDayNumber } from "./days";

/** Minutes since midnight, on the clock of the viewer's time zone. */
export type Span = { start: number; end: number };

/** Where a block goes: in `column`, counted from 0, of `columns` equally wide ones. */
export type Placed<T> = T & Span & { column: number; columns: number };

const MINUTES_IN_DAY = 1_440;

/** A shorter block, such as a deadline without a length, would be too thin to read or press. */
export const MIN_BLOCK_MINUTES = 30;

/** The seven days, from Sunday to Saturday, of the week that `day` is in. */
export function weekOf(day: string): string[] {
  const first = startOfWeek(toDayNumber(day), 0);
  return Array.from({ length: 7 }, (_, i) => toDate(first + i));
}

/**
 * The part of the day that an item takes, or null if it belongs to the whole day. An event over
 * midnight reaches to the end of its first day and starts at the top of its last one.
 */
export function spanOn<Task extends DatedTask>(
  item: DayItem<Task>,
  day: string,
  timeZone: string,
  zones: TimeZones,
): Span | null {
  const minuteOf = (moment: Date) =>
    Math.floor(zones.toWallTime(moment, timeZone) / 60_000) % MINUTES_IN_DAY;

  if (item.kind === "task") {
    return item.task.dueAt ? atLeast(minuteOf(item.task.dueAt), 0) : null;
  }
  if (item.kind === "reminder") {
    return item.entry.isAllDay ? null : atLeast(minuteOf(item.entry.time), 0);
  }
  const { startsAt, endsAt, firstDay, lastDay } = item.entry;
  if (!startsAt || !endsAt) return null;
  const start = firstDay < day ? 0 : minuteOf(startsAt);
  // Midnight is the end of this day, not its start, unless the event has no length. A file can also
  // have seconds, and 00:00:30 is already on the next day.
  const isMidnight = zones.toWallTime(endsAt, timeZone) % 86_400_000 === 0;
  const endsAtMidnight = isMidnight && endsAt > startsAt;
  const end = lastDay > day || endsAtMidnight ? MINUTES_IN_DAY : minuteOf(endsAt);
  return start === 0 && end === MINUTES_IN_DAY ? null : atLeast(start, end);
}

/** When clocks go back, an event can even end at an earlier time than it starts. */
function atLeast(start: number, end: number): Span {
  const from = Math.min(start, MINUTES_IN_DAY - MIN_BLOCK_MINUTES);
  return { start: from, end: Math.max(end, from + MIN_BLOCK_MINUTES) };
}

/**
 * Puts blocks that overlap side by side (interval partitioning): sorted by start, each one goes
 * into the first column that is free again. That uses the fewest columns possible, because a new
 * one is only opened when a block in every other column is still going at that moment. All blocks
 * that hang together get the same width.
 *
 * O(n log n) for the sort and O(n × c) for c columns, which are rarely more than three. O(n) space.
 */
export function placeSideBySide<T extends Span>(blocks: T[]): Placed<T>[] {
  const placed: Placed<T>[] = [];
  let groupStart = 0;
  /** The end of the last block in each column of the group. */
  let columnEnds: number[] = [];

  const closeGroup = () => {
    for (const block of placed.slice(groupStart)) block.columns = columnEnds.length;
    groupStart = placed.length;
    columnEnds = [];
  };

  for (const block of blocks.toSorted((a, b) => a.start - b.start || b.end - a.end)) {
    if (columnEnds.every((end) => end <= block.start)) closeGroup();
    const free = columnEnds.findIndex((end) => end <= block.start);
    const column = free === -1 ? columnEnds.length : free;
    columnEnds[column] = block.end;
    placed.push({ ...block, column, columns: 1 });
  }
  closeGroup();
  return placed;
}

/** From 7 AM to 9 PM, and further when something is earlier or later. In whole hours. */
export function hoursToShow(spans: Span[]): { first: number; last: number } {
  return {
    first: Math.min(7, ...spans.map(({ start }) => Math.floor(start / 60))),
    last: Math.max(21, ...spans.map(({ end }) => Math.ceil(end / 60))),
  };
}
