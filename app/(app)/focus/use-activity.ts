import { useCallback, useEffect, useRef } from "react";

import type { ActiveFocusSession } from "@/db/queries/focus";
import { createActivityLog } from "@/lib/focus/activity";

import { reportActivity } from "./actions";

const EVENTS = ["keydown", "pointerdown", "wheel", "touchmove"];

export type ActivityLog = {
  /** Since when the student was away, for the moment when they end the session. */
  awaySince: (now: number) => number | null;
  /** While they are asked how long they worked, nothing they do is work. What they type is a note. */
  setAsking: (isAsking: boolean) => void;
};

/** Tells the server now and then that the student is at work in a flowtime session. */
export function useActivity({ id, status, lastActiveAt, phaseStartedAt }: ActiveFocusSession): ActivityLog {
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

  // Not a part of the log, because a new log can begin while the question is open.
  const isAsking = useRef(false);
  const setAsking = useCallback((next: boolean) => {
    if (isAsking.current && !next) log.current?.wentOn(Date.now());
    isAsking.current = next;
  }, []);

  useEffect(() => {
    const note = () => {
      if (!isAsking.current) log.current?.seen(Date.now());
    };
    const options = { passive: true, capture: true };
    for (const event of EVENTS) window.addEventListener(event, note, options);
    return () => {
      for (const event of EVENTS) window.removeEventListener(event, note, options);
    };
  }, []);

  const awaySince = useCallback((now: number) => log.current?.awaySince(now) ?? null, []);
  return { awaySince, setAsking };
}
