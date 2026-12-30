import type { EmailedReminder } from "@/db/queries/reminder-emails";
import { formatDate, formatTime } from "@/lib/calendar/agenda";
import { truncate } from "@/lib/ics/text";

import { dayOf } from "./display";
import { MAX_LISTED, type MorningList } from "./morning";

const MAX_SUBJECT = 100;

/**
 * What an email about these reminders says. There is at least one. The times are on the clock of
 * `viewerZone`, like in the app.
 */
export function describeReminders(
  reminders: EmailedReminder[],
  viewerZone: string,
): {
  subject: string;
  heading: string;
  lists: MorningList[];
} {
  const count = reminders.length;
  // A subject is one line, and a title can hold a line break if it didn't come from the form.
  const title = truncate(reminders[0].title.replace(/\s+/g, " "), MAX_SUBJECT);
  const shown = reminders.slice(0, MAX_LISTED).map((reminder) => {
    const { title, time, isAllDay } = reminder;
    const day = formatDate(dayOf(reminder, time, viewerZone), {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    return `${title} (${isAllDay ? day : `${day}, ${formatTime(time, viewerZone)}`})`;
  });
  return {
    subject: count === 1 ? `Reminder: ${title}` : `${count} reminders`,
    heading: count === 1 ? "Your reminder" : "Your reminders",
    lists: [
      { title: "Due now", items: count > MAX_LISTED ? [...shown, `And ${count - MAX_LISTED} more`] : shown },
    ],
  };
}
