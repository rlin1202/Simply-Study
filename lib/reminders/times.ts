import { dayOfWallTime, toDate, toWallTime } from "@/lib/calendar/days";
import { listOccurrences, type Series } from "@/lib/calendar/occurrences";
import { TimeZones } from "@/lib/ics/time";

/** When a reminder comes, as the database has it. Without a rule it comes once. */
export type ReminderTimes = {
  startsAt: Date;
  timezone: string;
  rrule: string | null;
  rruleUntilAt: Date | null;
};

/** `isAllDay` is for a reminder with only a day. It comes at ALL_DAY_TIME, and no screen says so. */
export type ReminderWhen = ReminderTimes & { isAllDay: boolean };

/** Late enough to be awake, and no clock in the world skips it, as some skip midnight. */
export const ALL_DAY_TIME = "09:00";

const DAY_MS = 86_400_000;
/**
 * How many days to look through for a time of a series. Nearly always the first number is enough.
 * The second is for every month on the 31st, when the clocks skip its time on March 31: from
 * January 31 to May 31.
 */
const SEARCH_DAYS = [15, 122];

/**
 * The times of a reminder, the same ones that an event with this rule would start at. It keeps what
 * it learned about the timezones, so make one for a whole list.
 */
export class ReminderClock {
  private readonly zones = new TimeZones();

  /** The latest time that has come by `now`, or null before the first one. O(1). */
  latest(times: ReminderTimes, now: Date): Date | null {
    const { startsAt, rrule, rruleUntilAt } = times;
    if (startsAt > now) return null;
    if (rrule === null) return startsAt;
    const end = rruleUntilAt && rruleUntilAt < now ? rruleUntilAt : now;
    for (const days of SEARCH_DAYS) {
      const found = this.between(times, end.getTime() - days * DAY_MS, end.getTime());
      if (found.length > 0) return found.at(-1)!;
    }
    // The first time counts even if the series has ended, or its rule never comes back to it.
    return startsAt;
  }

  /** The next times after `now`, the soonest first and at most `count`. O(count). */
  upcoming(times: ReminderTimes, now: Date, count: number): Date[] {
    const { startsAt, rrule } = times;
    const found = startsAt > now ? [startsAt] : [];
    while (rrule !== null && found.length < count) {
      const last = found.at(-1) ?? now;
      const next = this.nextFew(times, last.getTime() + 1);
      if (next.length === 0) break;
      found.push(...next);
    }
    return found.slice(0, count);
  }

  /** All times from `from` to `to`, both included, the soonest first. O(days between them). */
  during(times: ReminderTimes, from: Date, to: Date): Date[] {
    const { startsAt, rrule } = times;
    if (rrule === null) return startsAt >= from && startsAt <= to ? [startsAt] : [];
    return this.between(times, from.getTime(), to.getTime());
  }

  private nextFew(times: ReminderTimes, from: number): Date[] {
    for (const days of SEARCH_DAYS) {
      const found = this.between(times, from, from + days * DAY_MS);
      if (found.length > 0) return found;
    }
    return [];
  }

  /** Both ends included. The list has a few days too many at each end, because of the timezones. */
  private between(times: ReminderTimes, from: number, to: number): Date[] {
    const { startsAt, timezone, rrule, rruleUntilAt } = times;
    const series: Series = {
      isAllDay: false,
      startDate: null,
      endDate: null,
      startsAt,
      endsAt: startsAt,
      timezone,
      rrule: rrule!,
      rruleUntilAt,
      exdates: [],
    };
    const range = { from: dayOf(from), to: dayOf(to) };
    return listOccurrences(series, new Set(), range, this.zones)
      .map(({ timing }) => timing.startsAt!)
      .filter((moment) => moment.getTime() >= from && moment.getTime() <= to);
  }
}

/**
 * Times up to this moment are over for a reminder that is made now. One with only a day still counts
 * on that whole day, also in the evening.
 */
export function overUntil({ isAllDay, timezone }: ReminderWhen, now: Date): Date {
  if (!isAllDay) return now;
  const zones = new TimeZones();
  const today = dayOfWallTime(zones.toWallTime(now, timezone));
  return zones.toInstant(toWallTime(today), timezone);
}

/** Whether it has no time left. */
export const isOver = (when: ReminderWhen, now: Date): boolean =>
  new ReminderClock().upcoming(when, overUntil(when, now), 1).length === 0;

const dayOf = (moment: number) => toDate(Math.floor(moment / DAY_MS));
