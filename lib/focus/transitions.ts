import type { focusSessions } from "@/db/schema/focus";

import { getPhaseTiming, msBetween, requireActivePhase, type FocusClock } from "./timer";

/**
 * Moves a focus session from one state to the next. Each function returns only the columns to
 * save and never changes its input.
 *
 * Two requests can act on one session at once, such as two open tabs. Callers must read the row
 * with `FOR UPDATE` and save the result in the same transaction, or a phase could count twice.
 */

type FocusSessionRow = typeof focusSessions.$inferSelect;

export type FocusSession = FocusClock &
  Pick<FocusSessionRow, "actualWorkSeconds" | "actualBreakSeconds">;

type FocusTotals = Pick<FocusSession, "actualWorkSeconds" | "actualBreakSeconds">;

export const ABANDON_AFTER_MS = 12 * 60 * 60 * 1000;

/** What a finished session looks like: no current phase and nothing paused. */
const NO_ACTIVE_PHASE = { currentPhase: null, phaseStartedAt: null, pausedAt: null } as const;

function requireStatus(session: FocusClock, expected: "running" | "paused"): void {
  if (session.status !== expected) {
    throw new Error(`Expected a ${expected} focus session, but it is ${session.status}.`);
  }
}

/** Returns both totals, with `ms` of the given phase added in whole seconds. */
function addToTotals(session: FocusSession, phase: "work" | "break", ms: number): FocusTotals {
  const seconds = Math.floor(ms / 1000);
  return {
    actualWorkSeconds: session.actualWorkSeconds + (phase === "work" ? seconds : 0),
    actualBreakSeconds: session.actualBreakSeconds + (phase === "break" ? seconds : 0),
  };
}

export function pauseSession(session: FocusSession, now: Date) {
  requireStatus(session, "running");
  return { status: "paused", pausedAt: now } as const;
}

/** Moves the phase start forward by the length of the pause, so paused time is not counted. */
export function resumeSession(session: FocusSession, now: Date) {
  requireStatus(session, "paused");
  const { phaseStartedAt } = requireActivePhase(session);
  if (session.pausedAt === null) {
    throw new Error("A paused focus session must have a pause time.");
  }
  const pausedMs = msBetween(session.pausedAt, now);
  return {
    status: "running",
    phaseStartedAt: new Date(phaseStartedAt.getTime() + pausedMs),
    pausedAt: null,
  } as const;
}

/**
 * Counts the current phase and starts the other one at `now`.
 *
 * A planned phase counts for exactly its planned length, however late this is called. Time after
 * its planned end belongs to neither phase, because nobody knows what the student was doing.
 * A phase with no planned length is complete whenever the student says so, and counts in full.
 */
export function completePhase(session: FocusSession, now: Date) {
  requireStatus(session, "running");
  const { phase, elapsedMs, plannedMs, isComplete } = getPhaseTiming(session, now);
  if (plannedMs !== null && !isComplete) {
    throw new Error(`The ${phase} phase has not reached its planned length yet.`);
  }
  return {
    currentPhase: phase === "work" ? "break" : "work",
    phaseStartedAt: now,
    ...addToTotals(session, phase, plannedMs ?? elapsedMs),
  } as const;
}

/**
 * Ends the session because the student chose to. The current phase counts if it is complete.
 * A planned phase that was cut short does not, because the totals cover completed phases only.
 */
export function endSession(session: FocusSession, now: Date) {
  const { phase, elapsedMs, plannedMs, isComplete } = getPhaseTiming(session, now);
  const countedMs = plannedMs === null ? elapsedMs : isComplete ? plannedMs : 0;
  return {
    status: "completed",
    endedAt: now,
    ...NO_ACTIVE_PHASE,
    ...addToTotals(session, phase, countedMs),
  } as const;
}

/**
 * Applies the 12-hour rule: returns the columns to save, or null if the session is not stale.
 * Run it on a saved session before any other transition.
 *
 * The 12 hours count from when the timer last ran: the pause, or the planned end of a running
 * phase. `phaseStartedAt` alone would be too early, because resuming moves it to before the
 * resume. A resume happens before the planned end, so it always gets its full 12 hours. Without a
 * planned length (flowtime, v2) the phase start is all the row has; an exact time needs a column.
 *
 * The unfinished phase is dropped even if its planned time has passed, because nobody was there
 * to complete it. Totals are left out, so they stay as saved.
 */
export function abandonIfStale(session: FocusSession, now: Date) {
  const { phaseStartedAt } = requireActivePhase(session);
  const { plannedMs } = getPhaseTiming(session, now);
  const lastRanAt = session.pausedAt ?? new Date(phaseStartedAt.getTime() + (plannedMs ?? 0));
  if (msBetween(lastRanAt, now) < ABANDON_AFTER_MS) {
    return null;
  }
  // End when the timer stopped, not whenever the cleanup happened to run.
  return { status: "abandoned", endedAt: lastRanAt, ...NO_ACTIVE_PHASE } as const;
}
