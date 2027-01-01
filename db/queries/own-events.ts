import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { lockForUser, type Transaction } from "@/db/locks";
import { calendarEvents, calendarSources } from "@/db/schema";
import { versionOf } from "@/db/version";
import { toTiming, type EventWhen, type RefusedTiming } from "@/lib/calendar/event-time";
import type { Occurrence, Series } from "@/lib/calendar/occurrences";
import {
  findOccurrence,
  NO_REPEAT,
  toRepeat,
  toRule,
  type RefusedRepeat,
  type Repeat,
} from "@/lib/calendar/repeat";
import type { EventTiming } from "@/lib/ics/types";

import { asTimed, isOwnEvent } from "./calendar";
import { withLinkedTasks } from "./linked-tasks";
import { isFull } from "./storage";

/** Events that students add themselves. They are in the user's one `native` calendar. */

export type OwnEventTexts = { title: string; description: string | null; url: string | null };

export type OwnEvent = OwnEventTexts & {
  id: string;
  /** For a series, its first date. */
  timing: EventTiming;
  /** Null for a single date of a series. */
  repeat: Repeat | null;
  /** How many dates of the series were changed or deleted on their own. */
  changedDates: number;
  /** Changes with everything the form can edit. `updateOwnEvent` compares it. */
  version: string;
};

export type SavedEvent = "saved" | "missing" | "changed" | "full" | RefusedTiming | RefusedRepeat;

/** Adds an event and returns its id. */
export async function createOwnEvent(
  userId: string,
  texts: OwnEventTexts,
  timing: EventTiming,
  rule: { rrule: string | null; rruleUntilAt: Date | null } = { rrule: null, rruleUntilAt: null },
): Promise<string> {
  return db.transaction(async (tx) => {
    const calendarSourceId = await ownCalendar(tx, userId);
    const { rrule, rruleUntilAt } = rule;
    const [{ id }] = await tx
      .insert(calendarEvents)
      .values({ ...texts, ...timing, rrule, rruleUntilAt, userId, calendarSourceId })
      .returning({ id: calendarEvents.id });
    return id;
  });
}

/**
 * The event with its whole description, or null if the user made no such event. With `occurrence`,
 * it is that one date of the series as long as nobody changed or deleted it.
 */
export async function getOwnEvent(
  userId: string,
  eventId: string,
  occurrence = "",
): Promise<OwnEvent | null> {
  const row = await readEvent(db, userId, eventId);
  if (!row) return null;
  if (occurrence) {
    const found = await findOpenOccurrence(db, userId, row, occurrence);
    return found && { ...formOf(row), timing: found.timing, repeat: null };
  }
  const dates = await changedDatesOf(db, userId, row);
  return { ...formOf(row, dates), changedDates: dates.length };
}

/**
 * Saves the edit form if the event is still as it was when the form loaded it. If the form's times
 * can't be used, nothing is saved and the reason is returned.
 *
 * Dates of a series that were changed on their own stay changed while the series still has them.
 * With new times or another rule, those it no longer has are removed.
 *
 * A task made from the event or one of its dates moves along, unless the student gave it another date.
 */
export async function updateOwnEvent(
  userId: string,
  eventId: string,
  version: string,
  texts: OwnEventTexts,
  when: EventWhen,
  repeat: Repeat,
  timeZone: string,
): Promise<SavedEvent> {
  return db.transaction(async (tx) => {
    await lockForUser(tx, "calendar", userId);
    const row = await readEvent(tx, userId, eventId);
    if (!row) return "missing";
    if (formOf(row, await changedDatesOf(tx, userId, row)).version !== version) return "changed";
    const result = toTiming(when, timeZone, timingOf(row));
    if (!result.ok) return result;
    // A changed date belongs to a series and can't start one of its own.
    const rule = toRule(row.masterEventId === null ? repeat : NO_REPEAT, result.timing);
    if (!rule.ok) return rule;

    const { rrule, rruleUntilAt } = rule;
    await withLinkedTasks(tx, userId, { eventId: row.masterEventId ?? eventId }, async () => {
      await tx
        .update(calendarEvents)
        .set({ ...texts, ...result.timing, rrule, rruleUntilAt })
        .where(ownEventWith(userId, eventId));
      if (row.rrule !== null) {
        const series = rrule === null ? null : { ...result.timing, rrule, rruleUntilAt, exdates: [] };
        await removeLostDates(tx, userId, eventId, series);
      }
    });
    return "saved";
  });
}

/**
 * Saves the form of one date. From then on, that date is an event of its own within the series. A task
 * made from it moves along, unless the student gave it another date.
 */
export async function updateOwnOccurrence(
  userId: string,
  seriesId: string,
  occurrence: string,
  version: string,
  texts: OwnEventTexts,
  when: EventWhen,
  timeZone: string,
): Promise<SavedEvent> {
  return db.transaction(async (tx) => {
    await lockForUser(tx, "calendar", userId);
    const row = await readEvent(tx, userId, seriesId);
    if (!row) return "missing";
    if (formOf(row).version !== version) return "changed";
    const found = await findOpenOccurrence(tx, userId, row, occurrence);
    // The version of the series is still right, so another tab changed just this date.
    if (!found) return "changed";
    const result = toTiming(when, timeZone, found.timing);
    if (!result.ok) return result;
    if (await isFull(userId, "events", tx)) return "full";
    const date = {
      ...texts,
      ...result.timing,
      userId,
      calendarSourceId: row.calendarSourceId,
      masterEventId: seriesId,
      recurrenceId: occurrence,
    };
    await withLinkedTasks(tx, userId, { eventId: seriesId }, () => tx.insert(calendarEvents).values(date));
    return "saved";
  });
}

type Row = typeof calendarEvents.$inferSelect;
const timingOf = (row: Row) => {
  const { isAllDay, startDate, endDate, startsAt, endsAt, timezone } = row;
  return asTimed({ isAllDay, startDate, endDate, startsAt, endsAt, timezone }) as EventTiming;
};

async function readEvent(
  on: Transaction | typeof db,
  userId: string,
  eventId: string,
): Promise<Row | null> {
  const query = on
    .select()
    .from(calendarEvents)
    .where(and(ownEventWith(userId, eventId), isNull(calendarEvents.deletedAt)));
  // In a transaction the event is about to be changed, so nobody else may change it first.
  const [row] = await (on === db ? query : query.for("update"));
  return row ?? null;
}

/**
 * With `dates`, the version also changes when another date of the series is changed on its own. New
 * times for the whole series can remove those dates, so the student has to know about all of them.
 */
function formOf(row: Row, dates: string[] = []): OwnEvent {
  const { id, title, description, url, rrule } = row;
  const form = { title, description, url, timing: timingOf(row) };
  const repeat = row.masterEventId === null ? toRepeat(rrule) : null;
  return { id, ...form, repeat, changedDates: 0, version: versionOf({ ...form, rrule, dates }) };
}

/** The dates of a series that were changed or deleted on their own. */
const datesOf = (userId: string, seriesId: string) =>
  and(eq(calendarEvents.userId, userId), eq(calendarEvents.masterEventId, seriesId));

/** Which dates of the series were changed or deleted on their own. Empty for a one-time event. */
async function changedDatesOf(on: Transaction | typeof db, userId: string, row: Row): Promise<string[]> {
  if (row.rrule === null) return [];
  const dates = await on
    .select({ key: calendarEvents.recurrenceId })
    .from(calendarEvents)
    .where(datesOf(userId, row.id))
    .orderBy(calendarEvents.recurrenceId);
  return dates.map(({ key }) => key);
}

/** One date of a series, unless it was already changed or deleted on its own. */
async function findOpenOccurrence(
  on: Transaction | typeof db,
  userId: string,
  row: Row,
  occurrence: string,
): Promise<Occurrence | null> {
  if (row.rrule === null) return null;
  const { rrule, rruleUntilAt, exdates } = row;
  const found = findOccurrence({ ...timingOf(row), rrule, rruleUntilAt, exdates, endsOnClock: true }, occurrence);
  if (!found) return null;
  const replaced = await on.$count(
    calendarEvents,
    and(datesOf(userId, row.id), eq(calendarEvents.recurrenceId, occurrence)),
  );
  return replaced > 0 ? null : found;
}

/** O(changed dates), each of which is looked up on its own day. */
async function removeLostDates(
  tx: Transaction,
  userId: string,
  seriesId: string,
  series: Series | null,
) {
  const dates = await tx
    .select({ id: calendarEvents.id, key: calendarEvents.recurrenceId })
    .from(calendarEvents)
    .where(datesOf(userId, seriesId));
  const lost = dates.filter(({ key }) => !series || !findOccurrence(series, key)).map(({ id }) => id);
  if (lost.length === 0) return;
  await tx
    .delete(calendarEvents)
    .where(and(eq(calendarEvents.userId, userId), inArray(calendarEvents.id, lost)));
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
