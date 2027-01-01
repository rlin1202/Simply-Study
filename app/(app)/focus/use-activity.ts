import { useEffect, useRef } from "react";

import type { ActiveFocusSession } from "@/db/queries/focus";
import { createActivityLog } from "@/lib/focus/activity";

import { reportActivity } from "./actions";

const EVENTS = ["keydown", "pointerdown", "wheel", "touchmove"];

/**
 * Tells the server now and then that the student is at work in a flowtime session. Returns a
 * function that says since when they were away, for the moment when they end it.
 */
export function useActivity({ id, status, lastActiveAt, phaseStartedAt }: ActiveFocusSession) {
  const log = useRef<ReturnType<typeof createActivityLog> | null>(null);
  const start = status === "running" ? (lastActiveAt?.getTime() ?? null) : null;
  // A new phase begins with a press, and so does the time after a pause.
  const phase = phaseStartedAt?.getTime();
  const logKey = [id, start, phase].join();
  const shownKey = useRef<string | null>(null);
  useEffect(() => {
    // Coming back to this page with Back runs the effects again, and the log knows more than `start`.
    if (shownKey.current === logKey) return;
    shownKey.current = logKey;
    log.current = start === null ? null : createActivityLog(start, () => reportActivity(id));
  }, [id, start, logKey]);

  useEffect(() => {
    const note = () => log.current?.seen(Date.now());
    const options = { passive: true, capture: true };
    for (const event of EVENTS) window.addEventListener(event, note, options);
    return () => {
      for (const event of EVENTS) window.removeEventListener(event, note, options);
    };
  }, []);

  return (now: number) => log.current?.awaySince(now) ?? null;
}
