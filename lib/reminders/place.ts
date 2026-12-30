import type { Reminder } from "@/db/queries/own-reminders";
import { toDate, toDayNumber } from "@/lib/calendar/days";
import { MAX_ENTRIES, type DayRange } from "@/lib/calendar/month";

import { dayOf, dueAt, nextAt } from "./display";
import { ReminderClock, type ReminderWhen } from "./times";

/** One time of a reminder in the calendar. A reminder that repeats has several. */
export type ReminderEntry = {
  key: string;
  reminderId: string;
  time: Date;
  /** The day that shows it. */
  day: string;
  isAllDay: boolean;
};

const toEntry = (
  reminder: Pick<Reminder, "id" | "isAllDay" | "timezone">,
  time: Date,
  viewerZone: string,
): ReminderEntry => ({
  key: `reminder/${reminder.id}/${time.toISOString()}`,
  reminderId: reminder.id,
  time,
  day: dayOf(reminder, time, viewerZone),
  isAllDay: reminder.isAllDay,
});

/**
 * All times of the reminders on these days. It stops at MAX_ENTRIES, so some can be missing then.
 * O(reminders × days in the range).
 */
export function placeReminders(
  reminders: (ReminderWhen & { id: string })[],
  range: DayRange,
  viewerZone: string,
): ReminderEntry[] {
  const clock = new ReminderClock();
  // A day further at each end, because the days are on the clock of the viewer.
  const from = new Date(toDate(toDayNumber(range.from) - 1));
  const to = new Date(toDate(toDayNumber(range.to) + 2));
  const entries: ReminderEntry[] = [];
  for (const reminder of reminders) {
    for (const time of clock.during(reminder, from, to)) {
      const entry = toEntry(reminder, time, viewerZone);
      if (entry.day < range.from || entry.day > range.to) continue;
      if (entries.length === MAX_ENTRIES) return entries;
      entries.push(entry);
    }
  }
  return entries;
}

/**
 * The next time of each reminder, for a list of what is coming up. Only the next one, or a daily
 * reminder would be on every day of it. One with only a day is there until it is done.
 */
export function nextReminders(reminders: Reminder[], now: Date, viewerZone: string): ReminderEntry[] {
  return reminders.flatMap((reminder) => {
    const due = dueAt(reminder, now.getTime());
    const isDueToday =
      due !== null &&
      reminder.isAllDay &&
      dayOf(reminder, due, viewerZone) === dayOf(reminder, now, viewerZone);
    const time = isDueToday ? due : nextAt(reminder, now.getTime());
    return time ? [toEntry(reminder, time, viewerZone)] : [];
  });
}
