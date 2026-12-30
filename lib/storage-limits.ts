/**
 * The most rows one user can create of each kind. Everyone shares one 500 MB database, so these
 * stop one account from filling it, and are far above what a student needs.
 */
export const MAX_PER_USER = {
  tasks: 5_000,
  tags: 100,
  notes: 1_000,
  "journal entries": 2_000,
  calendars: 20,
  /** Those made in the app, and dates that were deleted from an imported series. A file has its own limit. */
  events: 5_000,
  "planned times": 5_000,
  /** Low, because every page looks through all of them. */
  reminders: 200,
};

export type Limited = keyof typeof MAX_PER_USER;

export function fullMessage(kind: Limited): string {
  const limit = `You have reached the limit of ${MAX_PER_USER[kind].toLocaleString("en-US")} ${kind}.`;
  const hint = kind === "tasks" ? "Delete some, archived ones included," : "Delete some";
  return `${limit} ${hint} to make room.`;
}
