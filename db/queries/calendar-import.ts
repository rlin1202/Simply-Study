import { and, asc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { lockForUser, type Transaction } from "@/db/locks";
import { calendarEvents, calendarSources, tasks } from "@/db/schema";
import { groupChanges, isSelected, type IcsSelection } from "@/lib/ics/changes";
import { movedKey } from "@/lib/calendar/repeat";
import { compareIcsEvents, type ExistingIcsEvent } from "@/lib/ics/compare";
import { movedTaskDue } from "@/lib/ics/linked-task";
import type { EventTiming, IcsEvent, ParsedIcsFile } from "@/lib/ics/types";

export type UploadedCalendar = Pick<
  typeof calendarSources.$inferSelect,
  "id" | "name" | "colorToken" | "isVisible"
>;

/** The calendars that came from .ics files, by name. */
export async function listUploadedCalendars(userId: string): Promise<UploadedCalendar[]> {
  return db
    .select({
      id: calendarSources.id,
      name: calendarSources.name,
      colorToken: calendarSources.colorToken,
      isVisible: calendarSources.isVisible,
    })
    .from(calendarSources)
    .where(and(eq(calendarSources.userId, userId), eq(calendarSources.kind, "ics_upload")))
    .orderBy(asc(calendarSources.name), asc(calendarSources.id));
}

/**
 * Saves the events as a new calendar and returns its id. Null if the id is taken: by an earlier try
 * whose answer got lost, or by another student. A try that is still being saved is waited for.
 */
export async function importNewCalendar(
  userId: string,
  calendar: { id?: string; name: string; colorToken: string },
  events: IcsEvent[],
): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(calendarSources)
      .values({ ...calendar, userId, kind: "ics_upload" })
      .onConflictDoNothing({ target: calendarSources.id })
      .returning({ id: calendarSources.id });
    if (!created) return null;
    await saveEvents(tx, userId, created.id, events);
    return created.id;
  });
}

/**
 * What the calendar holds now, deleted events included, for `compareIcsEvents`. Null if the
 * user has no such uploaded calendar.
 */
export async function getImportedEvents(
  userId: string,
  calendarId: string,
): Promise<ExistingIcsEvent[] | null> {
  return db.transaction((tx) => readImportedEvents(tx, userId, calendarId));
}

/**
 * Applies the ticked changes from a newer version of the file. A linked task moves with its
 * event unless the user gave it another date. Returns false if the calendar is gone.
 *
 * The comparison runs again here, because the preview may be old by now. The lock makes two
 * uploads wait for each other, so each compares with what the other one saved.
 */
export async function updateCalendar(
  userId: string,
  calendarId: string,
  file: Pick<ParsedIcsFile, "events" | "unreadableUids">,
  selection: IcsSelection,
  now = new Date(),
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockForUser(tx, "calendar", userId);
    const existing = await readImportedEvents(tx, userId, calendarId);
    if (!existing) return false;

    const changes = groupChanges(compareIcsEvents(existing, file, now)).filter((change) =>
      isSelected(change, selection),
    );
    const saved = changes.flatMap((change) => change.saved);
    const removedIds = changes.flatMap((change) => change.removed.map(({ id }) => id));

    // Really deleted, unlike in `deleteEvent`: if the school adds one back, it should show up.
    // Its task stays, and the foreign key clears the link.
    if (removedIds.length > 0) {
      // Deleting a series also deletes its changed occurrences. Unlink them first, because the
      // file can still have one. Those that it no longer has are in the list themselves.
      await tx
        .update(calendarEvents)
        .set({ masterEventId: null })
        .where(
          and(eq(calendarEvents.userId, userId), inArray(calendarEvents.masterEventId, removedIds)),
        );
      await tx
        .delete(calendarEvents)
        .where(and(eq(calendarEvents.userId, userId), inArray(calendarEvents.id, removedIds)));
    }
    await saveEvents(
      tx,
      userId,
      calendarId,
      saved.map(({ after }) => after),
    );
    for (const { before, after } of saved) {
      if (before) await moveDeletedDates(tx, userId, before, after, existing, file.events);
    }
    await moveLinkedTasks(
      tx,
      userId,
      saved.flatMap(({ before, after }) => (before ? [{ id: before.id, before, after }] : [])),
    );
    return true;
  });
}

/**
 * A date that the student deleted is remembered by its time. When the file moves the whole series to
 * another hour, the date has to move along, or the class would be back on that day.
 */
async function moveDeletedDates(
  tx: Transaction,
  userId: string,
  before: ExistingIcsEvent,
  after: IcsEvent,
  existing: ExistingIcsEvent[],
  inFile: IcsEvent[],
) {
  if (before.rrule === null || after.rrule === null) return;
  const [old, next] = [
    { ...before, rrule: before.rrule },
    { ...after, rrule: after.rrule },
  ];
  const datesOf = <T extends IcsEvent>(events: T[]) =>
    events.filter(({ icsUid, recurrenceId }) => icsUid === before.icsUid && recurrenceId !== "");
  const taken = new Set([...datesOf(existing), ...datesOf(inFile)].map((date) => date.recurrenceId));
  for (const { id, deletedAt, recurrenceId } of datesOf(existing)) {
    if (!deletedAt) continue;
    const key = movedKey(old, next, recurrenceId);
    if (key === null || taken.has(key)) continue;
    taken.add(key);
    await tx
      .update(calendarEvents)
      .set({ recurrenceId: key })
      .where(and(eq(calendarEvents.userId, userId), eq(calendarEvents.id, id)));
  }
}

/** Shows or hides a calendar. Returns false if the user has no such uploaded calendar. */
export async function setCalendarVisible(
  userId: string,
  calendarId: string,
  isVisible: boolean,
): Promise<boolean> {
  const result = await db
    .update(calendarSources)
    .set({ isVisible })
    .where(ownUpload(userId, calendarId));
  return result.rowCount === 1;
}

/** Changes the name and the color. Returns false if the user has no such uploaded calendar. */
export async function editCalendar(
  userId: string,
  calendarId: string,
  { name, colorToken }: Partial<Pick<UploadedCalendar, "name" | "colorToken">>,
): Promise<boolean> {
  const result = await db
    .update(calendarSources)
    // The id changes nothing, but an update without any column is an error.
    .set({ id: calendarId, name, colorToken })
    .where(ownUpload(userId, calendarId));
  return result.rowCount === 1;
}

/** Deletes a calendar with its events. Tasks made from them stay. */
export async function deleteCalendar(userId: string, calendarId: string): Promise<boolean> {
  const result = await db.delete(calendarSources).where(ownUpload(userId, calendarId));
  return result.rowCount === 1;
}

const ownUpload = (userId: string, calendarId: string) =>
  and(
    eq(calendarSources.userId, userId),
    eq(calendarSources.id, calendarId),
    eq(calendarSources.kind, "ics_upload"),
  );

async function readImportedEvents(
  tx: Transaction,
  userId: string,
  calendarId: string,
): Promise<ExistingIcsEvent[] | null> {
  const [calendar] = await tx
    .select({ id: calendarSources.id })
    .from(calendarSources)
    .where(ownUpload(userId, calendarId));
  if (!calendar) return null;

  const rows = await tx
    .select()
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.userId, userId),
        eq(calendarEvents.calendarSourceId, calendarId),
        isNotNull(calendarEvents.icsUid),
      ),
    );
  // The query rules out a missing UID, and a CHECK in the database rules out a mixed timing.
  return rows as ExistingIcsEvent[];
}

// Postgres accepts at most 65,535 parameters in one statement, and a row needs under 20.
const ROWS_PER_INSERT = 1_000;

async function saveEvents(tx: Transaction, userId: string, calendarId: string, events: IcsEvent[]) {
  await upsertEvents(
    tx,
    events.map((event) => toRow(userId, calendarId, event)),
  );
  await linkOccurrences(tx, userId, calendarId);
}

/**
 * Points every changed occurrence to its series, in one statement. It covers the whole calendar,
 * because a file can bring the series of an occurrence that was saved earlier without one.
 */
async function linkOccurrences(tx: Transaction, userId: string, calendarId: string) {
  const series = alias(calendarEvents, "series");
  await tx
    .update(calendarEvents)
    .set({ masterEventId: sql`${series.id}` })
    .from(series)
    .where(
      and(
        eq(calendarEvents.userId, userId),
        eq(calendarEvents.calendarSourceId, calendarId),
        ne(calendarEvents.recurrenceId, ""),
        eq(series.userId, userId),
        eq(series.calendarSourceId, calendarId),
        eq(series.recurrenceId, ""),
        eq(series.icsUid, calendarEvents.icsUid),
        sql`${calendarEvents.masterEventId} IS DISTINCT FROM ${series.id}`,
      ),
    );
}

type NewEvent = typeof calendarEvents.$inferInsert;

/** Lists the columns, so extra fields on the event can never reach the database. */
const toRow = (userId: string, calendarSourceId: string, event: IcsEvent): NewEvent => ({
  userId,
  calendarSourceId,
  icsUid: event.icsUid,
  recurrenceId: event.recurrenceId,
  title: event.title,
  description: event.description,
  url: event.url,
  isAllDay: event.isAllDay,
  startDate: event.startDate,
  endDate: event.endDate,
  startsAt: event.startsAt,
  endsAt: event.endsAt,
  timezone: event.timezone,
  rrule: event.rrule,
  rruleUntilAt: event.rruleUntilAt,
  exdates: event.exdates,
});

/**
 * Inserts events, or updates the ones that are already there, with one statement per 1,000 rows
 * instead of one per event. An update also brings back an event that the user had deleted.
 */
async function upsertEvents(tx: Transaction, rows: NewEvent[]) {
  for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
    await tx
      .insert(calendarEvents)
      .values(rows.slice(i, i + ROWS_PER_INSERT))
      .onConflictDoUpdate({
        // The unique index of an imported event. It starts with user_id, so a row of another
        // user can never be the one that is updated.
        target: [
          calendarEvents.userId,
          calendarEvents.calendarSourceId,
          calendarEvents.icsUid,
          calendarEvents.recurrenceId,
        ],
        targetWhere: isNotNull(calendarEvents.icsUid),
        set: {
          title: sql`excluded.title`,
          description: sql`excluded.description`,
          url: sql`excluded.url`,
          isAllDay: sql`excluded.is_all_day`,
          startDate: sql`excluded.start_date`,
          endDate: sql`excluded.end_date`,
          startsAt: sql`excluded.starts_at`,
          endsAt: sql`excluded.ends_at`,
          timezone: sql`excluded.timezone`,
          rrule: sql`excluded.rrule`,
          rruleUntilAt: sql`excluded.rrule_until_at`,
          exdates: sql`excluded.exdates`,
          deletedAt: null,
        },
      });
  }
}

/** Moves the tasks made from these events along with them, unless the user gave a task another date. */
export async function moveLinkedTasks(
  tx: Transaction,
  userId: string,
  moves: { id: string; before: EventTiming; after: EventTiming }[],
) {
  if (moves.length === 0) return;
  const byEvent = new Map(moves.map((move) => [move.id, move]));

  // The row lock keeps an edit in another tab from being overwritten.
  const linked = await tx
    .select({
      id: tasks.id,
      sourceEventId: tasks.sourceEventId,
      dueDate: tasks.dueDate,
      dueAt: tasks.dueAt,
    })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), inArray(tasks.sourceEventId, [...byEvent.keys()])))
    .for("update");
  for (const { id, sourceEventId, ...due } of linked) {
    const move = sourceEventId && byEvent.get(sourceEventId);
    const moved = move && movedTaskDue(due, move.before, move.after);
    if (!moved) continue;
    await tx
      .update(tasks)
      .set(moved)
      .where(and(eq(tasks.userId, userId), eq(tasks.id, id)));
  }
}
