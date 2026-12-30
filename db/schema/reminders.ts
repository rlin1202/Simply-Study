import { sql } from "drizzle-orm";
import { boolean, check, date, index, pgTable, primaryKey, text, unique, uuid } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { instant, timestamps } from "./helpers";

/**
 * A reminder that a student made. It repeats like an event of their own: `rrule` on the clock of
 * `timezone`, counted from `starts_at`.
 */
export const reminders = pgTable(
  "reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** The first time. Without a time of day it is at 9 AM. */
    startsAt: instant("starts_at").notNull(),
    /** Whether the student chose only a day. */
    isAllDay: boolean("is_all_day").notNull().default(false),
    timezone: text("timezone").notNull(),
    // NULL for a reminder that comes once.
    rrule: text("rrule"),
    rruleUntilAt: instant("rrule_until_at"),
    /** Every time up to this one is dealt with. The latest one after it, if it has come, is due. */
    doneUntil: instant("done_until").notNull().defaultNow(),
    byEmail: boolean("by_email").notNull().default(false),
    /** The next time that an email has to go out for. NULL if there is none. */
    nextEmailAt: instant("next_email_at"),
    ...timestamps(),
  },
  (t) => [
    unique("reminders_user_id_id_unique").on(t.userId, t.id),
    // For all students together: the job looks for what is due, and most rows are not.
    index("reminders_next_email_at_idx")
      .on(t.nextEmailAt)
      .where(sql`${t.nextEmailAt} IS NOT NULL`),
    check("reminders_email_check", sql`${t.byEmail} OR ${t.nextEmailAt} IS NULL`),
  ],
);

/**
 * One row per email about reminders, saved before it goes out. The primary key keeps a job that runs
 * twice from sending the morning email twice.
 */
export const reminderEmails = pgTable(
  "reminder_emails",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The day in the student's timezone. */
    localDate: date("local_date").notNull(),
    /** "morning", or the time of that day for an email about the student's own reminders. */
    slot: text("slot").notNull().default("morning"),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "reminder_emails_pk", columns: [t.userId, t.localDate, t.slot] }),
    // For all students together: the job counts the last 24 hours and deletes old rows.
    index("reminder_emails_created_at_idx").on(t.createdAt),
  ],
);
