const MINUTE = 60_000;
/** Each report is a request, so they come at most this often. */
export const REPORT_EVERY_MS = 5 * MINUTE;
/** After a failed one sooner, but not with every key that is pressed without a connection. */
export const RETRY_AFTER_MS = MINUTE;
/** Reading a page on paper takes a while, so a shorter silence says nothing. */
export const AWAY_AFTER_MS = 15 * MINUTE;
/** Whoever comes back to end the session may scroll first. Later than this they are at work again. */
const BACK_FOR_MS = 5 * MINUTE;

/**
 * Follows when something last happened on the page of a flowtime session. Times are in milliseconds.
 *
 * The press on "End session" is an activity too, and would hide that the student was away. So a long
 * silence is remembered for a few minutes, and isn't reported to the server during them. A reload
 * then finds the same silence.
 */
export function createActivityLog(start: number, report: () => Promise<unknown>) {
  let last = start;
  let reported = start;
  let silence: { from: number; to: number } | null = null;

  const isFresh = (now: number) => silence !== null && now - silence.to < BACK_FOR_MS;

  return {
    /** Something happened. */
    seen(now: number) {
      if (now - last > AWAY_AFTER_MS) silence = { from: last, to: now };
      last = now;
      if (isFresh(now) || now - reported < REPORT_EVERY_MS) return;
      reported = now;
      report().catch(() => (reported = now - REPORT_EVERY_MS + RETRY_AFTER_MS));
    },
    /** The server knows of an activity at `time`, from this page or from another tab or device. */
    noted(time: number) {
      last = Math.max(last, time);
      reported = Math.max(reported, time);
      if (silence && time > silence.from) silence.from = time;
      if (silence && silence.to - silence.from <= AWAY_AFTER_MS) silence = null;
    },
    /** The student was asked how long they worked, and went on without an answer. So it is still open. */
    wentOn(now: number) {
      if (!silence) return;
      silence.to = now;
      last = now;
    },
    /** Since when the student was away, if they have only just come back. Otherwise null. */
    awaySince(now: number): number | null {
      if (now - last > AWAY_AFTER_MS) return last;
      return silence && isFresh(now) ? silence.from : null;
    },
  };
}
