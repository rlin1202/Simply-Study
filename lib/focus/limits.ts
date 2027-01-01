/** Limits that the form shows and the server checks. The minutes match the database's CHECKs. */

export const MINUTE_RANGES = {
  work: { min: 5, max: 90 },
  break: { min: 1, max: 30 },
  longBreak: { min: 5, max: 60 },
} as const;

/** A long break comes after this many work phases. */
export const PHASES_PER_ROUND = 4;

/** What the history shows of one week, about 28 a day. */
export const MAX_WEEK_SESSIONS = 200;

export const MAX_NOTE_LENGTH = 2_000;
export const MAX_SCRATCHPAD_LENGTH = 100_000;

export function isValidMinutes(value: number, phase: keyof typeof MINUTE_RANGES): boolean {
  const { min, max } = MINUTE_RANGES[phase];
  return Number.isInteger(value) && value >= min && value <= max;
}
