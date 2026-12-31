import { hashPassword } from "better-auth/crypto";
import { inArray } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";

import type { db } from "@/db";
import { connectionSettings } from "@/db/connection";
import { connectionProblem } from "@/db/connection-problem";
import { account, user, userProfiles } from "@/db/schema";
import { fullName } from "@/lib/auth/input";

import { SEEDED_TABLES, STUDENTS, type Student } from "./students";

/**
 * Everyone can read this. That is only fine because `seedLocalDatabase` refuses any other computer's
 * database, and because `.test` addresses get no email, so nobody can confirm them on the live site.
 */
export const SEED_PASSWORD = "simply-study-test";

const emailOf = ({ username }: Student) => `${username}@example.test`;

/** Opens the database, fills it and closes it. Throws an error whose message says what to do. */
export async function seedLocalDatabase(databaseUrl: string | undefined, now = new Date()) {
  if (!databaseUrl) throw new Error("DATABASE_URL is not set. Copy .env.example to .env first.");
  // The certificate doesn't matter: nothing connects to an address that needs one.
  const settings = connectionSettings(databaseUrl, "-");
  if (settings.ssl !== false) {
    throw new Error(
      `The test accounts are only for a database on your computer, not for "${settings.host}". Nothing was changed.`,
    );
  }
  // Only now, because this file opens the app's own connection with the same address.
  const { openDatabase } = await import("@/db");
  const { db: local, pool } = openDatabase(settings);
  try {
    await seed(local, now);
  } catch (error) {
    throw new Error(`${reasonOf(error)}\nNothing was changed.`, { cause: error });
  } finally {
    await pool.end();
  }
}

/**
 * Deletes the test students with all their rows and creates them again, so the result is the same
 * however often it runs. Everyone else's rows stay as they are. One transaction, so a failure keeps
 * what was there.
 *
 * O(n) time and space for n rows, with one insert per student and table.
 */
export async function seed(on: Pick<typeof db, "transaction">, now: Date): Promise<void> {
  // Slow on purpose, so it runs once and before the transaction.
  const password = await hashPassword(SEED_PASSWORD);
  await on.transaction(async (tx) => {
    await tx.delete(user).where(inArray(user.id, STUDENTS.map(({ id }) => id)));

    for (const student of STUDENTS) {
      const { id, username, firstName, lastName, timezone } = student;
      const name = fullName(firstName, lastName);
      await tx.insert(user).values({ id, name, firstName, lastName, username, email: emailOf(student), emailVerified: true });
      // As Better Auth saves a password: the account id is the user's own.
      await tx.insert(account).values({ id: `${id}-password`, userId: id, providerId: "credential", accountId: id, password });
      if (timezone) await tx.insert(userProfiles).values({ userId: id, timezone });

      const rows = student.rows(now);
      for (const key of Object.keys(SEEDED_TABLES) as (keyof typeof SEEDED_TABLES)[]) {
        const values = (rows[key] ?? []).map((row) => ({ ...row, userId: id }));
        if (values.length > 0) await tx.insert(SEEDED_TABLES[key] as PgTable).values(values);
      }
    }
  });
}

/** What to do about the failures that a new computer runs into. */
function reasonOf(error: unknown): string {
  const { code, cause, message } = error as { code?: string; cause?: { code?: string }; message: string };
  const problem = connectionProblem(code ?? cause?.code);
  if (problem) return problem;
  switch (code ?? cause?.code) {
    // A table or a column that doesn't exist.
    case "42P01":
    case "42703":
      return "The database is not up to date. Run pnpm db:migrate first.";
    case "23505":
      return "Another account already uses the username or email of a test student. Rename or delete it first.";
    default:
      return message;
  }
}
