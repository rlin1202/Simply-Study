import { useCallback, useLayoutEffect, useRef, useState } from "react";

import type { ActiveFocusSession, FocusPlan, ReadyToResumeNote } from "@/db/queries/focus";
import { actionError, APP_UPDATED, isAppUpdated } from "@/lib/action-error";
import { prepareChime } from "@/lib/focus/chime";
import { phaseName, type TimerEvent } from "@/lib/focus/display";
import type { EndSessionInput } from "@/lib/focus/input";
import { rememberOpenNote } from "@/lib/focus/open-note";
import { getPhaseTiming } from "@/lib/focus/timer";

import * as actions from "./actions";

const NO_LONGER_ACTIVE =
  "That session is no longer active. It ended in another tab, or after 12 hours away.";
const NOT_SAVED = "That didn't reach the server. Check your connection and try again.";

const SIGNED_OUT = "You're signed out. Sign in again in another tab, then come back and try again.";
const CHANGED =
  "You went on with this session in another tab or on another device. Nothing was saved yet. Check the time below, then end it again.";

/** Why a session wasn't ended. `session` is there if it had changed: as it is now, or null if it is over. */
export type EndProblem = { text: string; session?: ActiveFocusSession | null };

const timerEvent = (label: string, session: ActiveFocusSession): TimerEvent => ({
  label,
  remainingMs: getPhaseTiming(session, new Date()).remainingMs ?? 0,
});

function phaseLabel(session: ActiveFocusSession): string {
  if (session.status === "paused") return "Timer paused";
  return session.currentPhase === "break" ? `${phaseName(session)} started` : "Work phase started";
}

/** Holds the session as the server last returned it, and every way to change it. */
export function useFocusSession(
  initialSession: ActiveFocusSession | null,
  initialNote: ReadyToResumeNote | null,
  /** When the server read that note. */
  loadedAt: number,
) {
  const [session, setSession] = useState(initialSession);
  const [note, setNote] = useState(initialNote);
  // Next.js keeps this page while the student is on another one. They may have deleted the session of
  // this note from the history there, so what the server read last counts.
  const [noteLoadedAt, setNoteLoadedAt] = useState(loadedAt);
  if (loadedAt > noteLoadedAt) {
    setNoteLoadedAt(loadedAt);
    setNote(initialNote);
  }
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

  /** The server noted that the student is at work, which the 12-hour rule counts from. */
  const noteActivity = useCallback((id: string, lastActiveAt: Date) => {
    setSession((latest) =>
      latest?.id === id && latest.lastActiveAt && latest.lastActiveAt < lastActiveAt
        ? { ...latest, lastActiveAt }
        : latest,
    );
  }, []);

  /** Runs one action at a time. Resolves to what went wrong if it did not reach the server. */
  async function run(work: () => Promise<void>, notSaved = NOT_SAVED): Promise<string | null> {
    setIsPending(true);
    setError(null);
    try {
      await work();
      return null;
    } catch (reason) {
      const problem = actionError(reason, notSaved);
      setError(problem);
      return problem;
    } finally {
      setIsPending(false);
    }
  }

  const start = (plan: FocusPlan, noteId: string | null) => {
    prepareChime();
    return run(async () => {
      const result = await actions.startSession(plan);
      if ("refusal" in result) return setError(result.refusal);
      if (result.started) rememberOpenNote(result.session.id, noteId);
      accept(result.session, result.started ? "Work phase started" : "A session is already open");
      // Another tab or device was first. Ask about that session as if the page had just loaded.
      if (!result.started) setIsReturning(true);
    });
  };

  const pause = (id: string) =>
    run(async () => accept(await actions.pauseSession(id), "Timer paused"));

  const resume = (current: ActiveFocusSession) => {
    prepareChime();
    return run(async () => {
      const request = actions.resumeSession(current.id);
      // The clock of a running session never stopped, so it goes on offline too. The server is only
      // asked because the session may have ended in another tab while this page was hidden.
      const next = await (current.status === "paused" ? request : request.catch(() => current));
      accept(next, "Timer resumed");
    });
  };

  /** Moves on before the time is up. Another tab may have been first, so the answer decides. */
  const finishPhase = (current: ActiveFocusSession) =>
    run(async () => {
      if (!current.phaseStartedAt) return;
      const next = await actions.finishPhase(current.id, current.phaseStartedAt);
      accept(next, next ? phaseLabel(next) : "");
    });

  /** Resolves to what went wrong, or null. */
  async function end(id: string, input: EndSessionInput): Promise<EndProblem | null> {
    let isSignedOut = false;
    let changed: ActiveFocusSession | null | undefined;
    const problem = await run(async () => {
      const result = await actions.endSession(id, input);
      isSignedOut = result === null;
      if (!result) return;
      const { ended, notes } = result;
      changed = result.changed;
      // Without one, it has just ended elsewhere, and the next try still saves the notes.
      if (changed) setSession(changed);
      if (changed !== undefined) return;
      accept(null, "");
      if (!ended) return;
      setError(null);
      if (notes.stoppingPointNote || notes.nextActionNote) setNote(notes);
    }, "The session couldn't be saved. Check your connection and try again.");
    if (changed !== undefined) return { text: CHANGED, session: changed };
    if (isSignedOut) return { text: SIGNED_OUT };
    return problem === null ? null : { text: problem };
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
   * After an update of the app a retry can't work, so that ends with a message instead.
   */
  const completePhase = useCallback(
    async (current: ActiveFocusSession): Promise<boolean> => {
      try {
        const next = await actions.completePhase(current.id);
        if (next?.status === "running" && next.currentPhase === current.currentPhase) return false;
        accept(next, next ? phaseLabel(next) : "");
        return true;
      } catch (reason) {
        if (!isAppUpdated(reason)) return false;
        setError(APP_UPDATED);
        return true;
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
    finishPhase,
    end,
    linkTask,
    completePhase,
    noteActivity,
  };
}
