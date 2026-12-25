import { TimeZones } from "@/lib/ics/time";
import type { EventTiming, IcsEvent } from "@/lib/ics/types";

import { dayOfWallTime, toDate, toDayNumber, toWallTime } from "./days";
import { compileRule } from "./repeat-rule";

export type Series = EventTiming & Pick<IcsEvent, "rruleUntilAt" | "exdates"> & { rrule: string };

/** One date of a series. `key` has the format of `recurrence_id`. */
export type Occurrence = { key: string; timing: EventTiming };

// How far back to look for an occurrence that is still going. A repeating event that lasts
// longer than this shows only its first month.
export const MAX_LOOKBACK_DAYS = 31;

const DAY_MS = 86_400_000;

/**
 * Lists the occurrences of a series that touch the days from `from` to `to`, both included.
 * `replaced` has the keys of occurrences that were moved or changed, which are events of their
 * own. The days are in the viewer's time zone, so for timed events the result can include an
 * extra day at each end.
 *
 * O(days in the range), whatever the age of the series.
 */
export function listOccurrences(
  series: Series,
  replaced: ReadonlySet<string>,
  range: { from: string; to: string },
  zones: TimeZones,
): Occurrence[] {
  const from = toDayNumber(range.from);
  const to = toDayNumber(range.to);
  const excluded = new Set(series.exdates);
  const occurrences: Occurrence[] = [];

  const add = (key: string, timing: EventTiming) => {
    if (!excluded.has(key) && !replaced.has(key)) occurrences.push({ key, timing });
  };

  if (series.isAllDay) {
    const startDay = toDayNumber(series.startDate);
    const length = toDayNumber(series.endDate) - startDay;
    const isOccurrence = compileRule(series.rrule, startDay);
    const firstDay = Math.max(startDay, from - Math.min(length - 1, MAX_LOOKBACK_DAYS));
    const until = series.rruleUntilAt?.getTime() ?? Infinity;
    for (let day = firstDay; day <= to && toWallTime(day) <= until; day++) {
      if (day !== startDay && !isOccurrence(day)) continue;
      const startDate = toDate(day);
      add(startDate, {
        isAllDay: true,
        startDate,
        endDate: toDate(day + length),
        startsAt: null,
        endsAt: null,
        timezone: null,
      });
    }
    return occurrences;
  }

  // The rule is about days on a clock in the event's own zone. A 9:00 class stays at 9:00 when
  // daylight saving time begins, although its instant in UTC moves by an hour.
  const { timezone } = series;
  const startWallTime = zones.toWallTime(series.startsAt, timezone);
  const startDay = dayOfWallTime(startWallTime);
  const timeOfDay = startWallTime - toWallTime(startDay);
  const duration = series.endsAt.getTime() - series.startsAt.getTime();
  const isOccurrence = compileRule(series.rrule, startDay);

  const lookback = Math.min(Math.ceil(duration / DAY_MS), MAX_LOOKBACK_DAYS);
  // One more day at each end, because the viewer's day can differ from the event's by one.
  for (let day = Math.max(startDay, from - lookback - 1); day <= to + 1; day++) {
    if (day !== startDay && !isOccurrence(day)) continue;
    const startsAt =
      day === startDay
        ? series.startsAt
        : zones.toInstant(toWallTime(day) + timeOfDay, timezone);
    if (series.rruleUntilAt && startsAt > series.rruleUntilAt) break;
    add(startsAt.toISOString(), {
      isAllDay: false,
      startDate: null,
      endDate: null,
      startsAt,
      endsAt: new Date(startsAt.getTime() + duration),
      timezone,
    });
  }
  return occurrences;
}
