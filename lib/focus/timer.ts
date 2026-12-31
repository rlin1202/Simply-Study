import type { focusSessions } from "@/db/schema/focus";

/**
 * Reads a focus session's clock. Nothing here counts ticks: every value comes from saved
 * timestamps and `now`, so a throttled tab, a refresh or a sleeping laptop cannot cause drift.
 */

type FocusSessionRow = typeof focusSessions.$inferSelect;

/** The columns that decide what the timer shows. A full row from the database also fits. */
export type FocusClock = Pick<
  FocusSessionRow,
  | "status"
  | "currentPhase"
  | "phaseStartedAt"
  | "pausedAt"
  | "plannedWorkMinutes"
  | "plannedBreakMinutes"
>;

export type FocusPhase = NonNullable<FocusClock["currentPhase"]>;

export type PhaseTiming = {
  phase: FocusPhase;
  elapsedMs: number;
  /** Null when the phase has no planned length, such as in flowtime. */
  plannedMs: number | null;
  /** Never negative. Null when the phase has no planned length. */
  remainingMs: number | null;
  /** True once the planned length has passed. Always false without a planned length. */
  isComplete: boolean;
};

const MS_PER_MINUTE = 60_000;

/** Throws unless the session is running or paused, the only states with a current phase. */
export function requireActivePhase(session: FocusClock): {
  phase: FocusPhase;
  phaseStartedAt: Date;
} {
  const { status, currentPhase, phaseStartedAt } = session;
  if (status !== "running" && status !== "paused") {
    throw new Error(`A ${status} focus session has no active phase.`);
  }
  // The focus_sessions_active_phase_check constraint rules this out for saved rows.
  if (currentPhase === null || phaseStartedAt === null) {
    throw new Error("An active focus session must have a phase and a phase start time.");
  }
  return { phase: currentPhase, phaseStartedAt };
}

/**
 * Milliseconds from `start` to `end`, or 0 if `end` is earlier. Saved times come from the
 * server and `now` may come from a browser whose clock is slightly behind.
 */
export function msBetween(start: Date, end: Date): number {
  return Math.max(0, end.getTime() - start.getTime());
}

/** Times the current phase. While the session is paused, `now` has no effect. */
export function getPhaseTiming(session: FocusClock, now: Date): PhaseTiming {
  const { phase, phaseStartedAt } = requireActivePhase(session);
  const elapsedMs = msBetween(phaseStartedAt, session.pausedAt ?? now);

  const plannedMinutes =
    phase === "work" ? session.plannedWorkMinutes : session.plannedBreakMinutes;
  if (plannedMinutes === null) {
    return { phase, elapsedMs, plannedMs: null, remainingMs: null, isComplete: false };
  }

  const plannedMs = plannedMinutes * MS_PER_MINUTE;
  return {
    phase,
    elapsedMs,
    plannedMs,
    remainingMs: Math.max(0, plannedMs - elapsedMs),
    isComplete: elapsedMs >= plannedMs,
  };
}

/**
 * How much of the current phase goes into the totals when the student leaves it now.
 *
 * TODO(Ryan): this is still the old rule, where a phase that was cut short counts nothing. The new
 * one: the time that passed counts, but never more than the planned length. A phase without a
 * planned length counts in full. The tests are in tests/focus/timer.test.ts, "countedMs".
 */
export function countedMs({ elapsedMs, plannedMs, isComplete }: PhaseTiming): number {
  if (plannedMs === null) return elapsedMs;
  return isComplete ? plannedMs : 0;
}
