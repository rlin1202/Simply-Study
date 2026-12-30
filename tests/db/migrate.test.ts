import { randomUUID } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import { afterEach, beforeEach, expect, it } from "vitest";

import { migrateDatabase } from "@/db/migrate";

/** Every test gets an empty database of its own. */
let name: string;
let url: string;
let folder: string;

async function run(databaseUrl: string, ...statements: string[]) {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    let rows: Record<string, unknown>[] = [];
    for (const statement of statements) ({ rows } = await client.query(statement));
    return rows;
  } finally {
    await client.end();
  }
}

beforeEach(async () => {
  name = `migrate_test_${randomUUID().replaceAll("-", "")}`;
  await run(process.env.DATABASE_URL!, `CREATE DATABASE ${name}`);
  const own = new URL(process.env.DATABASE_URL!);
  own.pathname = `/${name}`;
  url = own.href;
  folder = mkdtempSync(join(tmpdir(), "migrations-"));
  cpSync("drizzle", folder, { recursive: true });
});

afterEach(async () => {
  rmSync(folder, { recursive: true });
  await run(process.env.DATABASE_URL!, `DROP DATABASE ${name}`);
});

/** A folder with only the first migrations, as before a `git pull`. */
function keepFirst(count: number) {
  const path = join(folder, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(path, "utf8"));
  writeFileSync(path, JSON.stringify({ ...journal, entries: journal.entries.slice(0, count) }));
}

it("creates the tables, and does nothing the second time", async () => {
  expect(await migrateDatabase(url)).toBe(`"${name}" on ${new URL(url).hostname}:${new URL(url).port}`);
  await migrateDatabase(url);
  const [{ count }] = await run(url, "SELECT count(*)::int FROM drizzle.__drizzle_migrations");
  const { entries } = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8"));
  expect(count).toBe(entries.length);
});

it("shows the reason and the statement when the rows are in the way, and changes nothing", async () => {
  keepFirst(6);
  await migrateDatabase(url, undefined, folder);
  await run(
    url,
    `INSERT INTO "user" (id, name, email) VALUES ('a', 'A', 'a@example.test')`,
    `INSERT INTO calendar_sources (user_id, name, kind, color_token) VALUES ('a', 'One', 'native', 'info'), ('a', 'Two', 'native', 'info')`,
  );
  const error: Error = await migrateDatabase(url).then(() => expect.fail("It worked"), (reason) => reason);
  expect(error.message).toContain(`could not create unique index "calendar_sources_one_native_per_user_unique"`);
  expect(error.message).toContain("Key (user_id)=(a) is duplicated.");
  expect(error.message).toContain("In: CREATE UNIQUE INDEX");
  expect(error.message).toMatch(/No migration was applied\.$/);
  expect(await run(url, "SELECT name FROM calendar_sources ORDER BY name")).toEqual([{ name: "One" }, { name: "Two" }]);
  expect(await run(url, "SELECT count(*)::int FROM drizzle.__drizzle_migrations")).toEqual([{ count: 6 }]);
});

it("says what to do when the database is off, and never shows the password", async () => {
  const error: Error = await migrateDatabase("postgresql://postgres:secret@127.0.0.1:1/none").catch((reason) => reason);
  expect(error.message).toBe(
    "The database doesn't answer. Start it with: docker compose up -d --wait\nNo migration was applied.",
  );
});

it("says which setting is wrong", async () => {
  const missing = new URL(url);
  missing.pathname = "/nowhere_to_be_found";
  await expect(migrateDatabase(missing.href)).rejects.toThrow("The database named in DATABASE_URL doesn't exist.");
  await expect(migrateDatabase(undefined)).rejects.toThrow("DATABASE_URL is not set");
});
