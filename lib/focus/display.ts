/** Turns timer values into what the Focus screen shows and what screen readers announce. */

import { truncate } from "@/lib/ics/text";

import { PHASES_PER_ROUND } from "./limits";
import { getPhaseTiming, isLongBreak, type FocusClock, type PhaseTiming } from "./timer";

const MINUTE = 60_000;
/** Notifications show about two lines. */
const MAX_TASK_TITLE = 80;

/** "24:59". Rounds up, so the display reaches 00:00 only when the time is really over. */
export function formatRemaining(remainingMs: number): string {
  const seconds = Math.ceil(remainingMs / 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
}

/** "42:10", and "1:02:10" from an hour on. Rounds down, because this much has passed. */
export function formatElapsed(elapsedMs: number): string {
  const seconds = Math.floor(elapsedMs / 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
  const rest = `${pad(minutes)}:${pad(seconds % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}

/** The number on the timer: what is left of a planned phase, and otherwise what has passed. */
export const formatTimer = ({ remainingMs, elapsedMs }: PhaseTiming): string =>
  remainingMs === null ? formatElapsed(elapsedMs) : formatRemaining(remainingMs);

/** How long a break after this much work can be, in minutes. Only a hint. */
export function breakHint(workedMs: number): number {
  const minutes = workedMs / MINUTE;
  if (minutes <= 25) return 5;
  if (minutes <= 50) return 8;
  return minutes <= 90 ? 10 : 15;
}

/** "48 min" or "2 h 3 min". Rounds down. */
export function durationText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** "Work", "Break" or "Long break". */
export function phaseName(session: FocusClock): string {
  if (session.currentPhase === "work") return "Work";
  return isLongBreak(session) ? "Long break" : "Break";
}

/**
 * What the browser's tab shows, such as "24 min left · Work". In minutes, because a browser may wake
 * a tab in the background only once a minute, and seconds would stand still there.
 */
export function tabTitle(session: FocusClock, now: Date): string {
  const { phase, remainingMs, elapsedMs } = getPhaseTiming(session, now);
  const isBreak = phase === "break";
  if (session.status === "paused") return `Paused · ${phaseName(session)}`;
  if (remainingMs === null) {
    const passed = Math.floor(elapsedMs / MINUTE);
    return isBreak ? `Break time · ${passed} min so far` : `${passed} min · Work`;
  }
  const minutes = Math.ceil(remainingMs / MINUTE);
  return isBreak ? `Break time · ${minutes} min` : `${minutes} min left · Work`;
}

/** The notification for the end of a phase. */
export function phaseEndText(
  session: FocusClock,
  taskTitle: string | null,
): { title: string; body: string } {
  const on = taskTitle ? ` on ${truncate(taskTitle, MAX_TASK_TITLE)}` : "";
  if (session.currentPhase === "break") {
    return { title: "Your break is over", body: `The next work phase${on} starts now.` };
  }
  const isLongNext =
    session.plannedLongBreakMinutes !== null &&
    (session.completedWorkPhases + 1) % PHASES_PER_ROUND === 0;
  return {
    title: isLongNext ? "Time for a long break" : "Time for a break",
    body: `You worked ${minutesText(session.plannedWorkMinutes ?? 0)}${on}.`,
  };
}

const minutesText = (minutes: number) => `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;

/** The last thing that happened to the timer, and how much time was left at that moment. */
export type TimerEvent = { label: string; remainingMs: number };

/**
 * What the polite live region says: the last event, then "5 minutes left" and "1 minute left".
 *
 * A screen reader speaks when this text changes, so it must stay the same between milestones. A
 * milestone counts only if it was passed after the event. Otherwise resuming with three minutes
 * left would announce five.
 */
export function announcement(event: TimerEvent, remainingMs: number): string {
  const passed = (mark: number) => remainingMs <= mark && event.remainingMs > mark;
  if (passed(MINUTE)) return "1 minute left";
  if (passed(5 * MINUTE)) return "5 minutes left";
  return event.label;
}
