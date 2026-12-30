import type { CalendarTask } from "@/db/queries/calendar";
import { formatDate, formatTime } from "@/lib/calendar/agenda";
import { toDate, toDayNumber, toWallTime } from "@/lib/calendar/days";
import { TimeZones } from "@/lib/ics/time";

/** The email goes out from this hour on, on the student's clock. */
const FIRST_HOUR = 7;
/** A run that comes later sends nothing: a list for the morning is no use in the afternoon. */
const LAST_HOUR = 10;
/** Today and the two days after it. */
const DAYS_AHEAD = 2;
/** The email is a reminder, not the board. */
export const MAX_LISTED = 10;

const HOUR = 3_600_000;

/** One student's morning: which day it is, and which deadlines belong in its email. */
export type Morning = {
  day: string;
  /** The day before, for tasks that were due on it. */
  dayBefore: string;
  lastDay: string;
  /** This time yesterday, 7 AM today, and the end of `lastDay`. */
  since: Date;
  start: Date;
  end: Date;
};

/** The morning that it is now in this timezone. Null at any other time, and for an unknown zone. */
export function morningIn(timeZone: string, now: Date): Morning | null {
  const zones = new TimeZones();
  if (!zones.find(timeZone)) return null;
  const wallTime = zones.toWallTime(now, timeZone);
  const hour = new Date(wallTime).getUTCHours();
  if (hour < FIRST_HOUR || hour > LAST_HOUR) return null;

  const day = toDate(Math.floor(wallTime / (24 * HOUR)));
  const today = toDayNumber(day);
  const at = (dayNumber: number, hours: number) =>
    zones.toInstant(toWallTime(dayNumber) + hours * HOUR, timeZone);
  return {
    day,
    dayBefore: toDate(today - 1),
    lastDay: toDate(today + DAYS_AHEAD),
    since: at(today - 1, FIRST_HOUR),
    start: at(today, FIRST_HOUR),
    end: at(today + DAYS_AHEAD + 1, 0),
  };
}

export type MorningList = { title: string; items: string[] };

/**
 * What the email says about these tasks, which are unfinished and belong to this morning. A task
 * that is late is only named on the first morning after, because `since` was the last one.
 */
export function describeMorning(
  tasks: CalendarTask[],
  morning: Morning,
  timeZone: string,
): { subject: string; heading: string; lists: MorningList[] } {
  const isLate = ({ dueDate, dueAt }: CalendarTask) =>
    dueAt ? dueAt < morning.start : dueDate === morning.dayBefore;
  const dayOf = ({ dueDate, dueAt }: CalendarTask) =>
    dueDate ?? toDate(Math.floor(new TimeZones().toWallTime(dueAt!, timeZone) / (24 * HOUR)));

  const late = tasks.filter(isLate);
  const soon = tasks.filter((task) => !isLate(task));
  const today = soon.filter((task) => dayOf(task) === morning.day);
  const later = soon.filter((task) => dayOf(task) !== morning.day);

  const line = (task: CalendarTask, withDay: boolean) => {
    const day = withDay ? formatDate(dayOf(task), { weekday: "long" }) : "";
    const time = task.dueAt ? formatTime(task.dueAt, timeZone).replaceAll("\u202f", " ") : "";
    const when = [day, time].filter(Boolean).join(", ");
    return when ? `${task.title} (${when})` : task.title;
  };
  const list = (title: string, items: CalendarTask[], withDay: boolean): MorningList => {
    const shown = items.slice(0, MAX_LISTED).map((task) => line(task, withDay));
    const rest = items.length - shown.length;
    return { title, items: rest > 0 ? [...shown, `And ${rest} more`] : shown };
  };

  const count = (n: number, what: string) => `${n} ${n === 1 ? "task" : "tasks"} ${what}`;
  const subject =
    today.length > 0
      ? count(today.length, "due today")
      : later.length > 0
        ? count(later.length, "due soon")
        : count(late.length, "past due");
  return {
    subject,
    heading: formatDate(morning.day, { weekday: "long", month: "long", day: "numeric" }),
    lists: [
      list("Due today", today, false),
      list("Due in the next two days", later, true),
      list("Past due since yesterday", late, false),
    ].filter(({ items }) => items.length > 0),
  };
}
