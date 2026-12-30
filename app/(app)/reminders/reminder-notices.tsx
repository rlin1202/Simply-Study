"use client";

import { BellIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import type { Reminder } from "@/db/queries/own-reminders";
import { useNow } from "@/lib/hooks/use-now";
import { truncate } from "@/lib/ics/text";
import { dayIn } from "@/lib/journal/day";
import { dueAt, timeText } from "@/lib/reminders/display";
import { setDueCount } from "@/lib/reminders/due-count";

import { finish } from "./use-finish";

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
export function ReminderNotices({ reminders, timeZone }: { reminders: Reminder[]; timeZone: string }) {
  // Changes once a minute, so whatever holds a message back now is tried again soon.
  const now = useNow();
  const pathname = usePathname();
  const { push } = useRouter();
  /** The last time of each reminder that the student was told about. */
  const told = useRef(new Map<string, number>());
  const open = useRef(new Set<string>());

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

    setDueCount(due.length);

    if (LISTED_ON.includes(pathname)) {
      for (const { reminder, time } of due) {
        if (reminder.due?.getTime() === time.getTime()) told.current.set(reminder.id, time.getTime());
      }
    }
    const fresh = due.filter(({ reminder, time }) => told.current.get(reminder.id) !== time.getTime());
    if (fresh.length === 0 || isBusy()) return;
    for (const { reminder, time } of fresh) told.current.set(reminder.id, time.getTime());

    const options = {
      // Two buttons leave no room for the text beside them on a phone.
      classNames: { toast: "flex-wrap!", content: "min-w-0 basis-3/4 wrap-anywhere" },
      duration: MESSAGE_TIME,
      icon: <BellIcon aria-hidden className="size-4" />,
      cancel: { label: "Close", onClick: () => {} },
    };
    if (fresh.length > MAX_MESSAGES) {
      toast(`${fresh.length} reminders are due`, {
        ...options,
        id: SUMMARY,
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
        description: `Reminder · ${timeText(time, today, timeZone)}`,
        action: {
          label: "Done",
          onClick: async () => {
            const problem = await finish(reminder, time);
            if (problem) toast.error(problem);
          },
        },
      });
    }
  }, [now, reminders, pathname, timeZone, push]);

  // After signing out, the next person at this computer must not see them.
  useEffect(() => {
    const ids = open.current;
    return () => {
      for (const id of ids) toast.dismiss(messageId(id));
      toast.dismiss(SUMMARY);
      setDueCount(0);
    };
  }, []);

  return null;
}
