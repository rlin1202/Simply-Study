import type { Due } from "@/db/queries/tasks";
import { toDate, toDayNumber } from "@/lib/calendar/days";
import { dayIn } from "@/lib/journal/day";

import type { DueValues } from "./input";

/** The quick choices for a task that is past due. The days are the student's own. */
export function newDates(now: Date, timeZone: string): { label: string; day: string }[] {
  const today = toDayNumber(dayIn(timeZone, now));
  return [
    { label: "Today", day: toDate(today) },
    { label: "Tomorrow", day: toDate(today + 1) },
    { label: "Next week", day: toDate(today + 7) },
  ];
}

/**
 * A new date has no time. The old time belonged to the old deadline, and with it "Today" could be
 * past due again at once.
 */
export const dueOn = (day: string): Due => ({ dueDate: day, dueAt: null });

/** A deadline as `changeDueAction` takes it. */
export const toDueValues = ({ dueDate, dueAt }: Due): DueValues => ({
  dueDate,
  dueAt: dueAt?.toISOString() ?? null,
});

export const dueChange = (from: Due, to: Due) => ({ from: toDueValues(from), to: toDueValues(to) });
