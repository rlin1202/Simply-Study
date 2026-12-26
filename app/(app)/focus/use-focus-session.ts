import { useCallback, useLayoutEffect, useRef, useState } from "react";

import type { ActiveFocusSession, FocusPlan, ReadyToResumeNote } from "@/db/queries/focus";
import type { TimerEvent } from "@/lib/focus/display";
import type { EndSessionInput } from "@/lib/focus/input";
import { rememberOpenNote } from "@/lib/focus/open-note";
import { getPhaseTiming } from "@/lib/focus/timer";

import * as actions from "./actions";

const NO_LONGER_ACTIVE =
  "That session is no longer active. It ended in another tab, or after 12 hours away.";
const NOT_SAVED = "That didn't reach the server. Check your connection and try again.";

const timerEvent = (label: string, session: ActiveFocusSession): TimerEvent => ({
  label,
  remainingMs: getPhaseTiming(session, new Date()).remainingMs ?? 0,
});

function phaseLabel(session: ActiveFocusSession): string {
  if (session.status === "paused") return "Timer paused";
  return session.currentPhase === "break" ? "Break started" : "Work phase started";
}

/** Holds the session as the server last returned it, and every way to change it. */
export function useFocusSession(
  initialSession: ActiveFocusSession | null,
  initialNote: ReadyToResumeNote | null,
) {
  const [session, setSession] = useState(initialSession);
  const [note, setNote] = useState(initialNote);
  // A session that was already there when the student opened the page waits for "Resume or end?".
  const [isReturning, setIsReturning] = useState(initialSession !== null);
  // Next.js hides a page that was left and keeps its state, so coming back has to ask again.
  const isShown = useRef(true);
  useLayoutEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
      setIsReturning(true);
    };
  }, []);
  const [event, setEvent] = useState<TimerEvent | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Takes over the server's answer. Null means that the session is over. */
  const accept = useCallback((next: ActiveFocusSession | null, label: string) => {
    setSession(next);
    // An answer can arrive after the student has left the page.
    setIsReturning(!isShown.current);
    setEvent(next && timerEvent(label, next));
    setError(next ? null : NO_LONGER_ACTIVE);
  }, []);

  /** Runs one action at a time. Resolves to false if it did not reach the server. */
  async function run(work: () => Promise<void>): Promise<boolean> {
    setIsPending(true);
    setError(null);
    try {
      await work();
      return true;
    } catch {
      setError(NOT_SAVED);
      return false;
    } finally {
      setIsPending(false);
    }
  }

  const start = (plan: FocusPlan, noteId: string | null) =>
    run(async () => {
      const result = await actions.startSession(plan);
      if (result.started) rememberOpenNote(result.session.id, noteId);
      accept(result.session, result.started ? "Work phase started" : "A session is already open");
      // Another tab or device was first. Ask about that session as if the page had just loaded.
      if (!result.started) setIsReturning(true);
    });

  const pause = (id: string) =>
    run(async () => accept(await actions.pauseSession(id), "Timer paused"));

  const resume = (current: ActiveFocusSession) =>
    run(async () => {
      const request = actions.resumeSession(current.id);
      // The clock of a running session never stopped, so it goes on offline too. The server is only
      // asked because the session may have ended in another tab while this page was hidden.
      const next = await (current.status === "paused" ? request : request.catch(() => current));
      accept(next, "Timer resumed");
    });

  /** Resolves to what went wrong, or null. */
  async function end(id: string, input: EndSessionInput): Promise<string | null> {
    let isSignedOut = false;
    const isReached = await run(async () => {
      const result = await actions.endSession(id, input);
      isSignedOut = result === null;
      if (!result) return;
      const { ended, notes } = result;
      accept(null, "");
      if (!ended) return;
      setError(null);
      if (notes.stoppingPointNote || notes.nextActionNote) setNote(notes);
    });
    if (isSignedOut) return "You're signed out. Sign in again in another tab, then come back and try again.";
    return isReached ? null : "The session couldn't be saved. Check your connection and try again.";
  }

  const linkTask = (current: ActiveFocusSession, taskId: string | null) =>
    run(async () => {
      const linked = await actions.linkTask(current.id, taskId);
      if (linked) setSession((latest) => latest && { ...latest, taskId });
      else setError("The task couldn't be linked. It may have been deleted.");
    });

  /**
   * Asks the server to move on after the countdown reaches zero. Resolves to false if the phase
   * is not over by the server's clock, or if the server can't be reached, so the caller retries.
   */
  const completePhase = useCallback(
    async (current: ActiveFocusSession): Promise<boolean> => {
      try {
        const next = await actions.completePhase(current.id);
        if (next?.status === "running" && next.currentPhase === current.currentPhase) return false;
        accept(next, next ? phaseLabel(next) : "");
        return true;
      } catch {
        return false;
      }
    },
    [accept],
  );

  return {
    session,
    note,
    isReturning,
    event,
    isPending,
    error,
    start,
    pause,
    resume,
    end,
    linkTask,
    completePhase,
  };
}
