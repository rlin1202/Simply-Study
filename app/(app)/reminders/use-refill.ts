import { useEffect, useRef } from "react";

import type { Reminder } from "@/db/queries/own-reminders";
import { shareReminders } from "@/lib/reminders/latest";

import { loadRemindersAction } from "./actions";

const TRY_AGAIN_AFTER_MS = 5 * 60_000;

/** The page only knows the next few times. A tab that stays open for days gets past them. */
const isUsedUp = ({ repeat, upcoming }: Reminder, now: number) => {
  const last = upcoming.at(-1);
  return repeat.kind !== "none" && last !== undefined && last.getTime() <= now;
};

/**
 * Loads the reminders again once the next times of one are used up. Not with `router.refresh()`:
 * after a week the student can be offline or signed out, and that would leave the page, with
 * whatever is typed there. When this fails, nothing changes, and it is tried again.
 */
export function useRefill(reminders: Reminder[], now: number | null) {
  const lastTry = useRef(-Infinity);
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (now === null || now - lastTry.current < TRY_AGAIN_AFTER_MS) return;
    if (!reminders.some((reminder) => isUsedUp(reminder, now))) return;
    lastTry.current = now;
    loadRemindersAction().then(
      // After signing out, an answer that comes late must not reach the next student.
      (loaded) => loaded && isMounted.current && shareReminders(loaded),
      () => {},
    );
  }, [reminders, now]);
}
