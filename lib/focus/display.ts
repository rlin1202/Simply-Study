/** Turns timer values into what the Focus screen shows and what screen readers announce. */

const MINUTE = 60_000;

/** "24:59". Rounds up, so the display reaches 00:00 only when the time is really over. */
export function formatRemaining(remainingMs: number): string {
  const seconds = Math.ceil(remainingMs / 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
}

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
