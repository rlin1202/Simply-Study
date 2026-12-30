"use client";

import { BellIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { useNow } from "@/lib/hooks/use-now";
import { truncate } from "@/lib/ics/text";
import { dayIn } from "@/lib/journal/day";
import { dueAt, timeText } from "@/lib/reminders/display";
import {
  forgetReminders,
  setDueCount,
  useLatestReminders,
  type LoadedReminders,
} from "@/lib/reminders/latest";

import { finish } from "./use-finish";
import { useRefill } from "./use-refill";

/** These pages list what is due. Only what comes while they are open needs a message there. */
const LISTED_ON = ["/", "/reminders"];
/**
 * Not forever, because a message covers what is under it, also for someone who uses the keyboard.
 * The number in the menu and the list on Home stay.
 */
const MESSAGE_TIME = 60_000;
/** More than this would fill a phone's screen. */
const MAX_MESSAGES = 3;
const MAX_TITLE = 120;
const SUMMARY = "reminders";

const messageId = (id: string) => `reminder-${id}`;
/** It would cover the last button of an open form on a phone. */
const isBusy = () => document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null;

/**
 * Shows a message on every page when a reminder's time comes. Each time of a reminder gets one
 * message per tab.
 */
export function ReminderNotices({ loaded, timeZone }: { loaded: LoadedReminders; timeZone: string }) {
  const reminders = useLatestReminders(loaded);
  // Changes once a minute, so whatever holds a message back now is tried again soon.
  const now = useNow();
  useRefill(reminders, now);
  const pathname = usePathname();
  const { push } = useRouter();
  /** The last time of each reminder that the student was told about. */
  const told = useRef(new Map<string, number>());
  const open = useRef(new Set<string>());
  /** The reminders of the last look, or null before the first. */
  const known = useRef<Set<string> | null>(null);
  /** The number in the message for many, while it can be open. */
  const summarized = useRef(0);

  useEffect(() => {
    if (now === null) return;
    const due = reminders.flatMap((reminder) => {
      const time = dueAt(reminder, now);
      return time ? [{ reminder, time }] : [];
    });
    // Marked as done or deleted on the page, so its message has no use anymore.
    for (const id of open.current) {
      if (due.some(({ reminder }) => reminder.id === id)) continue;
      toast.dismiss(messageId(id));
      open.current.delete(id);
    }

    if (due.length < summarized.current) {
      toast.dismiss(SUMMARY);
      summarized.current = 0;
    }
    setDueCount(due.length);

    if (LISTED_ON.includes(pathname)) {
      for (const { reminder, time } of due) {
        if (reminder.due?.getTime() === time.getTime()) told.current.set(reminder.id, time.getTime());
      }
    }
    // Added a moment ago for today, without a time. Whoever just typed it needs no message.
    for (const { reminder, time } of due) {
      const isNew = known.current !== null && !known.current.has(reminder.id);
      if (isNew && reminder.isAllDay && reminder.due?.getTime() === time.getTime()) told.current.set(reminder.id, time.getTime());
    }
    known.current = new Set(reminders.map(({ id }) => id));
    const fresh = due.filter(({ reminder, time }) => told.current.get(reminder.id) !== time.getTime());
    if (fresh.length === 0 || isBusy()) return;
    for (const { reminder, time } of fresh) told.current.set(reminder.id, time.getTime());

    const options = {
      // The two buttons go under the text, which has little room beside them on a phone.
      classNames: {
        toast: "flex-wrap!",
        content: "min-w-0 basis-3/4! wrap-anywhere",
        cancelButton: "ml-auto!",
        actionButton: "ml-0!",
      },
      duration: MESSAGE_TIME,
      icon: <BellIcon aria-hidden className="size-4" />,
    };
    /** Several messages can be open, so a screen reader needs to know which one a button is for. */
    const label = (text: string, title: string) => (
      <>
        {text}
        <span className="sr-only">: {title}</span>
      </>
    );
    if (fresh.length > MAX_MESSAGES) {
      summarized.current = due.length;
      toast(`${fresh.length} reminders are due`, {
        ...options,
        id: SUMMARY,
        cancel: { label: "Close", onClick: () => {} },
        action: { label: "Show", onClick: () => push("/reminders") },
      });
      return;
    }
    const today = dayIn(timeZone, new Date(now));
    for (const { reminder, time } of fresh) {
      open.current.add(reminder.id);
      toast(truncate(reminder.title, MAX_TITLE), {
        ...options,
        id: messageId(reminder.id),
        cancel: { label: label("Close", reminder.title), onClick: () => {} },
        description: `Reminder · ${timeText(reminder, time, today, timeZone)}`,
        action: {
          label: label("Done", reminder.title),
          onClick: async () => {
            const problem = await finish(reminder, time);
            if (problem) toast.error(problem);
          },
        },
      });
    }
  }, [now, reminders, pathname, timeZone, push]);

  // After signing out, the next person at this computer must not see them.
  // The messages of other parts, such as "Done: Call home", can hold a title too.
  useEffect(
    () => () => {
      toast.dismiss();
      forgetReminders();
    },
    [],
  );

  return null;
}
