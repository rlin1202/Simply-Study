import type { FocusSession } from "@/lib/focus/transitions";

const START = Date.UTC(2026, 0, 15, 9, 0, 0);

/** The instant `minutes` (and `seconds`) after the test session started. */
export const at = (minutes: number, seconds = 0) =>
  new Date(START + (minutes * 60 + seconds) * 1000);

/** A 25/5 session that started its first work phase at `at(0)`. */
export const newSession = (extra: Partial<FocusSession> = {}): FocusSession => ({
  status: "running",
  currentPhase: "work",
  phaseStartedAt: at(0),
  pausedAt: null,
  plannedWorkMinutes: 25,
  plannedBreakMinutes: 5,
  plannedLongBreakMinutes: null,
  completedWorkPhases: 0,
  lastActiveAt: null,
  actualWorkSeconds: 0,
  actualBreakSeconds: 0,
  ...extra,
});

export const minutes = (count: number) => count * 60_000;

/** A flowtime session that started at `at(0)`. */
export const newFlowtime = (extra: Partial<FocusSession> = {}): FocusSession =>
  newSession({ plannedWorkMinutes: null, plannedBreakMinutes: null, lastActiveAt: at(0), ...extra });
