import { useEffect, useRef } from "react";
import { toast } from "sonner";

import type { Reminder } from "@/db/queries/own-reminders";
import { shareReminders } from "@/lib/reminders/latest";

import { loadRemindersAction } from "./actions";

const TRY_AGAIN_AFTER_MS = 5 * 60_000;
const PROBLEM = "reminders-refill";
const NOT_LOADED = "Your next reminders couldn't be loaded, so some may not show up. It is tried again in a few minutes.";
const SIGNED_OUT = "You're signed out, so new reminders don't show up here. Sign in again in another tab.";

/** The page only knows the next few times. A tab that stays open for days gets past them. */
const isUsedUp = ({ repeat, upcoming }: Reminder, now: number) => {
  const last = upcoming.at(-1);
  return repeat.kind !== "none" && last !== undefined && last.getTime() <= now;
};

/**
 * Loads the reminders again once the next times of one are used up. Not with `router.refresh()`:
 * after a week the student can be offline or signed out, and that would leave the page, with
 * whatever is typed there. When this fails, the page stays as it is, a message says so once, and it
 * is tried again.
 */
export function useRefill(reminders: Reminder[], now: number | null) {
  const lastTry = useRef(-Infinity);
  const isMounted = useRef(false);
  const hasFailed = useRef(false);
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
    const fail = (message: string) => {
      if (!hasFailed.current) toast.error(message, { id: PROBLEM });
      hasFailed.current = true;
    };
    async function refill() {
      const loaded = await loadRemindersAction().catch(() => undefined);
      // After signing out, an answer that comes late must not reach the next student.
      if (!isMounted.current) return;
      if (!loaded) return fail(loaded === null ? SIGNED_OUT : NOT_LOADED);
      hasFailed.current = false;
      toast.dismiss(PROBLEM);
      shareReminders(loaded);
    }
    refill();
  }, [reminders, now]);
}
