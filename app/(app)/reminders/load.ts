import { cache } from "react";

import { listReminders } from "@/db/queries/own-reminders";
import { requireProfile } from "@/lib/auth/session";

/** The layout and the page both show them. `cache` makes them share one load. */
export const loadReminders = cache(async () => {
  const { userId, timezone } = await requireProfile();
  const loadedAt = new Date();
  return { loaded: { reminders: await listReminders(userId, loadedAt), loadedAt }, timeZone: timezone };
});
