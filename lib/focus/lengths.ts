import type { Profile } from "@/db/queries/profiles";

/** How long the phases of a session are. The form, the session and the preferences share it. */
export type FocusLengths = {
  plannedWorkMinutes: number;
  plannedBreakMinutes: number;
  /** Null for no long breaks. */
  plannedLongBreakMinutes: number | null;
};

/** Only the lengths that differ from those that a form began with. */
export const changedLengths = (from: FocusLengths, to: FocusLengths): Partial<FocusLengths> =>
  Object.fromEntries(Object.entries(to).filter(([name, value]) => from[name as keyof FocusLengths] !== value));

/** What the student's sessions start with. */
export const defaultLengths = (
  profile: Pick<Profile, "focusWorkMinutes" | "focusBreakMinutes" | "focusLongBreakMinutes">,
): FocusLengths => ({
  plannedWorkMinutes: profile.focusWorkMinutes,
  plannedBreakMinutes: profile.focusBreakMinutes,
  plannedLongBreakMinutes: profile.focusLongBreakMinutes,
});
