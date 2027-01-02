import { readdirSync, readFileSync } from "node:fs";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import * as schema from "@/db/schema";

/*
 * The id of most rows is in two unique indexes: the primary key, and (user_id, id). ON CONFLICT with the
 * id as its target covers only the first. Then two saves of one id at the same moment can fail at the
 * second, about once in 3,000 times under load. That is too rare to wait for, so this reads the code.
 */

const DIRECTORY = "db/queries";
/** One save at a time gets past the lock of the journal. And a number that is taken has to fail loudly. */
const LOCKED = ["journalEntries"];

const hasIdTwice = Object.entries(schema).flatMap(([name, value]: [string, unknown]) => {
  if (!is(value, PgTable)) return [];
  const isTwice = getTableConfig(value).uniqueConstraints.some(({ columns }) => columns.some((column) => column.name === "id"));
  return isTwice ? [name] : [];
});

/** The tables that `code` inserts into with just the id as the target. */
const idTargets = (code: string) =>
  [...code.matchAll(/onConflictDo\w+\(\{\s*target:\s*\[?\s*(\w+)\.id\b/g)].map(([, table]) => table);

describe("a first save", () => {
  it("names no single index if the id is in two", () => {
    expect(hasIdTwice).toEqual(expect.arrayContaining(["notes", "calendarSources", "journalEntries"]));
    const found = readdirSync(DIRECTORY).flatMap((file) =>
      idTargets(readFileSync(`${DIRECTORY}/${file}`, "utf8")).map((table) => ({ file, table })),
    );
    // The journal is found, so the search works.
    expect(found.filter(({ table }) => hasIdTwice.includes(table))).toEqual(
      LOCKED.map((table) => ({ file: "journal.ts", table })),
    );
  });
});
