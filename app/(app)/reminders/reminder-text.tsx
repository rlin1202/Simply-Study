import { BellIcon, MailIcon, RepeatIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { Reminder } from "@/db/queries/own-reminders";
import { nextAt, repeatText, timeText } from "@/lib/reminders/display";

/** The title of a reminder, when it comes and how it repeats. */
export function ReminderText({
  reminder,
  due,
  now,
  today,
  timeZone,
}: {
  reminder: Reminder;
  due: Date | null;
  now: number | null;
  today: string;
  timeZone: string;
}) {
  const next = nextAt(reminder, now);
  const repeat = repeatText(reminder, timeZone);
  return (
    <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
      <span dir="auto" className="font-bold wrap-anywhere">{reminder.title}</span>{" "}
      {due ? (
        <Badge variant="info" className="tabular-nums">
          <BellIcon aria-hidden />
          Due · {timeText(reminder, due, today, timeZone)}
        </Badge>
      ) : (
        <span className="text-muted-foreground tabular-nums">
          {next ? timeText(reminder, next, today, timeZone) : "No more times"}
        </span>
      )}{" "}
      {repeat && (
        <span className="flex items-start gap-1.5 text-xs font-medium text-muted-foreground tabular-nums">
          <RepeatIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {repeat}
        </span>
      )}{" "}
      {reminder.byEmail && (
        <span className="flex items-start gap-1.5 text-xs font-medium text-muted-foreground">
          <MailIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          Email too
        </span>
      )}
    </span>
  );
}
