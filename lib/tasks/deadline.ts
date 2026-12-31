import type { BoardTask } from "@/db/queries/tasks";
import { formatDate, formatTime } from "@/lib/calendar/agenda";
import { TimeZones } from "@/lib/ics/time";
import { dayIn } from "@/lib/journal/day";
import { partsToText, readTime, toParts } from "@/lib/tasks/time-text";

/*
 * `timeZone` is always the one saved under Settings, never the browser's, so that the Taskboard
 * and the Calendar show a deadline on the same day.
 */

type Dated = Pick<BoardTask, "dueDate" | "dueAt" | "status">;

/** A task due on a day is late once that day is over. One due at a time is late right after it. */
export function isOverdue({ dueDate, dueAt, status }: Dated, now: number, timeZone: string): boolean {
  if (status === "done") return false;
  if (dueAt) return dueAt.getTime() < now;
  // Days in this format sort as text in date order.
  return dueDate !== null && dueDate < dayIn(timeZone, new Date(now));
}

/**
 * "Jan 15" or "Fri, Jan 15", with the time and, when it is not this year, the year. Null without
 * a due date.
 */
export function formatDeadline(
  { dueDate, dueAt }: Pick<Dated, "dueDate" | "dueAt">,
  now: number,
  timeZone: string,
  withWeekday = false,
): string | null {
  const day = dueAt ? dayIn(timeZone, dueAt) : dueDate;
  if (!day) return null;
  const isThisYear = day.slice(0, 4) === dayIn(timeZone, new Date(now)).slice(0, 4);
  const date = formatDate(day, {
    ...(withWeekday && { weekday: "short" }),
    month: "short",
    day: "numeric",
    ...(!isThisYear && { year: "numeric" }),
  });
  return dueAt ? `${date}, ${formatTime(dueAt, timeZone)}` : date;
}

/**
 * The due date as the form edits it: a day, and the text of the time field, which may be empty.
 * The text is the only copy of the time, so the field and the columns below it can't disagree.
 */
export interface DueForm {
  day: string | null;
  time: string;
}

export function dueToForm(
  task: Pick<Dated, "dueDate" | "dueAt"> | null,
  timeZone: string,
): DueForm {
  if (task?.dueAt) {
    // A wall time is stored as if it were UTC, so its ISO text is what the clock shows.
    const wallTime = new Date(new TimeZones().toWallTime(task.dueAt, timeZone)).toISOString();
    return { day: wallTime.slice(0, 10), time: partsToText(toParts(wallTime.slice(11, 16))) };
  }
  return { day: task?.dueDate ?? null, time: "" };
}

function readTimeOrNull(text: string): string | null {
  const typed = readTime(text);
  return "time" in typed ? typed.time : null;
}

/**
 * A day alone stays a day. With a time it becomes one moment.
 *
 * `saved` is the deadline the form was opened with. If the student left it alone, it is returned
 * as it was, because the form cannot show all of it: it has no seconds, and when clocks go back,
 * 1:30 happens twice.
 *
 * The form refuses to save a time that `readTime` can't read, so here that counts as no time.
 */
export function formToDue(
  form: DueForm,
  saved: Pick<Dated, "dueDate" | "dueAt"> | null,
  timeZone: string,
): { dueDate: string | null; dueAt: string | null } {
  const { day } = form;
  const time = readTimeOrNull(form.time);
  const before = dueToForm(saved, timeZone);
  if (saved && day === before.day && time === readTimeOrNull(before.time)) {
    return { dueDate: saved.dueDate, dueAt: saved.dueAt?.toISOString() ?? null };
  }
  if (day === null || time === null) return { dueDate: day, dueAt: null };
  const wallTime = Date.parse(`${day}T${time}Z`);
  return { dueDate: null, dueAt: new TimeZones().toInstant(wallTime, timeZone).toISOString() };
}
