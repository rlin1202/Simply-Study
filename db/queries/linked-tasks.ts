import { and, eq, inArray, or, sql } from "drizzle-orm";

import type { Transaction } from "@/db/locks";
import { calendarEvents, tasks } from "@/db/schema";
import { dateOf, followDates, type Source } from "@/lib/calendar/linked-dates";
import { movedTaskDue } from "@/lib/ics/linked-task";
import { TimeZones } from "@/lib/ics/time";
import type { EventTiming } from "@/lib/ics/types";

/**
 * Runs `write`, which changes events, and then moves the tasks made from them along, unless the
 * student gave a task another date. It also keeps each task linked to its date, whose key can change.
 *
 * `of` says where to look: one event, which for a changed date is its series, or a whole calendar.
 * The transaction must hold the user's "calendar" lock, so nothing else changes the events meanwhile.
 *
 * O(linked tasks + changed dates of their series).
 */
export async function withLinkedTasks<T>(
  tx: Transaction,
  userId: string,
  of: { eventId: string } | { calendarId: string },
  write: () => Promise<T>,
): Promise<T> {
  const ids = "eventId" in of ? [of.eventId] : await eventsOf(tx, userId, of.calendarId);
  if (ids.length === 0) return write();
  // The row lock keeps an edit in another tab from being overwritten.
  const rows = await tx
    .select({
      id: tasks.id,
      sourceId: tasks.sourceEventId,
      key: tasks.sourceOccurrenceKey,
      dueDate: tasks.dueDate,
      dueAt: tasks.dueAt,
    })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), inArray(tasks.sourceEventId, ids)))
    .for("update");
  const linked = rows.map((row) => ({ ...row, sourceId: row.sourceId! }));
  if (linked.length === 0) return write();

  const before = await readSources(tx, userId, unique(linked.map(({ sourceId }) => sourceId)));
  const result = await write();
  const findSource = await readNewSources(tx, userId, before);
  const after = await readSources(tx, userId, unique(linked.map(({ sourceId, key }) => findSource(sourceId, key))));

  const zones = new TimeZones();
  const changes: Change[] = [];
  for (const [sourceId, ofSource] of Map.groupBy(linked, (task) => task.sourceId)) {
    const old = before.get(sourceId)!;
    for (const [newId, group] of Map.groupBy(ofSource, ({ key }) => findSource(sourceId, key))) {
      const next = newId === null ? undefined : after.get(newId);
      // The event is gone, and the foreign key has cleared the link.
      if (newId === null || !next) continue;
      if (newId === sourceId && JSON.stringify(asPlain(old)) === JSON.stringify(asPlain(next))) continue;
      const followed = followDates(old, next, group.map(({ key }) => key), zones);
      for (const { id, key, dueDate, dueAt } of group) {
        // If the series no longer has the date, its task keeps the key, in case the date comes back.
        const newKey = followed.get(key) ?? key;
        const [from, to] = [dateOf(old, key, zones), dateOf(next, newKey, zones)];
        const moved = from && to && movedTaskDue({ dueDate, dueAt }, from, to);
        if (!moved && newKey === key && newId === sourceId) continue;
        changes.push({ id, sourceId: newId, key: newKey, ...(moved || { dueDate, dueAt }) });
      }
    }
  }
  await saveChanges(tx, userId, changes);
  return result;
}

async function eventsOf(tx: Transaction, userId: string, calendarId: string): Promise<string[]> {
  const rows = await tx
    .select({ id: calendarEvents.id })
    .from(calendarEvents)
    .where(and(eq(calendarEvents.userId, userId), eq(calendarEvents.calendarSourceId, calendarId)));
  return rows.map(({ id }) => id);
}

type Change = { id: string; sourceId: string; key: string; dueDate: string | null; dueAt: Date | null };

/**
 * All in one statement, because a series can have as many tasks as an account may hold. No task gets
 * the date of another one, because `followDates` leaves each date with the task that has its key.
 */
async function saveChanges(tx: Transaction, userId: string, changes: Change[]) {
  if (changes.length === 0) return;
  // Looked up by id in one object. Postgres can't know how many rows a list has, so for a join with it
  // it sometimes compared every task with every change, which took seconds.
  const byId = JSON.stringify(Object.fromEntries(changes.map(({ id, ...change }) => [id, change])));
  const changed = sql`(changes.by_id -> ${tasks.id}::text)`;
  await tx
    .update(tasks)
    .set({
      sourceEventId: sql`(${changed} ->> 'sourceId')::uuid`,
      sourceOccurrenceKey: sql`${changed} ->> 'key'`,
      dueDate: sql`(${changed} ->> 'dueDate')::date`,
      dueAt: sql`(${changed} ->> 'dueAt')::timestamptz`,
    })
    .from(sql`(SELECT ${byId}::jsonb AS by_id) AS changes`)
    .where(and(eq(tasks.userId, userId), sql`changes.by_id ? ${tasks.id}::text`));
}

/** With the ids of its changed dates, by their key. */
type SavedSource = Source & { dateIds: Map<string, string> };

async function readSources(
  tx: Transaction,
  userId: string,
  ids: string[],
): Promise<Map<string, SavedSource>> {
  const sources = new Map<string, SavedSource>();
  if (ids.length === 0) return sources;
  const rows = await tx
    .select({
      id: calendarEvents.id,
      masterEventId: calendarEvents.masterEventId,
      event: {
        recurrenceId: calendarEvents.recurrenceId,
        isAllDay: calendarEvents.isAllDay,
        startDate: calendarEvents.startDate,
        endDate: calendarEvents.endDate,
        startsAt: calendarEvents.startsAt,
        endsAt: calendarEvents.endsAt,
        timezone: calendarEvents.timezone,
        rrule: calendarEvents.rrule,
        rruleUntilAt: calendarEvents.rruleUntilAt,
        exdates: calendarEvents.exdates,
      },
    })
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.userId, userId),
        or(inArray(calendarEvents.id, ids), inArray(calendarEvents.masterEventId, ids)),
      ),
    );
  const isWanted = new Set(ids);
  for (const { id, event } of rows) {
    // A CHECK in the database rules out a mixed timing.
    if (isWanted.has(id)) sources.set(id, { event: event as Source["event"], changed: new Map(), dateIds: new Map() });
  }
  for (const { id, masterEventId, event } of rows) {
    const series = masterEventId && sources.get(masterEventId);
    if (!series) continue;
    (series.changed as Map<string, EventTiming>).set(event.recurrenceId, event as EventTiming);
    series.dateIds.set(event.recurrenceId, id);
  }
  return sources;
}

/**
 * Where the dates are after an upload. A changed date can stay when its series goes, and is then an
 * event of its own. Once a file has the series again, it belongs to that one. Null if it is gone.
 */
async function readNewSources(tx: Transaction, userId: string, before: Map<string, SavedSource>) {
  const ids = [...before].flatMap(([id, { dateIds }]) => [id, ...dateIds.values()]);
  const rows = await tx
    .select({ id: calendarEvents.id, masterEventId: calendarEvents.masterEventId })
    .from(calendarEvents)
    .where(and(eq(calendarEvents.userId, userId), inArray(calendarEvents.id, ids)));
  const seriesOf = new Map(rows.map(({ id, masterEventId }) => [id, masterEventId ?? id]));
  return (sourceId: string, key: string): string | null =>
    seriesOf.get(sourceId) ?? seriesOf.get(before.get(sourceId)?.dateIds.get(key) ?? "") ?? null;
}

const unique = (ids: (string | null)[]): string[] => [...new Set(ids)].filter((id) => id !== null);
const asPlain = ({ event, changed }: Source) => [event, [...changed].sort(([a], [b]) => (a < b ? -1 : 1))];
