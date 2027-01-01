import type { focusSessions } from "@/db/schema/focus";

import {
  countedMs,
  getPhaseTiming,
  msBetween,
  requireActivePhase,
  type FocusClock,
  type PhaseTiming,
} from "./timer";

/**
 * Moves a focus session from one state to the next. Each function returns only the columns to
 * save and never changes its input.
 *
 * Two requests can act on one session at once, such as two open tabs. Callers must read the row
 * with `FOR UPDATE` and save the result in the same transaction, or a phase could count twice.
 */

type FocusSessionRow = typeof focusSessions.$inferSelect;

export type FocusSession = FocusClock &
  Pick<FocusSessionRow, "actualWorkSeconds" | "actualBreakSeconds" | "lastActiveAt">;

type FocusTotals = Pick<FocusSession, "actualWorkSeconds" | "actualBreakSeconds">;

export const ABANDON_AFTER_MS = 12 * 60 * 60 * 1000;

/** Flowtime counts up, and a phase lasts until the student ends it. */
export const isFlowtime = (session: Pick<FocusSession, "lastActiveAt">): boolean =>
  session.lastActiveAt !== null;

/** Every button shows that the student is there. Only flowtime needs to know. */
const activeAt = (session: FocusSession, now: Date) =>
  isFlowtime(session) ? { lastActiveAt: now } : {};

/** What a finished session looks like: no current phase and nothing paused. */
const NO_ACTIVE_PHASE = { currentPhase: null, phaseStartedAt: null, pausedAt: null } as const;

function requireStatus(session: FocusClock, expected: "running" | "paused"): void {
  if (session.status !== expected) {
    throw new Error(`Expected a ${expected} focus session, but it is ${session.status}.`);
  }
}

/** Returns both totals, with what counts of the current phase added in whole seconds. */
function addToTotals(session: FocusSession, timing: PhaseTiming): FocusTotals {
  const { phase } = timing;
  const seconds = Math.floor(countedMs(timing) / 1000);
  return {
    actualWorkSeconds: session.actualWorkSeconds + (phase === "work" ? seconds : 0),
    actualBreakSeconds: session.actualBreakSeconds + (phase === "break" ? seconds : 0),
  };
}

export function pauseSession(session: FocusSession, now: Date) {
  requireStatus(session, "running");
  return { status: "paused", pausedAt: now, ...activeAt(session, now) } as const;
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
    ...activeAt(session, now),
  } as const;
}

/** Counts the current phase and starts the other one at `now`. */
function startNextPhase(session: FocusSession, timing: PhaseTiming, now: Date) {
  const isWork = timing.phase === "work";
  return {
    currentPhase: isWork ? "break" : "work",
    phaseStartedAt: now,
    completedWorkPhases: session.completedWorkPhases + (isWork ? 1 : 0),
    ...addToTotals(session, timing),
    ...activeAt(session, now),
  } as const;
}

/**
 * Moves on to the other phase because the time is up.
 *
 * A planned phase counts for exactly its planned length, however late this is called. Time after
 * its planned end belongs to neither phase, because nobody knows what the student was doing.
 * A phase with no planned length is complete whenever the student says so, and counts in full.
 */
export function completePhase(session: FocusSession, now: Date) {
  requireStatus(session, "running");
  const timing = getPhaseTiming(session, now);
  if (timing.plannedMs !== null && !timing.isComplete) {
    throw new Error(`The ${timing.phase} phase has not reached its planned length yet.`);
  }
  return startNextPhase(session, timing, now);
}

/**
 * Moves on to the other phase because the student chose to, also before the time is up. From a
 * paused phase the time until the pause counts, and the other phase runs.
 */
export function finishPhase(session: FocusSession, now: Date) {
  const timing = getPhaseTiming(session, now);
  return { status: "running", pausedAt: null, ...startNextPhase(session, timing, now) } as const;
}

/** Ends the session because the student chose to. The current phase counts as far as it got. */
export function endSession(session: FocusSession, now: Date) {
  return {
    status: "completed",
    endedAt: now,
    ...NO_ACTIVE_PHASE,
    ...addToTotals(session, getPhaseTiming(session, now)),
  } as const;
}

/**
 * Applies the 12-hour rule: returns the columns to save, or null if the session is not stale.
 * Run it on a saved session before any other transition.
 *
 * The 12 hours count from when the timer last ran: the pause, or the planned end of a running
 * phase. `phaseStartedAt` alone would be too early, because resuming moves it to before the
 * resume. A resume happens before the planned end, so it always gets its full 12 hours. Flowtime has
 * no planned end, so there it is the last time that something happened on the page.
 *
 * A planned phase that was left running is dropped even if its time has passed, because nobody was
 * there to complete it. A paused one counts until the pause, because the student was there for it,
 * and flowtime counts until the last activity for the same reason.
 */
export function abandonIfStale(session: FocusSession, now: Date) {
  const { phaseStartedAt } = requireActivePhase(session);
  const { plannedMs } = getPhaseTiming(session, now);
  const plannedEnd = new Date(phaseStartedAt.getTime() + (plannedMs ?? 0));
  const lastRanAt = session.pausedAt ?? session.lastActiveAt ?? plannedEnd;
  if (msBetween(lastRanAt, now) < ABANDON_AFTER_MS) {
    return null;
  }
  // End when the timer stopped, not whenever the cleanup happened to run.
  return {
    status: "abandoned",
    endedAt: lastRanAt,
    ...NO_ACTIVE_PHASE,
    ...(session.pausedAt || isFlowtime(session)
      ? addToTotals(session, getPhaseTiming(session, lastRanAt))
      : { actualWorkSeconds: session.actualWorkSeconds, actualBreakSeconds: session.actualBreakSeconds }),
  } as const;
}

/** A report of an activity takes a moment to arrive, and the clock of the browser can be a bit off. */
const REPORT_DELAY_MS = 60_000;

/**
 * Whether the student was at work in a flowtime session after `until`. A new phase, a pause and every
 * report of an activity move `lastActiveAt`, so an old tab can't cut off what came after it was left.
 */
export const isActiveAfter = (session: Pick<FocusSession, "lastActiveAt">, until: Date): boolean =>
  session.lastActiveAt !== null && session.lastActiveAt.getTime() - until.getTime() > REPORT_DELAY_MS;

/**
 * What "End session" saves: a session past the 12-hour limit is abandoned instead of completed.
 *
 * `until` is when the student really stopped. Only a running flowtime phase can be cut like that,
 * because a planned one counts at most its planned length anyway.
 */
export function closeSession(session: FocusSession, now: Date, until: Date | null = null) {
  const abandoned = abandonIfStale(session, now);
  if (abandoned) return abandoned;
  const canCut = until !== null && isFlowtime(session) && session.status === "running";
  if (!canCut) return endSession(session, now);
  // The time comes from the browser, so it may not lie before the phase or in the future.
  const start = requireActivePhase(session).phaseStartedAt.getTime();
  return endSession(session, new Date(Math.min(Math.max(until.getTime(), start), now.getTime())));
}

/** How much more than the page said may be saved without asking again. It shows whole minutes. */
const UNSAID_SECONDS = 60;

/**
 * Whether "End session" still saves the work that the page promised for `shown`, although the session
 * is `current` by now. A tab that moves on when the time is up changes nothing or adds a few seconds.
 * A pause, a phase that was finished early or more work on another device does.
 */
export function keepsPromise(shown: FocusSession, current: FocusSession, now: Date): boolean {
  const workSeconds = (session: FocusSession) => closeSession(session, now).actualWorkSeconds;
  const more = workSeconds(current) - workSeconds(shown);
  return more >= 0 && more <= UNSAID_SECONDS;
}
