import { z } from "zod";

import { readTimezone } from "@/lib/auth/timezone";
import type { EventTiming } from "@/lib/ics/types";

import { newEventWhen, toTiming, toWhen, type RefusedTiming } from "./event-time";
import { daySchema } from "./input";

/** Time set aside to work on a task: `task_do_blocks` in the database, "planned time" on screen. */
export type PlannedWork = { id: string; startsAt: Date; endsAt: Date };

/** No planned time is longer. The database checks it. */
export const LONGEST_PLAN_MS = 24 * 3_600_000;

/** What the form offers, in minutes. */
export const PLAN_LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240] as const;

export const lengthLabel = (minutes: number): string => {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  if (hours === 0) return `${rest} minutes`;
  return `${hours}${rest === 30 ? ".5" : ""} ${minutes === 60 ? "hour" : "hours"}`;
};

/** Checks what the form sends. Anyone can call a Server Action with any value. */
export const planSchema = z.object({
  day: z.string().refine((text) => daySchema.safeParse(text).success, "Choose a day"),
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Enter a time"),
  minutes: z.literal(PLAN_LENGTHS, "Choose how long"),
  /** The zone in which the form showed the time. The profile can have changed since. */
  timeZone: z.string().refine((name) => readTimezone(name) !== null, "Reload the page and try again"),
});

export type Plan = z.output<typeof planSchema>;

const MINUTE = 60_000;

/** What the form shows: the saved time, or one hour from the next full hour. */
export function planFor(saved: PlannedWork | null, day: string, now: Date, timeZone: string): Plan {
  if (!saved) {
    const { startDay, startTime } = newEventWhen(day, now, timeZone);
    return { day: startDay, time: startTime, minutes: 60, timeZone };
  }
  const { startDay, startTime } = toWhen(pointAt(saved.startsAt, timeZone), timeZone);
  const length = (saved.endsAt.getTime() - saved.startsAt.getTime()) / MINUTE;
  const minutes = PLAN_LENGTHS.find((option) => option >= length) ?? 240;
  return { day: startDay, time: startTime, minutes, timeZone };
}

/**
 * The moments to save, or why the time can't be used. The length is real time, so an hour stays an
 * hour while the clocks change. O(1).
 *
 * `saved` is the start before the edit. It keeps its exact moment if day and time are the same,
 * because the form can't show all of it: when clocks go back, 1:30 happens twice.
 */
export function toPlannedTiming(
  { day, time, minutes, timeZone }: Plan,
  saved?: Date,
): { ok: true; startsAt: Date; endsAt: Date } | RefusedTiming {
  const when = { isAllDay: false, startDay: day, startTime: time, endDay: day, endTime: time };
  const result = toTiming(when, timeZone, saved && pointAt(saved, timeZone));
  if (!result.ok) return result;
  const startsAt = result.timing.startsAt!;
  return { ok: true, startsAt, endsAt: new Date(startsAt.getTime() + minutes * MINUTE) };
}

const pointAt = (moment: Date, timezone: string): EventTiming => ({
  isAllDay: false,
  startDate: null,
  endDate: null,
  startsAt: moment,
  endsAt: moment,
  timezone,
});
