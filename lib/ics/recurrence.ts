import { dayOfWallTime, toDate, toDayNumber, toWallTime } from "@/lib/calendar/days";
import { lastCountedDay } from "@/lib/calendar/repeat-rule";

import type { IcsProperty } from "./content-lines";
import { MAX_EXDATES_PER_EVENT, MAX_RRULE_LENGTH } from "./limits";
import { readMoment, toDateString, type IcsMoment, type TimeZones } from "./time";
import { IcsEventError } from "./types";

const FREQUENCIES = new Set(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]);

const WEEKDAY = /^(MO|TU|WE|TH|FR|SA|SU)$/;

/** Accepts a comma-separated list of whole numbers from 1 to `max`, or also from -max to -1. */
const numbers =
  (max: number, { signed }: { signed: boolean }) =>
  (value: string): boolean =>
    value.split(",").every((item) => {
      const size = Math.abs(Number(item));
      return (signed ? /^[+-]?\d{1,3}$/ : /^\d{1,2}$/).test(item) && size >= 1 && size <= max;
    });

// What each part may contain. BYHOUR, BYMINUTE and BYSECOND are left out on purpose: like
// FREQ=SECONDLY, they would let a tiny file describe millions of occurrences. Only `withStartTime`
// adds them, with one value each.
const RULE_PARTS: Record<string, (value: string) => boolean> = {
  FREQ: (value) => /^[A-Z]+$/.test(value),
  INTERVAL: (value) => /^0*[1-9]\d{0,3}$/.test(value),
  COUNT: (value) => /^0*[1-9]\d{0,4}$/.test(value),
  UNTIL: (value) => /^[0-9TZ]+$/.test(value),
  WKST: (value) => WEEKDAY.test(value),
  // Each day may have a position in front, such as 2MO or -1FR.
  BYDAY: (value) =>
    value.split(",").every((item) => {
      const position = item.slice(0, -2);
      return WEEKDAY.test(item.slice(-2)) && (!position || numbers(53, { signed: true })(position));
    }),
  BYMONTHDAY: numbers(31, { signed: true }),
  BYYEARDAY: numbers(366, { signed: true }),
  BYWEEKNO: numbers(53, { signed: true }),
  BYMONTH: numbers(12, { signed: false }),
  BYSETPOS: numbers(366, { signed: true }),
};

/** The combinations that RFC 5545 section 3.3.10 forbids. */
function hasForbiddenCombination(parts: Map<string, string>): boolean {
  const frequency = parts.get("FREQ");
  const hasPosition = /\d/.test(parts.get("BYDAY") ?? "");
  return (
    (parts.has("COUNT") && parts.has("UNTIL")) ||
    (hasPosition && frequency !== "MONTHLY" && frequency !== "YEARLY") ||
    (hasPosition && parts.has("BYWEEKNO")) ||
    (parts.has("BYMONTHDAY") && frequency === "WEEKLY") ||
    (parts.has("BYYEARDAY") && frequency !== "YEARLY") ||
    (parts.has("BYWEEKNO") && frequency !== "YEARLY") ||
    // BYSETPOS picks from the dates that another BY part lists.
    (parts.has("BYSETPOS") && ![...parts.keys()].some((name) => /^BY(?!SETPOS)/.test(name)))
  );
}

/** The text form used by `recurrence_id` and `exdates`: a date, or an instant in UTC. */
export const occurrenceKey = (moment: IcsMoment): string =>
  moment.isDate ? moment.date : moment.instant.toISOString();

/**
 * Checks a rule and finds its last possible instant, so a month view can skip finished
 * series without expanding them. It throws rather than guess: a class shown on the wrong
 * days is worse than one reported as skipped.
 */
export function readRule(
  value: string,
  start: IcsMoment,
  durationDays: number,
  zones: TimeZones,
): { rrule: string; rruleUntilAt: Date | null } {
  const rrule = value.trim().toUpperCase().replace(/;$/, "");
  if (rrule.length > MAX_RRULE_LENGTH) throw new IcsEventError("invalid_recurrence");

  const parts = new Map<string, string>();
  for (const part of rrule.split(";")) {
    const [name, partValue = "", ...rest] = part.split("=");
    if (!Object.hasOwn(RULE_PARTS, name)) throw new IcsEventError("unsupported_recurrence");
    if (rest.length > 0 || parts.has(name) || !RULE_PARTS[name](partValue)) {
      throw new IcsEventError("invalid_recurrence");
    }
    parts.set(name, partValue);
  }

  if (!FREQUENCIES.has(parts.get("FREQ") ?? "")) throw new IcsEventError("unsupported_recurrence");
  if (hasForbiddenCombination(parts)) throw new IcsEventError("invalid_recurrence");
  // "Week 20 of every year" can mean the weekday of the start, as libical reads it, or all seven
  // days, as python-dateutil does. RFC 5545 doesn't settle it.
  if (parts.has("BYWEEKNO") && !["BYDAY", "BYMONTHDAY", "BYYEARDAY"].some((name) => parts.has(name))) {
    throw new IcsEventError("unsupported_recurrence");
  }
  const timeZone = start.isDate ? "UTC" : start.timeZone;
  const storedRule = withDurationDays(withStartTime(rrule, start, zones), durationDays);
  const until = parts.get("UNTIL");
  if (until === undefined) {
    return { rrule: storedRule, rruleUntilAt: lastCountedInstant(rrule, start, zones) };
  }

  const last = readMoment(until, new Map(), zones, timeZone);
  if (!last) throw new IcsEventError("invalid_recurrence");
  // UNTIL is inclusive, so a plain date lasts until that day ends.
  const rruleUntilAt = last.isDate
    ? zones.toInstant(Date.parse(`${last.date}T23:59:59Z`), timeZone)
    : last.instant;
  return { rrule: storedRule, rruleUntilAt };
}

/**
 * A series that starts at 2:30 on the night the clock skips 2:30 is stored as starting at 3:30,
 * but it is at 2:30 on every other day. The instant can't tell us that, so the rule says it.
 */
function withStartTime(rrule: string, start: IcsMoment, zones: TimeZones): string {
  if (start.isDate || !zones.isSkipped(start.wallTime, start.timeZone)) return rrule;
  const time = new Date(start.wallTime);
  const [hour, minute, second] = [time.getUTCHours(), time.getUTCMinutes(), time.getUTCSeconds()];
  return `${rrule};BYHOUR=${hour};BYMINUTE=${minute};BYSECOND=${second}`;
}

/**
 * DURATION:P1D ends at the same clock time on the next day, while DURATION:PT24H and DTEND last
 * exactly 24 hours, also when the clock changes. The stored start and end look the same for all
 * three, so the rule says how many days follow the calendar. Files can't set this part.
 */
const withDurationDays = (rrule: string, days: number): string =>
  days > 0 ? `${rrule};X-DURATION-DAYS=${days}` : rrule;

/** COUNT is turned into an end once, on import, so showing a month doesn't count again. */
function lastCountedInstant(rrule: string, start: IcsMoment, zones: TimeZones): Date | null {
  if (start.isDate) {
    const day = lastCountedDay(rrule, toDayNumber(start.date), undefined, zones.countDay);
    return day === null ? null : new Date(`${toDate(day)}T23:59:59Z`);
  }
  const { timeZone } = start;
  const startDay = dayOfWallTime(start.wallTime);
  const timeOfDay = start.wallTime - toWallTime(startDay);
  const day = lastCountedDay(
    rrule,
    startDay,
    (candidate) => zones.isSkippedWithinBudget(toWallTime(candidate) + timeOfDay, timeZone),
    zones.countDay,
  );
  if (day === null) return null;
  return zones.toInstant(toWallTime(day) + timeOfDay, start.timeZone);
}

/**
 * Reads the dates left out of a series. Each is matched to the type of the start, because
 * some exporters exclude a whole date from a timed series, or a time from an all-day one.
 */
export function readExdates(
  properties: IcsProperty[],
  start: IcsMoment,
  zones: TimeZones,
  defaultTimeZone: string,
): string[] {
  const keys: string[] = [];
  for (const { value, params } of properties) {
    for (const item of value.split(",")) {
      if (item.trim() === "") continue;
      if (keys.length === MAX_EXDATES_PER_EVENT) throw new IcsEventError("unsupported_recurrence");
      const moment = readMoment(item, params, zones, defaultTimeZone);
      if (!moment) throw new IcsEventError("invalid_recurrence");
      keys.push(exdateKey(moment, start, zones));
    }
  }
  return sortUnique(keys);
}

function exdateKey(moment: IcsMoment, start: IcsMoment, zones: TimeZones): string {
  if (start.isDate && !moment.isDate) return toDateString(moment.wallTime);
  if (!start.isDate && moment.isDate) {
    const timeOfDay = new Date(start.wallTime).toISOString().slice(10);
    return zones.toInstant(Date.parse(moment.date + timeOfDay), start.timeZone).toISOString();
  }
  return occurrenceKey(moment);
}

export const sortUnique = (values: string[]): string[] => [...new Set(values)].sort();
