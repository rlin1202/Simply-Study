import { verifyPassword } from "better-auth/crypto";
import { eq, getTableColumns, getTableName, is, ne, sql, type Column } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";

import { db } from "@/db";
import type { Transaction } from "@/db/locks";
import * as schema from "@/db/schema";
import { SEED_PASSWORD, seed, seedLocalDatabase } from "@/db/seed";
import { STUDENTS } from "@/db/seed/students";

/*
 * These tests share the database with `pnpm dev`, which can hold the test students. So everything
 * is rolled back, and nobody's changes in those accounts are lost.
 */

const NOW = new Date("2027-01-06T15:00:00Z");
const [MAYA, BEN, NIA] = STUDENTS.map(({ id }) => id);

async function rolledBack(run: (tx: Transaction) => Promise<void>) {
  const done = new Error("rolled back");
  await expect(
    db.transaction(async (tx) => {
      await run(tx);
      throw done;
    }),
  ).rejects.toBe(done);
}

const TABLES = Object.values(schema)
  .filter((value) => is(value, PgTable))
  .map((table) => table as PgTable)
  .map((table) => ({ table, name: getTableName(table), userId: (getTableColumns(table) as Record<string, Column>).userId }));
const OWNED = TABLES.filter(({ userId }) => userId);
/** Sessions come from logging in, and a row about an email means that one was sent. */
const NOT_SEEDED = ["session", "reminder_emails"];

async function rowsOf(tx: Transaction, userId: string) {
  const rows: Record<string, Record<string, unknown>[]> = {};
  for (const { table, name, userId: owner } of OWNED) {
    const found: Record<string, unknown>[] = await tx.select().from(table).where(eq(owner, userId));
    // Without ORDER BY, Postgres may return the same rows in another order the next time.
    rows[name] = found.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  }
  return rows;
}

/** Without what differs in every run: the salt of the password and the secret of the email link. */
const comparable = (rows: Awaited<ReturnType<typeof rowsOf>>) =>
  JSON.stringify(rows, (key, value) => (["password", "unsubscribeToken"].includes(key) ? undefined : value));

it("gives two students a row in every table, and the third one none", () =>
  rolledBack(async (tx) => {
    await seed(tx, NOW);
    for (const id of [MAYA, BEN]) {
      const rows = await rowsOf(tx, id);
      const empty = Object.keys(rows).filter((name) => rows[name].length === 0);
      expect(empty.sort(), `Tables without a row for ${id}`).toEqual([...NOT_SEEDED].sort());
    }
    const { account, ...rest } = await rowsOf(tx, NIA);
    expect(account).toHaveLength(1);
    expect(Object.values(rest).flat()).toEqual([]);
  }));

it("puts everything back when it runs again, and leaves other accounts alone", () =>
  rolledBack(async (tx) => {
    await tx.insert(schema.user).values({ id: "neighbour", name: "Neighbour", email: "neighbour@seed.example.test" });
    await tx.insert(schema.notes).values({ userId: "neighbour", title: "Mine" });
    const neighbour = await rowsOf(tx, "neighbour");
    expect(neighbour.notes).toHaveLength(1);
    await seed(tx, NOW);
    const first = comparable(await rowsOf(tx, MAYA));

    await tx.delete(schema.tasks).where(eq(schema.tasks.userId, MAYA));
    await tx.update(schema.notes).set({ title: "Changed" }).where(eq(schema.notes.userId, MAYA));
    await tx.insert(schema.notes).values({ userId: MAYA, title: "Added" });
    await seed(tx, NOW);

    expect(comparable(await rowsOf(tx, MAYA))).toBe(first);
    expect(await rowsOf(tx, "neighbour")).toEqual(neighbour);
  }));

it("creates accounts that the password opens", () =>
  rolledBack(async (tx) => {
    await seed(tx, NOW);
    for (const { id, username } of STUDENTS) {
      const [user] = await tx.select().from(schema.user).where(eq(schema.user.id, id));
      expect(user).toMatchObject({ username, emailVerified: true });
      const [{ password, providerId }] = await tx.select().from(schema.account).where(eq(schema.account.userId, id));
      expect(providerId).toBe("credential");
      expect(await verifyPassword({ hash: password!, password: SEED_PASSWORD })).toBe(true);
    }
  }));

// A computer with Gmail settings would send it to an address that doesn't exist.
it("turns on nothing that sends an email", () =>
  rolledBack(async (tx) => {
    await seed(tx, NOW);
    for (const id of [MAYA, BEN]) {
      const { user_profiles, reminders } = await rowsOf(tx, id);
      expect(user_profiles.map((row) => row.morningEmail)).toEqual([false]);
      expect(reminders.filter((row) => row.byEmail || row.nextEmailAt)).toEqual([]);
    }
  }));

// "Today" is another day for each student, and the week starts on another day each time.
it.each(["2027-01-04T03:00:00Z", "2027-03-14T12:00:00Z", "2028-02-29T23:30:00Z", "2027-11-07T05:30:00Z"])(
  "works at %s",
  (now) => rolledBack((tx) => seed(tx, new Date(now))),
);

it("keeps what was there when it fails halfway", () =>
  rolledBack(async (tx) => {
    await seed(tx, NOW);
    const before = comparable(await rowsOf(tx, MAYA));
    // Ben comes after Maya, so by then her new rows are in.
    await tx.update(schema.user).set({ username: "ben_moved" }).where(eq(schema.user.id, BEN));
    await tx.insert(schema.user).values({ id: "neighbour", name: "N", email: "n@seed.example.test", username: "ben_test" });
    await expect(seed(tx, new Date("2027-02-01T15:00:00Z"))).rejects.toThrow();
    expect(comparable(await rowsOf(tx, MAYA))).toBe(before);
    expect(await tx.$count(schema.user, ne(schema.user.id, "neighbour"))).toBeGreaterThanOrEqual(STUDENTS.length);
  }));

it.each([
  "postgresql://postgres.ref:secret@aws-1-us-east-1.pooler.supabase.com:6543/postgres",
  "postgresql://postgres:secret@localhost.example.com:5432/study_tool",
  // `pg` reads the host in the options, and the app doesn't.
  "postgresql://postgres:secret@db.example.com:5432/study_tool?host=localhost",
])("refuses a database on another computer: %s", async (url) => {
  const error = await seedLocalDatabase(url).catch((reason: Error) => reason);
  expect(error).toMatchObject({ message: expect.stringMatching(/only for a database on your computer.*Nothing was changed/) });
  expect((error as Error).message).not.toContain("secret");
});

it("says what to do when the database is off or not set", async () => {
  await expect(seedLocalDatabase("postgresql://postgres:postgres@127.0.0.1:1/none")).rejects.toThrow(
    "The database doesn't answer. Start it with: docker compose up -d --wait\nNothing was changed.",
  );
  await expect(seedLocalDatabase(undefined)).rejects.toThrow("DATABASE_URL is not set");
});

it("says what to do when a migration is missing", async () => {
  // A database of its own, without any tables.
  const name = `seed_test_${process.pid}`;
  await db.execute(sql.raw(`CREATE DATABASE ${name}`));
  try {
    const url = new URL(process.env.DATABASE_URL!);
    url.pathname = `/${name}`;
    await expect(seedLocalDatabase(url.href)).rejects.toThrow("Run pnpm db:migrate first");
  } finally {
    await db.execute(sql.raw(`DROP DATABASE ${name}`));
  }
});
