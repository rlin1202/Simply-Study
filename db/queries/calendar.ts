import { and, asc, eq, gt, gte, isNotNull, isNull, lt, lte, ne, not, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { lockForUser } from "@/db/locks";
import { calendarEvents, calendarSources, tasks } from "@/db/schema";
import { toDayNumber, toWallTime } from "@/lib/calendar/days";
import type { DayRange, MonthEvent } from "@/lib/calendar/month";
import { MAX_LOOKBACK_DAYS } from "@/lib/calendar/occurrences";
import { findOccurrence } from "@/lib/calendar/repeat";
import { dueFromEvent } from "@/lib/ics/linked-task";
import { truncate } from "@/lib/ics/text";
import { TimeZones } from "@/lib/ics/time";
import type { EventTiming } from "@/lib/ics/types";
import { splitAtAddresses } from "@/lib/rich-text/inline";
import { LIMITS } from "@/lib/tasks/limits";

import { isFull } from "./storage";
import { insertTask, type Task } from "./tasks";

type EventRow = typeof calendarEvents.$inferSelect;

export type CalendarMonthEvent = MonthEvent &
  Pick<EventRow, "title" | "description" | "url"> & {
    calendarName: string;
    colorToken: string;
    /** Whether "Add to tasks" may be offered. Version 1 leaves out everything that repeats. */
    canBecomeTask: boolean;
    /** The series that this is, or that it is a changed date of. Null for a one-time event. */
    seriesId: string | null;
    /** Made in the app, so it can be edited. Imported events are read-only. */
    isOwn: boolean;
    /** A task made from this event, if the event is still shown. See `listMonthEvents`. */
    linkedTask: { id: string; isArchived: boolean } | null;
  };

export type CalendarTask = Pick<Task, "id" | "title" | "status" | "dueDate" | "dueAt">;

// The agenda shows the start of a long description. The task made from an event gets all of it.
const DESCRIPTION_PREVIEW_LENGTH = 1_000;

const MAX_ROWS = 10_000;

/**
 * The events that can touch these days, without the hidden ones. `range` is in the user's time
 * zone. The result may include events just outside it, which `placeEvents` drops.
 *
 * An imported event is hidden only while a task made from it is on the board with the same deadline.
 * Once the student gives the task another date, the event shows the original one again. An event made
 * in the app is never hidden: it has an end, which a task doesn't, and could no longer be edited.
 */
export async function listMonthEvents(
  userId: string,
  range: DayRange,
  timeZone: string,
): Promise<CalendarMonthEvent[]> {
  const { start, end } = instantsOf(range, timeZone);
  const isShown = and(
    eq(calendarEvents.userId, userId),
    isNull(calendarEvents.deletedAt),
    eq(calendarSources.isVisible, true),
    not(sql`${and(isNotNull(calendarEvents.icsUid), isNotNull(tasks.id), isNull(tasks.archivedAt), hasSameDue)}`),
  );
  const isInRange = or(
    and(
      isNull(calendarEvents.rrule),
      or(
        and(lte(calendarEvents.startDate, range.to), gt(calendarEvents.endDate, range.from)),
        and(lt(calendarEvents.startsAt, end), gte(calendarEvents.endsAt, start)),
      ),
    ),
    and(
      isNotNull(calendarEvents.rrule),
      or(lte(calendarEvents.startDate, range.to), lt(calendarEvents.startsAt, end)),
      or(
        isNull(calendarEvents.rruleUntilAt),
        // The last occurrence can begin before the range and reach into it.
        gte(
          calendarEvents.rruleUntilAt,
          new Date(start.getTime() - toWallTime(MAX_LOOKBACK_DAYS + 1)),
        ),
      ),
    ),
  );

  const [rows, replaced] = await Promise.all([
    db
      .select({
        id: calendarEvents.id,
        title: calendarEvents.title,
        description: sql<
          string | null
        >`left(${calendarEvents.description}, ${DESCRIPTION_PREVIEW_LENGTH + 1})`,
        url: calendarEvents.url,
        ...timingColumns,
        rrule: calendarEvents.rrule,
        rruleUntilAt: calendarEvents.rruleUntilAt,
        exdates: calendarEvents.exdates,
        calendarName: calendarSources.name,
        colorToken: calendarSources.colorToken,
        canBecomeTask: sql<boolean>`${isOneTime}`,
        masterEventId: calendarEvents.masterEventId,
        isOwn: sql<boolean>`${isOwnEvent}`,
        taskId: tasks.id,
        taskArchivedAt: tasks.archivedAt,
      })
      .from(calendarEvents)
      .innerJoin(
        calendarSources,
        and(
          eq(calendarSources.userId, calendarEvents.userId),
          eq(calendarSources.id, calendarEvents.calendarSourceId),
        ),
      )
      .leftJoin(
        tasks,
        and(eq(tasks.userId, calendarEvents.userId), eq(tasks.sourceEventId, calendarEvents.id)),
      )
      .where(and(isShown, isInRange))
      // More than a page shows, so only very full calendars notice.
      .limit(MAX_ROWS),
    // Deleted ones count too: deleting a changed occurrence must not bring back the original.
    db
      .select({ seriesId: calendarEvents.masterEventId, key: calendarEvents.recurrenceId })
      .from(calendarEvents)
      .where(and(eq(calendarEvents.userId, userId), isNotNull(calendarEvents.masterEventId))),
  ]);

  const replacedBySeries = new Map<string | null, string[]>();
  for (const { seriesId, key } of replaced) {
    const keys = replacedBySeries.get(seriesId);
    if (keys) keys.push(key);
    else replacedBySeries.set(seriesId, [key]);
  }
  return rows.map(({ taskId, taskArchivedAt, description, masterEventId, ...row }) => ({
    ...asTimed(row),
    description: description && truncate(description, DESCRIPTION_PREVIEW_LENGTH),
    endsOnClock: row.isOwn,
    seriesId: row.rrule === null ? masterEventId : row.id,
    replacedKeys: replacedBySeries.get(row.id) ?? [],
    // A series can have a task from when it happened once. That task is for the first date only.
    linkedTask: taskId === null || row.rrule !== null ? null : { id: taskId, isArchived: taskArchivedAt !== null },
  }));
}

/** The user's unarchived tasks that are due on these days, all-day ones first. */
export async function listMonthTasks(
  userId: string,
  range: DayRange,
  timeZone: string,
): Promise<CalendarTask[]> {
  const { start, end } = instantsOf(range, timeZone);
  return db
    .select(calendarTaskColumns)
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        isNull(tasks.archivedAt),
        or(
          and(gte(tasks.dueDate, range.from), lte(tasks.dueDate, range.to)),
          and(gte(tasks.dueAt, start), lt(tasks.dueAt, end)),
        ),
      ),
    )
    .orderBy(...calendarTaskOrder);
}

/**
 * The user's unfinished, unarchived tasks that are due by the end of `lastDay`, however long ago
 * that was. All-day ones come first.
 *
 * O(the user's tasks): the unique index on (user_id, id) finds them, and the due dates are then
 * checked one by one. That is quick for the number of tasks a person has.
 */
export async function listOpenTasksDueBy(
  userId: string,
  lastDay: string,
  timeZone: string,
): Promise<CalendarTask[]> {
  const { end } = instantsOf({ from: lastDay, to: lastDay }, timeZone);
  return db
    .select(calendarTaskColumns)
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        isNull(tasks.archivedAt),
        ne(tasks.status, "done"),
        or(lte(tasks.dueDate, lastDay), lt(tasks.dueAt, end)),
      ),
    )
    .orderBy(...calendarTaskOrder);
}

/**
 * Makes a task from a one-time event, due when the event starts. The lock makes two clicks wait
 * for each other, so the second finds the first one's task.
 */
export async function createTaskFromEvent(
  userId: string,
  eventId: string,
): Promise<"created" | "exists" | "unavailable" | "full"> {
  return db.transaction(async (tx) => {
    await lockForUser(tx, "tasks", userId);

    // The row lock keeps the event from being deleted or moved by an upload until the task is in.
    const [row] = await tx
      .select({
        title: calendarEvents.title,
        description: calendarEvents.description,
        url: calendarEvents.url,
        ...timingColumns,
      })
      .from(calendarEvents)
      .where(and(ownEvent(userId, eventId), isNull(calendarEvents.deletedAt), isOneTime))
      .for("share");
    if (!row) return "unavailable";

    const [existing] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.sourceEventId, eventId)));
    if (existing) return "exists";
    if (await isFull(userId, "tasks", tx)) return "full";

    const event = asTimed(row);
    // Many calendars write the address into the description too.
    const links = splitAtAddresses(event.description ?? "").map(({ href }) => href);
    const url = event.url && links.includes(event.url) ? null : event.url;
    const description = [event.description, url].filter(Boolean).join("\n\n");
    await insertTask(tx, userId, {
      sourceEventId: eventId,
      title: truncate(event.title, LIMITS.title),
      descriptionMd: truncate(description, LIMITS.description),
      priority: "none",
      ...dueFromEvent(event),
      tagIds: [],
      checklist: [],
    });
    return "created";
  });
}

/**
 * Removes an event, with the changed occurrences of a series. The rows of an imported one stay and
 * are only hidden, so that the next upload knows not to bring them back. So does a changed date of an
 * own series, or the original date would show again. Anything else made in the app is really deleted,
 * and a series takes its changed dates with it. A task made from it stays, and the foreign key clears its link. Returns false if
 * the user has no such event.
 */
export async function deleteEvent(userId: string, eventId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    // An upload that is being saved compared the event before this. Without waiting for it, it
    // would write the event again and undo the deletion.
    await lockForUser(tx, "calendar", userId);
    const deleted = await tx.delete(calendarEvents).where(and(ownEvent(userId, eventId), isOwnEvent, isNull(calendarEvents.masterEventId)));
    if (deleted.rowCount) return true;

    const result = await tx
      .update(calendarEvents)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(calendarEvents.userId, userId),
          or(eq(calendarEvents.id, eventId), eq(calendarEvents.masterEventId, eventId)),
          isNull(calendarEvents.deletedAt),
        ),
      );
    return (result.rowCount ?? 0) > 0;
  });
}

/**
 * Removes one date of a series, imported or own. The row that says so is a changed date that is
 * hidden, so a new upload of the file leaves it alone.
 */
export async function deleteOccurrence(
  userId: string,
  seriesId: string,
  key: string,
): Promise<"deleted" | "missing" | "full"> {
  return db.transaction(async (tx) => {
    await lockForUser(tx, "calendar", userId);
    const [row] = await tx
      .select()
      .from(calendarEvents)
      .where(and(ownEvent(userId, seriesId), isNull(calendarEvents.deletedAt)))
      .for("update");
    if (!row?.rrule) return "missing";
    const series = { ...asTimed(row), rrule: row.rrule };
    const occurrence = findOccurrence(series, key);
    if (!occurrence) return "missing";
    if (await isFull(userId, "events", tx)) return "full";
    const { rowCount } = await tx
      .insert(calendarEvents)
      .values({
        userId,
        calendarSourceId: row.calendarSourceId,
        icsUid: row.icsUid,
        masterEventId: seriesId,
        recurrenceId: key,
        title: row.title,
        ...occurrence.timing,
        deletedAt: new Date(),
      })
      // Another tab was faster and changed or deleted this date.
      .onConflictDoNothing();
    return rowCount === 1 ? "deleted" : "missing";
  });
}

export const calendarTaskColumns = {
  id: tasks.id,
  title: tasks.title,
  status: tasks.status,
  dueDate: tasks.dueDate,
  dueAt: tasks.dueAt,
};

export const calendarTaskOrder = [sql`${tasks.dueAt} ASC NULLS FIRST`, asc(tasks.title), asc(tasks.id)];

const ownEvent = (userId: string, eventId: string) =>
  and(eq(calendarEvents.userId, userId), eq(calendarEvents.id, eventId));

// The same rule as `dueFromEvent`: due on the day it starts, or at the moment it starts. A plain `=`
// gives NULL for the empty one of the two, and NOT NULL is not true, so the event would vanish.
const hasSameDue = and(
  sql`${tasks.dueDate} IS NOT DISTINCT FROM ${calendarEvents.startDate}`,
  sql`${tasks.dueAt} IS NOT DISTINCT FROM ${calendarEvents.startsAt}`,
);

/** Only events from a file have a UID. */
export const isOwnEvent = isNull(calendarEvents.icsUid);

const isOneTime = and(
  isNull(calendarEvents.rrule),
  eq(calendarEvents.recurrenceId, ""),
  isNull(calendarEvents.masterEventId),
);

export const timingColumns = {
  isAllDay: calendarEvents.isAllDay,
  startDate: calendarEvents.startDate,
  endDate: calendarEvents.endDate,
  startsAt: calendarEvents.startsAt,
  endsAt: calendarEvents.endsAt,
  timezone: calendarEvents.timezone,
};

/** The database has a CHECK that a row is either all-day or timed. TypeScript can't see it. */
export const asTimed = <T extends Pick<EventRow, keyof typeof timingColumns>>(
  row: T,
): Omit<T, keyof EventTiming> & EventTiming => row as Omit<T, keyof EventTiming> & EventTiming;

/** The first moment of the range, and the first moment after it. */
export function instantsOf(range: DayRange, timeZone: string): { start: Date; end: Date } {
  const zones = new TimeZones();
  return {
    start: zones.toInstant(toWallTime(toDayNumber(range.from)), timeZone),
    end: zones.toInstant(toWallTime(toDayNumber(range.to) + 1), timeZone),
  };
}
