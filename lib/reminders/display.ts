import type { Reminder } from "@/db/queries/own-reminders";
import { formatDate, formatTime } from "@/lib/calendar/agenda";
import { WEEKDAY_CODES, isWeekly, weekdayCodeOf, type Repeat } from "@/lib/calendar/repeat";
import { dayIn } from "@/lib/journal/day";
import { timezoneLabel } from "@/lib/settings/timezones";

type Times = Pick<Reminder, "due" | "upcoming">;

/**
 * The time that a reminder is due for, or null. The page was made earlier than `now`, so one of the
 * next times can have come since. Without `now`, as in the server's HTML, it is as the page says.
 */
export function dueAt({ due, upcoming }: Times, now: number | null): Date | null {
  if (now === null) return due;
  return upcoming.findLast((time) => time.getTime() <= now) ?? due;
}

export const nextAt = ({ upcoming }: Times, now: number | null): Date | null =>
  upcoming.find((time) => now === null || time.getTime() > now) ?? null;

type Place = Pick<Reminder, "isAllDay" | "timezone">;

/**
 * The day of one of its times. One with only a day stays on the day that was chosen, also for a
 * student who has moved to where 9 AM there is already tomorrow.
 */
export const dayOf = ({ isAllDay, timezone }: Place, moment: Date, viewerZone: string): string =>
  dayIn(isAllDay ? timezone : viewerZone, moment);

/** "Today, 3:00 PM" or "Wed, Jan 6, 3:00 PM", with the year if it is another one. */
export function timeText(reminder: Place, moment: Date, today: string, viewerZone: string): string {
  const day = dayOf(reminder, moment, viewerZone);
  const year = day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric";
  const name =
    day === today
      ? "Today"
      : formatDate(day, { weekday: "short", month: "short", day: "numeric", year });
  return reminder.isAllDay ? name : `${name}, ${formatTime(moment, viewerZone)}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * "Every week on Mon and Wed until Mar 3, 2027". Null for a reminder that comes once. The days are
 * those where it was added. It says so if the student has moved, because the next time beside it is
 * on the clock of `viewerZone` and can be on another day.
 */
export function repeatText(
  { repeat, startsAt, timezone }: Pick<Reminder, "repeat" | "startsAt" | "timezone">,
  viewerZone: string,
): string | null {
  if (repeat.kind === "none") return null;
  const startDay = dayIn(timezone, startsAt);
  const name = {
    daily: "Every day",
    weekly: "Every week",
    biweekly: "Every two weeks",
    monthly: `Every month on day ${Number(startDay.slice(-2))}`,
  }[repeat.kind];
  const days = isWeekly(repeat.kind) ? ` on ${weekdayNames(repeat, startDay)}` : "";
  const until = repeat.until
    ? ` until ${formatDate(repeat.until, { month: "short", day: "numeric", year: "numeric" })}`
    : "";
  const place = timezone === viewerZone ? "" : ` (${timezoneLabel(timezone)} time)`;
  return `${name}${days}${until}${place}`;
}

function weekdayNames(repeat: Repeat, startDay: string): string {
  const chosen = new Set([...repeat.days, weekdayCodeOf(startDay)]);
  const names = WEEKDAY_CODES.flatMap((code, i) => (chosen.has(code) ? [WEEKDAYS[i]] : []));
  return new Intl.ListFormat("en-US").format(names);
}
