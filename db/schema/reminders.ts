import { date, index, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { instant } from "./helpers";

/**
 * One row per student and morning, saved before the email goes out. The primary key keeps a job
 * that runs twice from sending twice.
 */
export const reminderEmails = pgTable(
  "reminder_emails",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The day in the student's timezone. */
    localDate: date("local_date").notNull(),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "reminder_emails_pk", columns: [t.userId, t.localDate] }),
    // For all students together: the job counts the last 24 hours and deletes old rows.
    index("reminder_emails_created_at_idx").on(t.createdAt),
  ],
);
