import { eq } from "drizzle-orm";

import { db } from "@/db";
import { userProfiles } from "@/db/schema";
import type { FocusLengths } from "@/lib/focus/lengths";

export type Profile = typeof userProfiles.$inferSelect;
export type NewProfile = Pick<Profile, "role" | "timezone">;

async function findProfile(userId: string): Promise<Profile | undefined> {
  const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId));
  return profile;
}

/**
 * Returns the user's profile and creates it on first use. `initial` is ignored when a profile
 * already exists, so it never overwrites a setting the user changed.
 *
 * Reading first keeps the common case to one O(log n) lookup with no write. If two requests both
 * find nothing, ON CONFLICT DO NOTHING lets one insert win, and both read that row back.
 */
export async function getOrCreateProfile(userId: string, initial: NewProfile): Promise<Profile> {
  const existing = await findProfile(userId);
  if (existing) return existing;

  await db
    .insert(userProfiles)
    .values({ userId, role: initial.role, timezone: initial.timezone })
    .onConflictDoNothing({ target: userProfiles.userId });

  const created = await findProfile(userId);
  if (!created) throw new Error("The user was deleted while their profile was being created.");
  return created;
}

/** For telling a time to someone who is not signed in. "UTC" before their first sign-in. */
export async function getTimezone(userId: string): Promise<string> {
  return (await findProfile(userId))?.timezone ?? "UTC";
}

/** One O(log n) update. Deadlines and events are stored without it, so nothing else changes. */
export async function updateTimezone(userId: string, timezone: string): Promise<void> {
  await db.update(userProfiles).set({ timezone }).where(eq(userProfiles.userId, userId));
}

/** One O(log n) update. Sessions keep the lengths that they started with. */
export async function updateFocusLengths(userId: string, lengths: FocusLengths): Promise<void> {
  await db
    .update(userProfiles)
    .set({
      focusWorkMinutes: lengths.plannedWorkMinutes,
      focusBreakMinutes: lengths.plannedBreakMinutes,
      focusLongBreakMinutes: lengths.plannedLongBreakMinutes,
    })
    .where(eq(userProfiles.userId, userId));
}
