import { cache } from "react";

import { listReminders } from "@/db/queries/own-reminders";
import { requireProfile } from "@/lib/auth/session";

/** The layout and the page both show them. `cache` makes them share one load. */
export const loadReminders = cache(async () => {
  const { userId, timezone } = await requireProfile();
  const now = new Date();
  return { reminders: await listReminders(userId, now), now, timeZone: timezone };
});
