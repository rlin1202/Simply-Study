"use server";

import { refresh } from "next/cache";

import { updateTimezone } from "@/db/queries/profiles";
import { requireProfile } from "@/lib/auth/session";
import { readTimezone } from "@/lib/auth/timezone";

export type TimezoneActionResult = { ok: true } | { ok: false; error: string };

/** The user comes from the session, and the argument is unknown until it is checked. */
export async function updateTimezoneAction(value: unknown): Promise<TimezoneActionResult> {
  // Also creates the profile if there is none yet, so the update always has a row to change.
  const { userId } = await requireProfile();
  const timezone = readTimezone(value);
  if (!timezone) return { ok: false, error: "Choose a timezone from the list." };

  await updateTimezone(userId, timezone);
  refresh();
  return { ok: true };
}
