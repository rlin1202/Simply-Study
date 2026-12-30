import { and, eq, exists, gte, isNull, lt, lte, ne, notExists, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { lockForJob } from "@/db/locks";
import { reminderEmails, tasks, user, userProfiles } from "@/db/schema";
import { morningIn, type Morning } from "@/lib/reminders/morning";

import { calendarTaskColumns, calendarTaskOrder, type CalendarTask } from "./calendar";

/*
 * The morning email. `claimMornings` and `claimReminderEmails` are the only queries of the app that
 * read for all students, since a job has no session. It returns ids and addresses, never tasks. Those are read per student.
 */

export type ClaimedMorning = {
  userId: string;
  email: string;
  timeZone: string;
  unsubscribeToken: string;
  morning: Morning;
};

/** The table also has the emails about reminders that students made. */
const isMorningEmail = eq(reminderEmails.slot, "morning");

const DAY_MS = 86_400_000;
const KEPT_DAYS = 7;

/**
 * Picks students who should get their email now, and writes down that they got it. That comes before
 * sending, so two runs at once, or one that is delivered twice, never send twice. Whoever has
 * nothing due isn't picked, and can still be on a later run of the same morning.
 *
 * At most `perRun` at a time, and `perDay` in any 24 hours for all students together.
 *
 * O(timezones in use) queries, each of which only looks at students who turned the email on.
 */
export async function claimMornings(
  now: Date,
  { perRun, perDay }: { perRun: number; perDay: number },
): Promise<ClaimedMorning[]> {
  return db.transaction(async (tx) => {
    await lockForJob(tx, "morning-email");
    await tx
      .delete(reminderEmails)
      .where(lt(reminderEmails.createdAt, new Date(now.getTime() - KEPT_DAYS * DAY_MS)));
    const sentToday = await tx.$count(
      reminderEmails,
      gte(reminderEmails.createdAt, new Date(now.getTime() - DAY_MS)),
    );
    if (sentToday >= perDay) console.warn("The daily limit for the morning email is reached.");
    let room = Math.min(perRun, perDay - sentToday);

    // The clock is read here and not in SQL. One zone that Postgres doesn't know would otherwise
    // stop the email for everyone.
    const zones = await tx
      .selectDistinct({ timeZone: userProfiles.timezone })
      .from(userProfiles)
      .where(eq(userProfiles.morningEmail, true));

    const claimed: ClaimedMorning[] = [];
    for (const { timeZone } of zones) {
      const morning = morningIn(timeZone, now);
      if (!morning) continue;
      if (room <= 0) break;
      const students = await tx
        .select({
          userId: userProfiles.userId,
          email: user.email,
          unsubscribeToken: userProfiles.unsubscribeToken,
        })
        .from(userProfiles)
        .innerJoin(user, eq(user.id, userProfiles.userId))
        .where(
          and(
            eq(userProfiles.morningEmail, true),
            eq(userProfiles.timezone, timeZone),
            eq(user.emailVerified, true),
            notExists(
              tx
                .select({ one: sql`1` })
                .from(reminderEmails)
                .where(
                  and(
                    eq(reminderEmails.userId, userProfiles.userId),
                    eq(reminderEmails.localDate, morning.day),
                    isMorningEmail,
                  ),
                ),
            ),
            exists(
              tx
                .select({ one: sql`1` })
                .from(tasks)
                .where(and(eq(tasks.userId, userProfiles.userId), belongsTo(morning))),
            ),
          ),
        )
        .limit(room);
      if (students.length === 0) continue;
      await tx
        .insert(reminderEmails)
        .values(students.map(({ userId }) => ({ userId, localDate: morning.day, createdAt: now })));
      room -= students.length;
      claimed.push(...students.map((student) => ({ ...student, timeZone, morning })));
    }
    return claimed;
  });
}

/** For those that a run didn't get to, so that the next one can. */
export async function releaseMornings(claimed: ClaimedMorning[]): Promise<void> {
  if (claimed.length === 0) return;
  const each = claimed.map(({ userId, morning }) =>
    and(eq(reminderEmails.userId, userId), eq(reminderEmails.localDate, morning.day), isMorningEmail),
  );
  await db.delete(reminderEmails).where(or(...each));
}

/** The user's tasks for this morning's email, the soonest first. */
export async function listMorningTasks(userId: string, morning: Morning): Promise<CalendarTask[]> {
  return db
    .select(calendarTaskColumns)
    .from(tasks)
    .where(and(eq(tasks.userId, userId), belongsTo(morning)))
    .orderBy(
      sql`coalesce(${tasks.dueDate}, (${tasks.dueAt} AT TIME ZONE 'UTC')::date)`,
      ...calendarTaskOrder,
    );
}

/** Unfinished, and due soon or since the last morning. */
const belongsTo = (morning: Morning) =>
  and(
    isNull(tasks.archivedAt),
    ne(tasks.status, "done"),
    or(
      and(gte(tasks.dueDate, morning.dayBefore), lte(tasks.dueDate, morning.lastDay)),
      and(gte(tasks.dueAt, morning.since), lt(tasks.dueAt, morning.end)),
    ),
  );

export async function setMorningEmail(userId: string, isOn: boolean): Promise<void> {
  await db.update(userProfiles).set({ morningEmail: isOn }).where(eq(userProfiles.userId, userId));
}

/**
 * Turns the email off for whoever has this token, without a session. It must never do anything
 * else, and never say whose token it is. Returns false if nobody has it.
 */
export async function turnOffMorningEmail(unsubscribeToken: string): Promise<boolean> {
  const { rowCount } = await db
    .update(userProfiles)
    .set({ morningEmail: false })
    .where(eq(userProfiles.unsubscribeToken, unsubscribeToken));
  return rowCount === 1;
}
