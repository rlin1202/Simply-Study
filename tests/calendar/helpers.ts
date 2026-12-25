import { db } from "@/db";
import { calendarEvents, calendarSources } from "@/db/schema";

import { parseOk, vcalendar } from "../ics/helpers";

/** Adds an uploaded calendar with the events of an .ics file, directly in the database. */
export async function insertCalendar(
  userId: string,
  events: string[],
  source: Partial<typeof calendarSources.$inferInsert> = {},
): Promise<{ calendarId: string; idOf: (uid: string, recurrenceId?: string) => string }> {
  const [{ id: calendarId }] = await db
    .insert(calendarSources)
    .values({ name: "Canvas", kind: "ics_upload", colorToken: "info", ...source, userId })
    .returning({ id: calendarSources.id });

  const ids = new Map<string, string>();
  // Series come first in the list, so their ids are known before their changed occurrences.
  for (const event of parseOk(vcalendar(...events)).events) {
    const masterEventId = event.recurrenceId ? ids.get(`${event.icsUid}|`) : null;
    const [{ id }] = await db
      .insert(calendarEvents)
      .values({ ...event, userId, calendarSourceId: calendarId, masterEventId })
      .returning({ id: calendarEvents.id });
    ids.set(`${event.icsUid}|${event.recurrenceId}`, id);
  }
  return {
    calendarId,
    idOf: (uid, recurrenceId = "") => {
      const id = ids.get(`${uid}|${recurrenceId}`);
      if (!id) throw new Error(`No event ${uid}`);
      return id;
    },
  };
}
