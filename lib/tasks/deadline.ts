import type { BoardTask } from "@/db/queries/tasks";

type Dated = Pick<BoardTask, "dueDate" | "dueAt" | "status">;

const twoDigits = (value: number) => String(value).padStart(2, "0");

/** The calendar day in the browser's timezone, as "2027-01-15". */
export function toLocalDay(date: Date): string {
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

/**
 * Midnight at the start of a "2027-01-15" day in the browser's timezone. `new Date("2027-01-15")`
 * would mean midnight in UTC, which is still the 14th in New York.
 */
export function fromLocalDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

/** A task due on a day is late once that day is over. One due at a time is late right after it. */
export function isOverdue({ dueDate, dueAt, status }: Dated, now: number): boolean {
  if (status === "done") return false;
  if (dueAt) return dueAt.getTime() < now;
  // Days in this format sort as text in date order.
  return dueDate !== null && dueDate < toLocalDay(new Date(now));
}

/** "Jan 15", with the time and, when it is not this year, the year. Null without a due date. */
export function formatDeadline({ dueDate, dueAt }: Dated, now: number): string | null {
  const date = dueAt ?? (dueDate ? fromLocalDay(dueDate) : null);
  if (!date) return null;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== new Date(now).getFullYear() && { year: "numeric" }),
    ...(dueAt && { hour: "numeric", minute: "2-digit" }),
  });
}

/** The due date as the form edits it: a day, and a time that may be left empty. */
export interface DueForm {
  day: string | null;
  time: string;
}

export function dueToForm(task: Pick<Dated, "dueDate" | "dueAt"> | null): DueForm {
  if (task?.dueAt) {
    const { dueAt } = task;
    return {
      day: toLocalDay(dueAt),
      time: `${twoDigits(dueAt.getHours())}:${twoDigits(dueAt.getMinutes())}`,
    };
  }
  return { day: task?.dueDate ?? null, time: "" };
}

/**
 * A day alone stays a day. With a time it becomes one moment, in the browser's timezone.
 *
 * `saved` is the deadline the form was opened with. If the student left it alone, it is returned
 * as it was, because the form cannot show all of it: it has no seconds, and when clocks go back,
 * 1:30 happens twice.
 */
export function formToDue(
  form: DueForm,
  saved: Pick<Dated, "dueDate" | "dueAt"> | null = null,
): { dueDate: string | null; dueAt: string | null } {
  const { day, time } = form;
  const before = dueToForm(saved);
  if (saved && day === before.day && time === before.time) {
    return { dueDate: saved.dueDate, dueAt: saved.dueAt?.toISOString() ?? null };
  }
  if (day === null || time === "") return { dueDate: day, dueAt: null };
  const date = fromLocalDay(day);
  const [hours, minutes] = time.split(":").map(Number);
  date.setHours(hours, minutes);
  return { dueDate: null, dueAt: date.toISOString() };
}
