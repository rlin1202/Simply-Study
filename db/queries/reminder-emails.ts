import { and, asc, count, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { lockForJob, type Transaction } from "@/db/locks";
import { reminderEmails, reminders, user } from "@/db/schema";
import { ReminderClock } from "@/lib/reminders/times";

/*
 * Emails about reminders that students made. `claimReminderEmails` reads for all students, since a
 * job has no session. It returns ids, addresses and times, never a title. Those are read per student.
 */

export type ClaimedReminders = {
  userId: string;
  email: string;
  /** What this email is about: which reminders, and the time that each of them had. */
  items: { reminderId: string; time: Date; next: Date | null }[];
  /** Its row in `reminder_emails`. */
  localDate: string;
  slot: string;
};

/** The table also has the morning emails. */
const isAboutReminders = ne(reminderEmails.slot, "morning");

const HOUR_MS = 3_600_000;
/** After an outage. Older ones only show in the app. */
const MAX_LATE_MS = 6 * HOUR_MS;
/** Reminders per run. The rest is still there 15 minutes later. */
const MAX_DUE = 500;

/**
 * Picks the reminders whose email has to go out now, and moves each on to its next time. That comes
 * before sending, so a run that is delivered twice never sends twice. All of one student's go into
 * one email.
 *
 * At most `perRun` emails at a time, and in any 24 hours `perStudent` for one, `perDay` for all, and
 * `perDayWithMornings` together with the morning emails, so those always have some left. Whoever got
 * the fewest goes first. A student over the limit only sees them in the app.
 *
 * O(reminders that are due), found with an index.
 */
export async function claimReminderEmails(
  now: Date,
  limits: { perRun: number; perDay: number; perDayWithMornings: number; perStudent: number },
): Promise<ClaimedReminders[]> {
  return db.transaction(async (tx) => {
    // The same lock as for the morning email, because both count toward the same limit.
    await lockForJob(tx, "morning-email");
    const since = gte(reminderEmails.createdAt, new Date(now.getTime() - 24 * HOUR_MS));
    const left = Math.min(
      limits.perDay - (await tx.$count(reminderEmails, and(since, isAboutReminders))),
      limits.perDayWithMornings - (await tx.$count(reminderEmails, since)),
    );
    if (left <= 0) {
      console.warn("The daily limit for emails about reminders is reached.");
      return [];
    }
    const room = Math.min(limits.perRun, left);

    const due = await tx
      .select({
        id: reminders.id,
        userId: reminders.userId,
        email: user.email,
        startsAt: reminders.startsAt,
        timezone: reminders.timezone,
        rrule: reminders.rrule,
        rruleUntilAt: reminders.rruleUntilAt,
        doneUntil: reminders.doneUntil,
      })
      .from(reminders)
      .innerJoin(user, eq(user.id, reminders.userId))
      .where(and(lte(reminders.nextEmailAt, now), eq(user.emailVerified, true)))
      .orderBy(asc(reminders.nextEmailAt))
      .limit(MAX_DUE)
      // Someone who edits or deletes one of them at this moment goes first.
      .for("update", { of: reminders, skipLocked: true });
    if (due.length === 0) return [];

    const userIds = [...new Set(due.map(({ userId }) => userId))];
    const sent = await countEmails(tx, userIds, since);
    const sentTo = (userId: string) => sent.get(userId) ?? 0;
    // Stable, so among those with the same number the longest wait still goes first.
    due.sort((a, b) => sentTo(a.userId) - sentTo(b.userId));
    const [localDate, time] = now.toISOString().split("T");
    const slot = time.slice(0, 5);
    // Another run in this minute, which left some of a student's to this one because of MAX_DUE. A
    // second email would have no row of its own and not count.
    const justGotOne = await tx
      .select({ userId: reminderEmails.userId })
      .from(reminderEmails)
      .where(
        and(
          inArray(reminderEmails.userId, userIds),
          eq(reminderEmails.localDate, localDate),
          eq(reminderEmails.slot, slot),
        ),
      );
    const mustWait = new Set(justGotOne.map(({ userId }) => userId));
    const clock = new ReminderClock();
    const claimed = new Map<string, ClaimedReminders>();
    for (const { id, userId, email, doneUntil, ...times } of due) {
      const latest = clock.latest(times, now);
      const isWanted =
        latest !== null &&
        latest > doneUntil &&
        now.getTime() - latest.getTime() <= MAX_LATE_MS &&
        sentTo(userId) < limits.perStudent;
      // No room in this run. It stays as it is and gets the next one.
      if (isWanted && (mustWait.has(userId) || (!claimed.has(userId) && claimed.size >= room))) continue;

      const [next = null] = clock.upcoming(times, now, 1);
      await tx
        .update(reminders)
        .set({ nextEmailAt: next })
        .where(and(eq(reminders.userId, userId), eq(reminders.id, id)));
      if (!isWanted) continue;
      const mail = claimed.get(userId) ?? { userId, email, items: [], localDate, slot };
      mail.items.push({ reminderId: id, time: latest, next });
      claimed.set(userId, mail);
    }
    if (claimed.size > 0) {
      await tx
        .insert(reminderEmails)
        .values([...claimed.keys()].map((userId) => ({ userId, localDate, slot, createdAt: now })));
    }
    return [...claimed.values()];
  });
}

async function countEmails(
  tx: Transaction,
  userIds: string[],
  since: ReturnType<typeof gte>,
): Promise<Map<string, number>> {
  const rows = await tx
    .select({ userId: reminderEmails.userId, sent: count() })
    .from(reminderEmails)
    .where(and(inArray(reminderEmails.userId, userIds), since, isAboutReminders))
    .groupBy(reminderEmails.userId);
  return new Map(rows.map(({ userId, sent }) => [userId, sent]));
}

/** For those that a run didn't get to, so that the next one can. An edit since then wins. */
export async function releaseReminderEmails(claimed: ClaimedReminders[]): Promise<void> {
  if (claimed.length === 0) return;
  await db.transaction(async (tx) => {
    for (const { userId, items, localDate, slot } of claimed) {
      for (const { reminderId, time, next } of items) {
        await tx
          .update(reminders)
          .set({ nextEmailAt: time })
          .where(
            and(
              eq(reminders.userId, userId),
              eq(reminders.id, reminderId),
              eq(reminders.byEmail, true),
              sql`${reminders.nextEmailAt} IS NOT DISTINCT FROM ${next}`,
            ),
          );
      }
      await tx
        .delete(reminderEmails)
        .where(
          and(
            eq(reminderEmails.userId, userId),
            eq(reminderEmails.localDate, localDate),
            eq(reminderEmails.slot, slot),
          ),
        );
    }
  });
}

export type EmailedReminder = { title: string; time: Date; isAllDay: boolean; timezone: string };

/** What the email says. Without those that were deleted, done or set to no email a moment ago. */
export async function listEmailedReminders(
  userId: string,
  items: { reminderId: string; time: Date }[],
): Promise<EmailedReminder[]> {
  const rows = await db
    .select({
      id: reminders.id,
      title: reminders.title,
      isAllDay: reminders.isAllDay,
      timezone: reminders.timezone,
      doneUntil: reminders.doneUntil,
    })
    .from(reminders)
    .where(
      and(
        eq(reminders.userId, userId),
        eq(reminders.byEmail, true),
        inArray(
          reminders.id,
          items.map(({ reminderId }) => reminderId),
        ),
      ),
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return items.flatMap(({ reminderId, time }) => {
    const row = byId.get(reminderId);
    if (!row || time <= row.doneUntil) return [];
    const { title, isAllDay, timezone } = row;
    return [{ title, time, isAllDay, timezone }];
  });
}
