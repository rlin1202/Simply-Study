import type { ActiveFocusSession } from "@/db/queries/focus";

import { alertSettings } from "./alert-settings";
import { canChime, playChime } from "./chime";
import { phaseEndText } from "./display";
import { mayNotify, notify } from "./notification";
import { getPhaseTiming } from "./timer";

/** After that it is too late to be useful, for example when a laptop is opened in the evening. */
export const TOO_LATE_MS = 2 * 60_000;

/** Tells the student that the phase is over. Nothing here may stop the timer, so nothing throws. */
export function alertPhaseEnd(session: ActiveFocusSession, taskTitle: string | null, now: Date) {
  const { elapsedMs, plannedMs } = getPhaseTiming(session, now);
  const lateMs = plannedMs === null ? 0 : elapsedMs - plannedMs;
  if (lateMs > TOO_LATE_MS) return;

  const { chime, notification } = alertSettings();
  const phase = `${session.id}:${session.phaseStartedAt?.getTime()}`;
  const withSound = chime && canChime();
  if (withSound) {
    void once(`focus-chime:${phase}`, () =>
      playChime(session.currentPhase === "break" ? "work" : "break"),
    );
  }
  // Someone who is looking at the page sees it there.
  if (notification && mayNotify() && !document.hasFocus()) {
    const text = phaseEndText(session, taskTitle);
    // Silent, or the device would add its own sound to the chime.
    void once(`focus-notification:${phase}`, () => notify(text, withSound));
  }
}

/**
 * Runs `work` in one tab only. The first tab takes a lock named after the phase and keeps it until
 * it is too late for the others. A note in localStorage would not do, because two tabs can read it
 * at the same moment.
 */
async function once(name: string, work: () => Promise<void>): Promise<void> {
  const quietly = () => work().catch(() => {});
  // Missing on pages without https.
  if (!navigator.locks) return quietly();
  await navigator.locks
    .request(name, { ifAvailable: true }, async (lock) => {
      if (!lock) return;
      await quietly();
      await new Promise((resolve) => setTimeout(resolve, TOO_LATE_MS));
    })
    .catch(() => {});
}
