import { sql } from "drizzle-orm";

import type { db } from "./index";

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Makes one user's writes of one kind wait for each other until the transaction ends. Other
 * users are not affected.
 *
 * Await this before the query whose result it protects, never inside the same statement: a
 * statement fixes what it can see when it starts, which is before it has waited for the lock.
 */
export async function lockForUser(
  tx: Transaction,
  scope: "tasks" | "journal" | "calendar" | "reminders" | "flashcards",
  userId: string,
): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${scope}:${userId}`}, 0))`);
}

/** Makes the runs of a job wait for each other until the transaction ends, for all users together. */
export async function lockForJob(tx: Transaction, job: "morning-email"): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`job:${job}`}, 0))`);
}
