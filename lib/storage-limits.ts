/**
 * The most rows one user can create of each kind. Everyone shares one 500 MB database, so these
 * stop one account from filling it, and are far above what a student needs.
 */
export const MAX_PER_USER = {
  tasks: 5_000,
  tags: 100,
  notes: 1_000,
  /** Low, because all of them are links above the notes. */
  "note folders": 50,
  "journal entries": 2_000,
  calendars: 20,
  /** Those made in the app, and dates that were deleted from an imported series. A file has its own limit. */
  events: 5_000,
  "planned times": 5_000,
  /** Low, because every page looks through all of them. */
  reminders: 200,
  "focus sessions": 10_000,
  decks: 100,
  flashcards: 5_000,
  quizzes: 200,
};

export type Limited = keyof typeof MAX_PER_USER;

const HINTS: Partial<Record<Limited, string>> = {
  tasks: "Delete some, archived ones included,",
  notes: "Delete some, archived ones included,",
  "focus sessions": "Delete some from the history",
};

export function fullMessage(kind: Limited): string {
  const limit = `You have reached the limit of ${MAX_PER_USER[kind].toLocaleString("en-US")} ${kind}.`;
  return `${limit} ${HINTS[kind] ?? "Delete some"} to make room.`;
}
