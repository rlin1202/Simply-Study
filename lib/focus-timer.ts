export type FocusPhase = {
  phaseStartedAt: Date;
  pausedAt: Date | null;
  plannedMinutes: number;
};

/** Seconds left in the phase. The clock stands still while the session is paused. */
export function remainingSeconds(phase: FocusPhase, now: Date): number {
  const end = phase.pausedAt ?? now;
  const elapsed = Math.floor((end.getTime() - phase.phaseStartedAt.getTime()) / 1000);
  return Math.max(0, phase.plannedMinutes * 60 - elapsed);
}

/** On resume, moves the start forward so the paused time is not counted. */
export function resumePhase(phase: FocusPhase, now: Date): FocusPhase {
  if (!phase.pausedAt) return phase;
  const pausedMs = now.getTime() - phase.pausedAt.getTime();
  return {
    ...phase,
    phaseStartedAt: new Date(phase.phaseStartedAt.getTime() + pausedMs),
    pausedAt: null,
  };
}

export function formatClock(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
