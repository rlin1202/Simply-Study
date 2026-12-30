import { toDate } from "@/lib/calendar/days";
import { listOccurrences, type Series } from "@/lib/calendar/occurrences";
import { TimeZones } from "@/lib/ics/time";

/** When a reminder comes, as the database has it. Without a rule it comes once. */
export type ReminderTimes = {
  startsAt: Date;
  timezone: string;
  rrule: string | null;
  rruleUntilAt: Date | null;
};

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

/** Whether it has no time after `now`. */
export const isOver = (times: ReminderTimes, now: Date): boolean =>
  new ReminderClock().upcoming(times, now, 1).length === 0;

const dayOf = (moment: number) => toDate(Math.floor(moment / DAY_MS));
