"use server";

import { refresh } from "next/cache";

import { updateFocusLengths, updateTimezone } from "@/db/queries/profiles";
import { setMorningEmail } from "@/db/queries/reminders";
import { requireProfile } from "@/lib/auth/session";
import { readTimezone } from "@/lib/auth/timezone";
import { lengthsSchema } from "@/lib/focus/input";
import type { FocusLengths } from "@/lib/focus/lengths";

export type PreferenceResult = { ok: true } | { ok: false; error: string };

/** The user comes from the session, and the argument is unknown until it is checked. */
export async function updateTimezoneAction(value: unknown): Promise<PreferenceResult> {
  // Also creates the profile if there is none yet, so the update always has a row to change.
  const { userId } = await requireProfile();
  const timezone = readTimezone(value);
  if (!timezone) return { ok: false, error: "Choose a timezone from the list." };

  await updateTimezone(userId, timezone);
  refresh();
  return { ok: true };
}

export async function setMorningEmailAction(isOn: unknown): Promise<PreferenceResult> {
  const { userId } = await requireProfile();
  if (typeof isOn !== "boolean") return { ok: false, error: "Choose on or off." };

  await setMorningEmail(userId, isOn);
  refresh();
  return { ok: true };
}

/** `input` has only the lengths that were changed. Returns all of them as they are now. */
export async function setFocusLengthsAction(
  input: unknown,
): Promise<{ ok: true; lengths: FocusLengths } | { ok: false; error: string }> {
  const { userId } = await requireProfile();
  const lengths = lengthsSchema.partial().safeParse(input);
  if (!lengths.success) return { ok: false, error: "Check the lengths and try again." };

  const saved = await updateFocusLengths(userId, lengths.data);
  refresh();
  return { ok: true, lengths: saved };
}
