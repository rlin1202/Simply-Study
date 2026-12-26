import { formatTime } from "@/lib/calendar/agenda";
import { getPhaseTiming, type FocusClock } from "@/lib/focus/timer";

const MINUTE = 60_000;

/**
 * Says how an active session is going. It names the time a phase ends instead of counting down,
 * so the text stays right without a timer in the browser.
 */
export function describeSession(
  session: FocusClock,
  now: Date,
  timeZone: string,
): { heading: string; detail: string } {
  const { phase, remainingMs, isComplete } = getPhaseTiming(session, now);
  const isPaused = session.status === "paused";
  const name = phase === "work" ? "Work" : "Break";
  const heading = isPaused ? "Focus session paused" : "Focus session running";

  if (isComplete) return { heading, detail: `${name} time is over` };
  if (remainingMs === null) return { heading, detail: `${name} phase` };
  if (!isPaused) {
    const endsAt = new Date(now.getTime() + remainingMs);
    return { heading, detail: `${name} until ${formatTime(endsAt, timeZone)}` };
  }
  const minutes = Math.ceil(remainingMs / MINUTE);
  return { heading, detail: `${name}, ${minutes} ${minutes === 1 ? "minute" : "minutes"} left` };
}
