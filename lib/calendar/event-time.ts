import { TimeZones } from "@/lib/ics/time";
import type { EventTiming } from "@/lib/ics/types";

import { toDate, toDayNumber } from "./days";

/** When an event is, as its form shows it: days, and times such as "21:30" on a clock. */
export type EventWhen = {
  isAllDay: boolean;
  startDay: string;
  startTime: string;
  /** The last day. The database has the day after it, as .ics files do. */
  endDay: string;
  endTime: string;
};

export type RefusedTiming = { ok: false; field: "start" | "end"; error: string };
export type TimingResult = { ok: true; timing: EventTiming } | RefusedTiming;

const ENDS_TOO_EARLY = "The end is before the start.";

/** A wall time is stored as if it were UTC, so its ISO text is what the clock shows. */
const readWall = (day: string, time: string): number => Date.parse(`${day}T${time}Z`);
const splitWall = (wallTime: number): [day: string, time: string] => {
  const text = new Date(wallTime).toISOString();
  return [text.slice(0, 10), text.slice(11, 16)];
};

/** The opposite of `toTiming`. The times of an all-day event are empty. */
export function toWhen(timing: EventTiming, timeZone: string): EventWhen {
  if (timing.isAllDay) {
    const endDay = toDate(toDayNumber(timing.endDate) - 1);
    return { isAllDay: true, startDay: timing.startDate, startTime: "", endDay, endTime: "" };
  }
  const zones = new TimeZones();
  const [startDay, startTime] = splitWall(zones.toWallTime(timing.startsAt, timeZone));
  const [endDay, endTime] = splitWall(zones.toWallTime(timing.endsAt, timeZone));
  return { isAllDay: false, startDay, startTime, endDay, endTime };
}

/**
 * Turns what the form shows into moments, or says which field is wrong. O(1).
 *
 * `saved` is the event before the edit. A time that wasn't changed keeps its exact moment, because
 * the form can't show all of it: when clocks go back, 1:30 happens twice.
 */
export function toTiming(when: EventWhen, timeZone: string, saved?: EventTiming): TimingResult {
  const { startDay, startTime, endDay, endTime } = when;
  if (when.isAllDay) {
    if (endDay < startDay) return { ok: false, field: "end", error: ENDS_TOO_EARLY };
    const endDate = toDate(toDayNumber(endDay) + 1);
    return {
      ok: true,
      timing: { isAllDay: true, startDate: startDay, endDate, startsAt: null, endsAt: null, timezone: null },
    };
  }

  const zones = new TimeZones();
  const before = saved && !saved.isAllDay ? { ...saved, ...toWhen(saved, timeZone) } : null;
  const moment = (day: string, time: string, wasDay?: string, wasTime?: string, was?: Date) => {
    if (was && day === wasDay && time === wasTime) return was;
    const wallTime = readWall(day, time);
    return zones.isSkipped(wallTime, timeZone) ? null : zones.toInstant(wallTime, timeZone);
  };
  const skipped = "The clocks go forward on this day and skip this time. Choose another one.";
  const startsAt = moment(startDay, startTime, before?.startDay, before?.startTime, before?.startsAt);
  if (!startsAt) return { ok: false, field: "start", error: skipped };
  const endsAt = moment(endDay, endTime, before?.endDay, before?.endTime, before?.endsAt);
  if (!endsAt) return { ok: false, field: "end", error: skipped };
  if (endsAt < startsAt) return { ok: false, field: "end", error: ENDS_TOO_EARLY };
  return {
    ok: true,
    timing: { isAllDay: false, startDate: null, endDate: null, startsAt, endsAt, timezone: timeZone },
  };
}

/** One hour on this day: the next full hour if it is today, and otherwise from 9:00 AM. */
export function newEventWhen(day: string, now: Date, timeZone: string): EventWhen {
  const [today, time] = splitWall(new TimeZones().toWallTime(now, timeZone));
  // After 11 PM the next hour would be on another day than the one that was chosen.
  const hour = day === today ? Math.min(Number(time.slice(0, 2)) + 1, 23) : 9;
  const startTime = `${String(hour).padStart(2, "0")}:00`;
  const when = { isAllDay: false, startDay: day, startTime, endDay: day, endTime: startTime };
  const [endDay, endTime] = splitWall(readWall(day, startTime) + 3_600_000);
  return { ...when, endDay, endTime };
}

/**
 * The end after the start was moved, so that the event keeps its length. It counts on the clock,
 * not in real time, because that is what the student sees.
 */
export function movedEnd(
  before: Pick<EventWhen, "startDay" | "startTime">,
  after: Pick<EventWhen, "startDay" | "startTime">,
  end: Pick<EventWhen, "endDay" | "endTime">,
): Pick<EventWhen, "endDay" | "endTime"> {
  const moved = readWall(after.startDay, after.startTime) - readWall(before.startDay, before.startTime);
  const [endDay, endTime] = splitWall(readWall(end.endDay, end.endTime) + moved);
  return { endDay, endTime };
}

/**
 * The last day when "All day" is ticked or unticked. An event until midnight doesn't reach the next
 * day, as in the calendar, so its last day goes back by one and, with times again, forward by one.
 * The end must not be before the start then.
 */
export function endDayFor(when: EventWhen): string {
  const { isAllDay, startDay, startTime, endDay, endTime } = when;
  const shift = (day: string, days: number) => toDate(toDayNumber(day) + days);
  if (isAllDay) return endTime === "00:00" && endDay > startDay ? shift(endDay, -1) : endDay;
  const lastDay = endDay < startDay ? startDay : endDay;
  const isOnNextDay = endTime === "00:00" || (lastDay === startDay && endTime < startTime);
  return isOnNextDay ? shift(lastDay, 1) : lastDay;
}
