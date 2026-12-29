import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { inspect } from "node:util";

import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { openDatabase } from "@/db";
import { connectionSettings } from "@/db/connection";

type Mode = "work" | "cut" | "silent";

const cleanUps: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanUp of cleanUps.splice(0).reverse()) await cleanUp();
  vi.restoreAllMocks();
});

/** A database behind a relay that can lose connections. `max: 2` is what the live app uses. */
async function databaseBehindRelay() {
  const real = connectionSettings(process.env.DATABASE_URL!, undefined);
  /** Applies to the first message that contains `at`, and from then on to that connection. */
  const fault: { mode: Mode; at: string } = { mode: "work", at: "" };
  const sockets = new Set<Socket>();

  const relay = createServer((client) => {
    const server = connect(real.port, real.host);
    let mode: Mode = "work";
    for (const socket of [client, server]) {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => (client.destroy(), server.destroy()));
    }
    client.on("data", (data) => {
      if (fault.mode !== "work" && data.includes(fault.at)) mode = fault.mode;
      if (mode === "cut") client.destroy();
      if (mode === "work") server.write(data);
    });
    server.on("data", (data) => mode === "work" && client.write(data));
  });
  await new Promise<void>((resolve) => relay.listen(0, "127.0.0.1", resolve));
  cleanUps.push(() => {
    sockets.forEach((socket) => socket.destroy());
    relay.close();
  });

  const { db, pool } = openDatabase({
    ...real,
    host: "127.0.0.1",
    port: (relay.address() as AddressInfo).port,
    max: 2,
    connectionTimeoutMillis: 1_000,
    query_timeout: 300,
  });
  cleanUps.push(() => pool.end());
  return { db, pool, fault, sockets };
}

const select1 = sql`SELECT 1 AS one`;

describe("a lost connection", () => {
  it.each([
    ["cut", "begin"],
    ["cut", "SELECT 1"],
    ["cut", "commit"],
    ["silent", "begin"],
    ["silent", "SELECT 1"],
    ["silent", "commit"],
  ] as const)("does not block the pool when it is %s at %s", async (mode, at) => {
    const { db, fault } = await databaseBehindRelay();
    const save = () => db.transaction((tx) => tx.execute(select1));

    Object.assign(fault, { mode, at });
    // More often than there are connections.
    for (let i = 0; i < 3; i++) await expect(save()).rejects.toThrow("Failed query");

    fault.mode = "work";
    expect((await save()).rows).toEqual([{ one: 1 }]);
  });

  it("does not block the pool when it goes silent outside a transaction", async () => {
    const { db, fault } = await databaseBehindRelay();
    Object.assign(fault, { mode: "silent", at: "SELECT 1" });
    for (let i = 0; i < 3; i++) await expect(db.execute(select1)).rejects.toThrow("Failed query");

    fault.mode = "work";
    expect((await db.execute(select1)).rows).toEqual([{ one: 1 }]);
  });

  it("does not stop the server between two queries of a transaction", async () => {
    // An "error" event that nobody listens to would fail this test run.
    const { db, pool, sockets } = await databaseBehindRelay();
    // "end" comes right after "error". Not `once` from node:events, which would listen to "error".
    const isLost = new Promise<void>((resolve) =>
      pool.once("connect", (client) => client.once("end", resolve)),
    );
    const save = db.transaction(async (tx) => {
      await tx.execute(select1);
      sockets.forEach((socket) => socket.destroy());
      await isLost;
      await tx.execute(select1);
    });
    await expect(save).rejects.toThrow("Failed query: SELECT 1");
    expect((await db.execute(select1)).rows).toEqual([{ one: 1 }]);
  });
});

describe("transaction", () => {
  it("rolls back, passes the error on and keeps the healthy connection", async () => {
    const { db, pool } = await databaseBehindRelay();
    const id = `test-${crypto.randomUUID()}`;
    const error = new Error("Something in the app");
    const save = db.transaction(async (tx) => {
      await tx.execute(
        sql`INSERT INTO "user" (id, name, email) VALUES (${id}, 'Test', ${`${id}@example.test`})`,
      );
      throw error;
    });
    await expect(save).rejects.toBe(error);
    expect(pool.idleCount).toBe(1);
    expect((await db.execute(sql`SELECT 1 FROM "user" WHERE id = ${id}`)).rowCount).toBe(0);
  });
});

describe("a failed query", () => {
  // `inspect` prints an error the way the log does, with its stack, properties and causes.
  it("keeps the SQL and the code, but not the values", async () => {
    const { db } = await databaseBehindRelay();
    const email = "private-value@example.test";
    const add = (id: string) =>
      sql`INSERT INTO "user" (id, name, email) VALUES (${id}, 'Test', ${email})`;

    // The second row breaks the unique constraint, and Postgres quotes the email in the details.
    const twice = db.transaction(async (tx) => {
      await tx.execute(add("test-a"));
      await tx.execute(add("test-b"));
    });
    const log = inspect(await twice.catch((error) => error), { depth: 10 });
    expect(log).toContain('INSERT INTO "user"');
    expect(log).toContain("23505");
    expect(log).not.toContain("private-value");
  });

  it("does not hold the values when the connection is lost", async () => {
    const { db, fault } = await databaseBehindRelay();
    Object.assign(fault, { mode: "cut", at: "private-value" });
    const failed = db.execute(sql`SELECT ${"private-value"}::text`);
    const log = inspect(await failed.catch((error) => error), { depth: 10 });
    expect(log).toContain("Failed query");
    expect(log).not.toContain("private-value");
  });
});
