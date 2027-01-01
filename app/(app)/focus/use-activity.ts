import { useCallback, useEffect, useRef, useState } from "react";

import type { ActiveFocusSession } from "@/db/queries/focus";
import { actionError } from "@/lib/action-error";
import { createActivityLog } from "@/lib/focus/activity";

import { reportActivity } from "./actions";

const EVENTS = ["keydown", "pointerdown", "wheel", "touchmove"];

export type ActivityLog = {
  /** Since when the student was away, for the moment when they end the session. */
  awaySince: (now: number) => number | null;
  /** While they are asked how long they worked, nothing they do is work. What they type is a note. */
  setAsking: (isAsking: boolean) => void;
};

const NOT_REACHED =
  "This page can't reach the server. Your time goes on here, but it is only saved once you're back online and end the session.";
const SIGNED_OUT =
  "You're signed out. Sign in again in another tab, or this session ends by itself after 12 hours.";

/**
 * Tells the server now and then that the student is at work in a flowtime session. `onNoted` gets
 * the time that the server saved, so that the session on the page doesn't fall behind it.
 */
export function useActivity(
  { id, status, lastActiveAt, phaseStartedAt }: ActiveFocusSession,
  onNoted: (id: string, lastActiveAt: Date) => void,
): ActivityLog & { problem: string | null } {
  const log = useRef<ReturnType<typeof createActivityLog> | null>(null);
  const noted = status === "running" ? (lastActiveAt?.getTime() ?? null) : null;
  // A new phase begins with a press, and so does the time after a pause.
  const phase = phaseStartedAt?.getTime();
  const logKey = noted === null ? null : `${id} ${phase}`;
  // With the key, so that it goes away when the session has changed, which took the server.
  const [problem, setProblem] = useState<{ logKey: string | null; text: string } | null>(null);
  const shownKey = useRef<string | null>(null);
  useEffect(() => {
    // Coming back to this page with Back runs the effects again, and the log knows more than `noted`.
    if (shownKey.current === logKey) {
      if (noted !== null) log.current?.noted(noted);
      return;
    }
    shownKey.current = logKey;
    const report = async () => {
      let text = SIGNED_OUT;
      try {
        const answer = await reportActivity(id);
        if (answer !== "signed-out") {
          if (answer) onNoted(id, answer);
          return setProblem(null);
        }
      } catch (reason) {
        text = actionError(reason, NOT_REACHED);
      }
      setProblem({ logKey, text });
      throw new Error(text);
    };
    log.current = noted === null ? null : createActivityLog(noted, report);
  }, [id, noted, logKey, onNoted]);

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
  return { awaySince, setAsking, problem: problem?.logKey === logKey ? problem.text : null };
}
