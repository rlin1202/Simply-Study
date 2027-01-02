import { readRule } from "@/lib/ics/recurrence";
import { TimeZones } from "@/lib/ics/time";
import type { EventTiming } from "@/lib/ics/types";

import { dayOfWallTime, toDate, toDayNumber, weekdayOf } from "./days";
import { listOccurrences, MAX_LOOKBACK_DAYS, type Occurrence, type Series } from "./occurrences";

const DAY_MS = 86_400_000;
type TimedEvent = Extract<EventTiming, { isAllDay: false }>;

export const REPEAT_KINDS = ["none", "daily", "weekly", "biweekly", "monthly"] as const;
export type RepeatKind = (typeof REPEAT_KINDS)[number];

/** From Sunday, as in `Date.getDay()`. */
export const WEEKDAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;
export type WeekdayCode = (typeof WEEKDAY_CODES)[number];

/** How an event repeats, as its form shows it. */
export type Repeat = {
  kind: RepeatKind;
  /** For the weekly kinds. The weekday of the start always counts, also when it is missing. */
  days: WeekdayCode[];
  /** The last day on which it can start. Empty for a series without an end. */
  until: string;
};

export const NO_REPEAT: Repeat = { kind: "none", days: [], until: "" };

type StoredRule = { rrule: string | null; rruleUntilAt: Date | null };
export type RefusedRepeat = { ok: false; field: "end" | "until"; error: string };

export const isWeekly = (kind: RepeatKind) => kind === "weekly" || kind === "biweekly";

export const weekdayCodeOf = (day: string): WeekdayCode => WEEKDAY_CODES[weekdayOf(toDayNumber(day))];

/** The day on which an event starts, on the clock of its own timezone. */
export function startDayOf(timing: EventTiming, zones: TimeZones): string {
  if (timing.isAllDay) return timing.startDate;
  return toDate(dayOfWallTime(zones.toWallTime(timing.startsAt, timing.timezone)));
}

/**
 * Ways to tell the day of a date of an event, before and after the event was changed, that can be
 * compared with each other.
 *
 * A file can write the same class in UTC and later in its own timezone. At 8 PM in New York it is
 * already the next day in UTC, so both are then told by one clock. It is not the one of UTC, where no
 * class takes place. In winter the class can be on the other side of midnight than in summer there, so
 * the other event counts whole days from its first date.
 *
 * With the same time on the clock in both timezones, the class itself moved, and each has its own clock.
 */
export function comparableDays(before: EventTiming, after: EventTiming, zones: TimeZones) {
  const ownClock = (timing: EventTiming) => startDayOf(timing, zones);
  if (before.isAllDay || after.isAllDay || before.timezone === after.timezone) return { before: ownClock, after: ownClock };
  const wallTimeOf = (timing: TimedEvent, zone = timing.timezone) => zones.toWallTime(timing.startsAt, zone);
  if ((wallTimeOf(before) - wallTimeOf(after)) % DAY_MS === 0) return { before: ownClock, after: ownClock };
  const clock = before.timezone === "UTC" ? after.timezone : before.timezone;
  const daysOf = (event: TimedEvent) => (timing: EventTiming) => {
    if (event.timezone === clock || timing.isAllDay) return ownClock(timing);
    const first = wallTimeOf(event, clock);
    return toDate(dayOfWallTime(first) + Math.round((wallTimeOf(timing, clock) - first) / DAY_MS));
  };
  return { before: daysOf(before), after: daysOf(after) };
}

/**
 * Turns the form's choice into a rule for the database, or says what is wrong with it. The rule goes
 * through the same check as one from a file, so there is one place that knows what a rule may be.
 */
export function toRule(repeat: Repeat, timing: EventTiming): ({ ok: true } & StoredRule) | RefusedRepeat {
  if (repeat.kind === "none") return { ok: true, rrule: null, rruleUntilAt: null };
  const zones = new TimeZones();
  const startDay = startDayOf(timing, zones);
  if (repeat.until && repeat.until < startDay) {
    return { ok: false, field: "until", error: "The last day is before the event starts." };
  }
  // The calendar only looks this far back for a date that is still going.
  if (lengthInDays(timing) > MAX_LOOKBACK_DAYS) {
    return { ok: false, field: "end", error: `A repeating event can last ${MAX_LOOKBACK_DAYS} days at most.` };
  }

  const parts = {
    daily: ["FREQ=DAILY"],
    weekly: ["FREQ=WEEKLY"],
    // Two weeks are counted from Sunday, as the calendar shows them.
    biweekly: ["FREQ=WEEKLY", "INTERVAL=2", "WKST=SU"],
    monthly: ["FREQ=MONTHLY"],
  }[repeat.kind];
  if (isWeekly(repeat.kind)) {
    const chosen = new Set([...repeat.days, weekdayCodeOf(startDay)]);
    parts.push(`BYDAY=${WEEKDAY_CODES.filter((code) => chosen.has(code)).join(",")}`);
  }
  if (repeat.until) parts.push(`UNTIL=${repeat.until.replaceAll("-", "")}`);

  const start = timing.isAllDay
    ? ({ isDate: true, date: timing.startDate } as const)
    : ({
        isDate: false,
        instant: timing.startsAt,
        wallTime: zones.toWallTime(timing.startsAt, timing.timezone),
        timeZone: timing.timezone,
      } as const);
  return { ok: true, ...readRule(parts.join(";"), start, 0, zones) };
}

/** The opposite of `toRule`, for a rule that `toRule` made. */
export function toRepeat(rrule: string | null): Repeat {
  if (rrule === null) return NO_REPEAT;
  const parts = new Map(rrule.split(";").map((part) => part.split("=") as [string, string]));
  const until = parts.get("UNTIL") ?? "";
  const kinds: Record<string, RepeatKind> = { DAILY: "daily", MONTHLY: "monthly" };
  return {
    kind: kinds[parts.get("FREQ")!] ?? (parts.has("INTERVAL") ? "biweekly" : "weekly"),
    days: (parts.get("BYDAY")?.split(",") ?? []) as WeekdayCode[],
    until: until && `${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6)}`,
  };
}

/**
 * The date of a series that a key stands for, or null if the series has no such date. The key comes
 * from the browser, so it can be anything. O(1): it only looks at the days around the key. For many keys,
 * pass the same `zones`, which remember what they looked up.
 */
export function findOccurrence(series: Series, key: string, zones = new TimeZones()): Occurrence | null {
  const moment = Date.parse(key);
  if (Number.isNaN(moment)) return null;
  const day = toDate(dayOfWallTime(moment));
  const found = listOccurrences(series, new Set(), { from: day, to: day }, zones);
  return found.find((occurrence) => occurrence.key === key) ?? null;
}

/** The key of the date on this day, or null. `dayOf` says on which day a date is. O(1). */
export function keyOnDay(series: Series, day: string, dayOf: (timing: EventTiming) => string, zones: TimeZones): string | null {
  // For timed events this includes days around it, so a day by another clock is found too.
  const dates = listOccurrences(series, new Set(), { from: day, to: day }, zones);
  return dates.find(({ timing }) => dayOf(timing) === day)?.key ?? null;
}

/**
 * The key of the date that stands on the same day after the series got other times, or null if it has
 * no date on that day anymore.
 */
export function movedKey(before: Series, after: Series, key: string): string | null {
  const zones = new TimeZones();
  const old = findOccurrence(before, key);
  if (!old) return null;
  const dayOf = comparableDays(before, after, zones);
  return keyOnDay(after, dayOf.before(old.timing), dayOf.after, zones);
}

/**
 * The chosen weekdays after the start moved to another day. The old weekday makes room for the new
 * one, unless that one was already chosen: then the series only begins later in the week.
 */
export function movedDays(days: WeekdayCode[], before: string, after: string): WeekdayCode[] {
  const [from, to] = [weekdayCodeOf(before), weekdayCodeOf(after)];
  if (from === to || days.includes(to)) return days;
  return [...days.filter((code) => code !== from), to];
}

const lengthInDays = (timing: EventTiming): number =>
  timing.isAllDay
    ? toDayNumber(timing.endDate) - toDayNumber(timing.startDate)
    : (timing.endsAt.getTime() - timing.startsAt.getTime()) / DAY_MS;
