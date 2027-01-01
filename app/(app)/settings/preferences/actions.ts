"use server";

import { refresh } from "next/cache";

import { updateFocusLengths, updateTimezone } from "@/db/queries/profiles";
import { setMorningEmail } from "@/db/queries/reminders";
import { requireProfile } from "@/lib/auth/session";
import { readTimezone } from "@/lib/auth/timezone";
import { lengthsSchema } from "@/lib/focus/input";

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

export async function setFocusLengthsAction(input: unknown): Promise<PreferenceResult> {
  const { userId } = await requireProfile();
  const lengths = lengthsSchema.safeParse(input);
  if (!lengths.success) return { ok: false, error: "Check the lengths and try again." };

  await updateFocusLengths(userId, lengths.data);
  refresh();
  return { ok: true };
}
