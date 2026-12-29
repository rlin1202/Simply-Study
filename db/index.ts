import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";

import { connectionSettings } from "./connection";
import "./query-errors";
import { transactionOn } from "./transaction";

const { DATABASE_URL, DATABASE_CA_CERT, NODE_ENV } = process.env;

/** Separate from `db` below, so that tests can open one whose connection they break. */
export function openDatabase(config: PoolConfig) {
  const pool = new Pool({
    max: NODE_ENV === "production" ? 2 : 10,
    idleTimeoutMillis: 5_000,
    // Show an error instead of loading forever when the database is paused or out of reach.
    connectionTimeoutMillis: 10_000,
    // The same for a connection that goes silent, which would otherwise stay in use forever. The
    // slowest known query is part of a large calendar import and takes about 2 seconds.
    query_timeout: 15_000,
    ...config,
  });

  // The database may close a connection that nobody is using. Without a listener, that event would
  // stop the whole server. The pool replaces the connection by itself.
  pool.on("error", (error) => console.error("An idle database connection closed:", error.message));

  // The same event on a connection that a transaction holds between two queries. The next query
  // fails and reports it.
  pool.on("connect", (client) => client.on("error", () => {}));

  const db = drizzle(pool);
  db.transaction = transactionOn(pool);
  return { db, pool };
}

const { db, pool } = openDatabase(
  // Not set while building without a database. Only a query needs it.
  DATABASE_URL ? connectionSettings(DATABASE_URL, DATABASE_CA_CERT) : {},
);

// Vercel pauses a server between requests. This keeps it awake until its idle connections are
// closed, so it never wakes up with a dead one. It does nothing anywhere else.
attachDatabasePool(pool);

export { db };
