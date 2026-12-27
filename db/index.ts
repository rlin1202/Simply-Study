import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { connectionSettings } from "./connection";

const { DATABASE_URL, DATABASE_CA_CERT, NODE_ENV } = process.env;

const pool = new Pool({
  // Not set while building without a database. Only a query needs it.
  ...(DATABASE_URL ? connectionSettings(DATABASE_URL, DATABASE_CA_CERT) : {}),
  max: NODE_ENV === "production" ? 2 : 10,
  idleTimeoutMillis: 5_000,
  // Show an error instead of loading forever when the database is paused or out of reach.
  connectionTimeoutMillis: 10_000,
});

// The database may close a connection that nobody is using. Without a listener, that event would
// stop the whole server. The pool replaces the connection by itself.
pool.on("error", (error) => console.error("An idle database connection closed:", error.message));

// Vercel pauses a server between requests. This keeps it awake until its idle connections are
// closed, so it never wakes up with a dead one. It does nothing anywhere else.
attachDatabasePool(pool);

export const db = drizzle(pool);
