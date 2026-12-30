import { fileURLToPath } from "node:url";
import { DrizzleQueryError } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool, type DatabaseError } from "pg";

import { connectionSettings } from "./connection";
import { connectionProblem } from "./connection-problem";

const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url));

/**
 * Applies the migrations in `drizzle/` that the database doesn't have yet, and returns where it did.
 * `drizzle-kit migrate` does the same with the same function, but when it fails it only says "exit
 * code 1". The error of this one says why.
 *
 * All of them run in one transaction, so after a failure the tables are as they were.
 */
export async function migrateDatabase(
  databaseUrl: string | undefined,
  caCert?: string,
  migrationsFolder = MIGRATIONS,
): Promise<string> {
  if (!databaseUrl) throw new Error("DATABASE_URL is not set. Copy .env.example to .env first.");
  const settings = connectionSettings(databaseUrl, caCert);
  const pool = new Pool({ ...settings, max: 1, connectionTimeoutMillis: 10_000 });
  try {
    await migrate(drizzle(pool), { migrationsFolder });
  } catch (error) {
    throw new Error(`${reasonOf(error)}\nNo migration was applied.`, { cause: error });
  } finally {
    await pool.end();
  }
  // Without the user and the password.
  return `"${settings.database}" on ${settings.host}:${settings.port}`;
}

/** The message of Postgres, with the statement that it refused. */
function reasonOf(error: unknown): string {
  const cause = (error instanceof DrizzleQueryError ? error.cause : error) as DatabaseError;
  const problem = connectionProblem(cause.code);
  if (problem) return problem;
  const statement = error instanceof DrizzleQueryError ? `In: ${error.query.trim()}` : "";
  return [cause.message, cause.detail, statement].filter(Boolean).join("\n");
}
