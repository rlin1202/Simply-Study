"use server";

import { z } from "zod";

import { turnOffMorningEmail } from "@/db/queries/reminders";

/**
 * Works without signing in, and finds the student by the token from the email. This is the only
 * exception to the rule that the user comes from the session, so it does nothing but turn the
 * email off.
 */
export async function turnOffMorningEmailAction(token: unknown): Promise<{ ok: boolean }> {
  const parsed = z.uuid().safeParse(token);
  return { ok: parsed.success && (await turnOffMorningEmail(parsed.data)) };
}
