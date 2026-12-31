import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { lockForUser, type Transaction } from "@/db/locks";
import { reminders } from "@/db/schema";
import { versionOf } from "@/db/version";
import { toRepeat, type Repeat } from "@/lib/calendar/repeat";
import { isOver, overUntil, ReminderClock, type ReminderWhen } from "@/lib/reminders/times";

import { isFull } from "./storage";

/** Reminders that students make themselves. */

export type Reminder = ReminderWhen & {
  id: string;
  title: string;
  /** What the form shows for the rule. */
  repeat: Repeat;
  /** Whether an email goes out at each time too. */
  byEmail: boolean;
  /** The latest time that has come and isn't marked as done. */
  due: Date | null;
  /** The next times, the soonest first. A tab that stays open for days knows them all. */
  upcoming: Date[];
  /** Changes with everything the form can edit. `updateReminder` compares it. */
  version: string;
};

export type SavedReminder = "saved" | "missing" | "changed" | "over";

const UPCOMING_TIMES = 7;
/** The clock of the device can be ahead of the server's, and its message comes up earlier then. */
const CLOCK_DIFFERENCE_MS = 5 * 60_000;

/** All of the user's reminders: due ones first, then by their next time, and finished ones last. */
export async function listReminders(userId: string, now: Date): Promise<Reminder[]> {
  const rows = await db.select().from(reminders).where(eq(reminders.userId, userId));
  const clock = new ReminderClock();
  const order = ({ due, upcoming: [next] }: Reminder) =>
    due ? due.getTime() - now.getTime() : next ? next.getTime() : Infinity;
  return rows
    .map((row) => toReminder(row, clock, now))
    .sort((a, b) => compare(order(a), order(b)) || a.title.localeCompare(b.title));
}

/** Two finished reminders are both at infinity, whose difference is not a number. */
const compare = (a: number, b: number) => (a === b ? 0 : a - b);

/**
 * Adds a reminder and returns its id, or null if there is no room for another one. Times that are
 * already over never become due, except that one with only a day is due on that whole day.
 */
export async function createReminder(
  userId: string,
  title: string,
  times: ReminderWhen,
  byEmail: boolean,
  now: Date,
): Promise<string | null> {
  return db.transaction(async (tx) => {
    // Every page looks through all of them, so many requests at once may not get past the limit.
    await lockForUser(tx, "reminders", userId);
    if (await isFull(userId, "reminders", tx)) return null;
    const [{ id }] = await tx
      .insert(reminders)
      .values({ ...times, title, userId, byEmail, nextEmailAt: nextEmailAt(times, byEmail, now), doneUntil: overUntil(times, now) })
      .returning({ id: reminders.id });
    return id;
  });
}

/**
 * Saves the edit form if the reminder is still as it was when the form loaded it. With other times,
 * those that are already over are dealt with, so an old one doesn't come up again. One that is due
 * stays due if it is still one of the times, for example after only the last day was changed.
 */
export async function updateReminder(
  userId: string,
  reminderId: string,
  version: string,
  title: string,
  times: ReminderWhen,
  byEmail: boolean,
  now: Date,
): Promise<SavedReminder> {
  return db.transaction(async (tx) => {
    const row = await readReminder(tx, userId, reminderId);
    if (!row) return "missing";
    if (versionOfRow(row) !== version) return "changed";
    const isMoved = JSON.stringify(timesOf(row)) !== JSON.stringify(timesOf(times));
    // The title of one that has already come can still be corrected.
    if (isMoved && isOver(times, now)) return "over";
    const clock = new ReminderClock();
    const latest = clock.latest(timesOf(row), now);
    // Then it stays as it is, due or done.
    const keepsLatest = latest !== null && clock.latest(times, now)?.getTime() === latest.getTime();
    const staysDue = keepsLatest && latest > row.doneUntil;
    // An email that is about to go out still does, unless its time or the choice changed.
    const isAboutToGo = staysDue && row.nextEmailAt !== null && row.nextEmailAt <= now;
    const isEmailMoved = (isMoved && !isAboutToGo) || byEmail !== row.byEmail;
    await tx
      .update(reminders)
      .set({
        ...times,
        title,
        byEmail,
        ...(isEmailMoved && { nextEmailAt: nextEmailAt(times, byEmail, now) }),
        ...(isMoved && !keepsLatest && { doneUntil: overUntil(times, now) }),
      })
      .where(reminderWith(userId, reminderId));
    return "saved";
  });
}

/**
 * Marks the time `due` as done, and every one before it. Returns false if there is no such reminder
 * or it hasn't had that time. Pressing twice does no harm.
 */
export async function finishReminder(
  userId: string,
  reminderId: string,
  due: Date,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const row = await readReminder(tx, userId, reminderId);
    if (!row || due.getTime() > now.getTime() + CLOCK_DIFFERENCE_MS || !hasTime(row, due)) return false;
    if (due > row.doneUntil) {
      await tx.update(reminders).set({ doneUntil: due }).where(reminderWith(userId, reminderId));
    }
    return true;
  });
}

/** Undoes `finishReminder`. Returns false if another time was marked as done since. */
export async function unfinishReminder(
  userId: string,
  reminderId: string,
  due: Date,
): Promise<boolean> {
  const { rowCount } = await db
    .update(reminders)
    .set({ doneUntil: new Date(due.getTime() - 1) })
    .where(and(reminderWith(userId, reminderId), eq(reminders.doneUntil, due)));
  return rowCount === 1;
}

/** Returns false if the user has no such reminder. */
export async function deleteReminder(userId: string, reminderId: string): Promise<boolean> {
  const { rowCount } = await db.delete(reminders).where(reminderWith(userId, reminderId));
  return rowCount === 1;
}

const nextEmailAt = (times: ReminderWhen, byEmail: boolean, now: Date): Date | null =>
  byEmail ? (new ReminderClock().upcoming(times, now, 1)[0] ?? null) : null;

type Row = typeof reminders.$inferSelect;

const reminderWith = (userId: string, reminderId: string) =>
  and(eq(reminders.userId, userId), eq(reminders.id, reminderId));

/** Locks the row, so nobody else changes it before this transaction does. */
async function readReminder(tx: Transaction, userId: string, reminderId: string): Promise<Row | null> {
  const [row] = await tx.select().from(reminders).where(reminderWith(userId, reminderId)).for("update");
  return row ?? null;
}

/** Only the times of a row, always in the same order. */
const timesOf = ({ isAllDay, startsAt, timezone, rrule, rruleUntilAt }: ReminderWhen): ReminderWhen => ({
  isAllDay,
  startsAt,
  timezone,
  rrule,
  rruleUntilAt,
});

const versionOfRow = (row: Row) => versionOf({ title: row.title, byEmail: row.byEmail, ...timesOf(row) });

const hasTime = (row: Row, moment: Date) =>
  new ReminderClock().latest(timesOf(row), moment)?.getTime() === moment.getTime();

function toReminder(row: Row, clock: ReminderClock, now: Date): Reminder {
  const { id, title, byEmail, doneUntil } = row;
  const latest = clock.latest(timesOf(row), now);
  // A device whose clock is ahead can have finished the next one already.
  const since = doneUntil > now ? doneUntil : now;
  return {
    id,
    title,
    ...timesOf(row),
    repeat: toRepeat(row.rrule),
    byEmail,
    due: latest && latest > doneUntil ? latest : null,
    upcoming: clock.upcoming(timesOf(row), since, UPCOMING_TIMES),
    version: versionOfRow(row),
  };
}
