import { TimeZones } from "@/lib/ics/time";
import type { EventTiming, IcsEvent } from "@/lib/ics/types";

import { toDate, toDayNumber } from "./days";
import { listOccurrences, type Series } from "./occurrences";
import { findOccurrence, startDayOf } from "./repeat";

/** What tasks can be made from: an event that happens once, or a series with its changed dates. */
export type Source = {
  event: EventTiming & Pick<IcsEvent, "rrule" | "rruleUntilAt" | "exdates" | "recurrenceId">;
  /** Dates of the series that are events of their own, by their key. */
  changed: ReadonlyMap<string, EventTiming>;
};

/** A series that moves further than this is a new plan, such as another term. Its dates don't match. */
const MAX_SHIFT_DAYS = 6;

const seriesOf = ({ event }: Source): Series | null =>
  event.rrule === null ? null : { ...event, rrule: event.rrule };

/** When the date with this key takes place, or null if there is no such date. */
export function dateOf(source: Source, key: string, zones: TimeZones): EventTiming | null {
  const changed = source.changed.get(key);
  if (changed) return changed;
  const series = seriesOf(source);
  if (series) return findOccurrence(series, key, zones)?.timing ?? null;
  return key === source.event.recurrenceId ? source.event : null;
}

/**
 * Which date of a changed event each of these dates has become. A key stands for a time, so a class
 * that moves to another hour gives all its dates new keys. In this order, a date becomes
 *
 * 1. the one with the same key,
 * 2. the one on the same day, as the class at another hour,
 * 3. the one as many days later as the whole event moved, as the class that is now on Thursdays.
 *
 * Two dates never become the same one. Those that the event no longer has are left out.
 *
 * O(keys): each is looked up on its own day.
 */
export function followDates(
  before: Source,
  after: Source,
  keys: Iterable<string>,
  zones: TimeZones,
): Map<string, string> {
  const [old, next] = [seriesOf(before), seriesOf(after)];
  const followed = new Map<string, string>();
  const taken = new Set<string>();
  const follow = (key: string, to: string | null) => {
    if (to === null || taken.has(to)) return false;
    taken.add(to);
    followed.set(key, to);
    return true;
  };

  /** The day on which the series has the date, also if that date was moved to another one. */
  const dayOf = (key: string): string | null => {
    const timing = old ? findOccurrence(old, key, zones)?.timing : key === before.event.recurrenceId && before.event;
    return timing ? startDayOf(timing, zones) : null;
  };
  const keyOn = (day: string): string | null => {
    if (!next) return startDayOf(after.event, zones) === day ? after.event.recurrenceId : null;
    const dates = listOccurrences(next, new Set(), { from: day, to: day }, zones);
    return dates.find(({ timing }) => startDayOf(timing, zones) === day)?.key ?? null;
  };

  const moved = [...keys].filter((key) => dateOf(after, key, zones) === null || !follow(key, key));
  const gone = moved.filter((key) => {
    const day = dayOf(key);
    return day !== null && !follow(key, keyOn(day));
  });
  const shift = toDayNumber(startDayOf(after.event, zones)) - toDayNumber(startDayOf(before.event, zones));
  // An event that happened once, before or after this, has only one date that can be meant.
  if (shift === 0 || (old && next && Math.abs(shift) > MAX_SHIFT_DAYS)) return followed;
  for (const key of gone) follow(key, keyOn(toDate(toDayNumber(dayOf(key)!) + shift)));
  return followed;
}
