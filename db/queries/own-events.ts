import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import type { Transaction } from "@/db/locks";
import { calendarEvents, calendarSources } from "@/db/schema";
import { versionOf } from "@/db/version";
import { toTiming, type EventWhen, type RefusedTiming } from "@/lib/calendar/event-time";
import type { EventTiming } from "@/lib/ics/types";

import { asTimed, isOwnEvent, timingColumns } from "./calendar";
import { moveLinkedTasks } from "./calendar-import";

/** Events that students add themselves. They are in the user's one `native` calendar. */

export type OwnEventTexts = { title: string; description: string | null; url: string | null };

export type OwnEvent = OwnEventTexts & {
  id: string;
  timing: EventTiming;
  /** Changes with everything the form can edit. `updateOwnEvent` compares it. */
  version: string;
};

/** Adds a one-time event and returns its id. */
export async function createOwnEvent(
  userId: string,
  texts: OwnEventTexts,
  timing: EventTiming,
): Promise<string> {
  return db.transaction(async (tx) => {
    const calendarSourceId = await ownCalendar(tx, userId);
    const [{ id }] = await tx
      .insert(calendarEvents)
      .values({ ...texts, ...timing, userId, calendarSourceId })
      .returning({ id: calendarEvents.id });
    return id;
  });
}

/** The event with its whole description, or null if the user made no such event. */
export async function getOwnEvent(
  userId: string,
  eventId: string,
  on: Transaction | typeof db = db,
): Promise<OwnEvent | null> {
  const query = on
    .select({
      title: calendarEvents.title,
      description: calendarEvents.description,
      url: calendarEvents.url,
      ...timingColumns,
    })
    .from(calendarEvents)
    .where(ownEventWith(userId, eventId));
  // In a transaction the event is about to be changed, so nobody else may change it first.
  const [row] = await (on === db ? query : query.for("update"));
  if (!row) return null;
  const { title, description, url, ...timing } = asTimed(row);
  const form = { title, description, url, timing: timing as EventTiming };
  return { id: eventId, ...form, version: versionOf(form) };
}

/**
 * Saves the edit form if the event is still as it was when the form loaded it. If the form's times
 * can't be used, nothing is saved and the reason is returned.
 *
 * A task made from the event moves along, unless the student gave it another date.
 */
export async function updateOwnEvent(
  userId: string,
  eventId: string,
  version: string,
  texts: OwnEventTexts,
  when: EventWhen,
  timeZone: string,
): Promise<"saved" | "missing" | "changed" | RefusedTiming> {
  return db.transaction(async (tx) => {
    const saved = await getOwnEvent(userId, eventId, tx);
    if (!saved) return "missing";
    if (saved.version !== version) return "changed";
    const result = toTiming(when, timeZone, saved.timing);
    if (!result.ok) return result;

    await tx
      .update(calendarEvents)
      .set({ ...texts, ...result.timing })
      .where(ownEventWith(userId, eventId));
    await moveLinkedTasks(tx, userId, [
      { id: eventId, before: saved.timing, after: result.timing },
    ]);
    return "saved";
  });
}

const ownEventWith = (userId: string, eventId: string) =>
  and(eq(calendarEvents.userId, userId), eq(calendarEvents.id, eventId), isOwnEvent);

/** Written without parameters, because Postgres matches it against the index's own text. */
const isNativeIndexPredicate = sql`kind = 'native'`;

/**
 * The id of the calendar for the user's own events, which is made with the first one. The unique
 * index lets one of two requests at once win. The other waits for it, inserts nothing and reads the
 * winner's row, which its next statement can see.
 */
async function ownCalendar(tx: Transaction, userId: string): Promise<string> {
  const isOwnCalendar = and(eq(calendarSources.userId, userId), eq(calendarSources.kind, "native"));
  const find = () => tx.select({ id: calendarSources.id }).from(calendarSources).where(isOwnCalendar);

  const [existing] = await find();
  if (existing) return existing.id;
  await tx
    .insert(calendarSources)
    .values({ userId, name: "My events", kind: "native", colorToken: "success", isDefault: true })
    .onConflictDoNothing({ target: calendarSources.userId, where: isNativeIndexPredicate });
  const [created] = await find();
  return created.id;
}
