/**
 * Calendar days as whole numbers, counted from January 1, 1970. Adding days is then plain
 * addition, with no time zone or daylight saving time involved.
 */
export type DayNumber = number;

const DAY_MS = 86_400_000;

/** 0 is Sunday, as in `Date.getDay()`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Reads a date such as "2026-01-15". */
export const toDayNumber = (date: string): DayNumber => Date.parse(date) / DAY_MS;

export const toDate = (day: DayNumber): string =>
  new Date(day * DAY_MS).toISOString().slice(0, 10);

/** The day of a wall-clock time that is stored as if it were UTC. */
export const dayOfWallTime = (wallTime: number): DayNumber => Math.floor(wallTime / DAY_MS);

export const toWallTime = (day: DayNumber): number => day * DAY_MS;

// January 1, 1970 was a Thursday.
export const weekdayOf = (day: DayNumber): Weekday => ((((day + 4) % 7) + 7) % 7) as Weekday;

export const startOfWeek = (day: DayNumber, firstWeekday: Weekday): DayNumber =>
  day - ((weekdayOf(day) - firstWeekday + 7) % 7);

/** `month` counts from 1. It may be out of range: month 13 is January of the next year. */
export const dayNumberOf = (year: number, month: number, day: number): DayNumber =>
  Date.UTC(year, month - 1, day) / DAY_MS;

export function partsOf(day: DayNumber): { year: number; month: number; dayOfMonth: number } {
  const date = new Date(day * DAY_MS);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    dayOfMonth: date.getUTCDate(),
  };
}
