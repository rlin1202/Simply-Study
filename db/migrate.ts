import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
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
    throw new Error(`${reasonOf(error, settings.ssl === false)}\nNo migration was applied.`, { cause: error });
  } finally {
    await pool.end();
  }
  // Without the user and the password.
  return `"${settings.database}" on ${settings.host}:${settings.port}`;
}

/**
 * Applies them to the live database. The address comes only from the file: with one from `.env` or
 * the terminal, this could change the local database and say that it worked.
 */
export async function migrateLiveDatabase(file = ".env.deploy"): Promise<string> {
  const refuse = (reason: string) => new Error(`${reason} See docs/deployment.md.\nNo migration was applied.`);
  if (!existsSync(file)) throw refuse(`There is no file ${file}.`);
  const { DATABASE_URL, DATABASE_CA_CERT } = parseEnv(readFileSync(file, "utf8"));
  if (!DATABASE_URL) throw refuse(`DATABASE_URL is not set in ${file}.`);
  // Any text will do for the certificate here. The real one is checked when connecting.
  if (connectionSettings(DATABASE_URL, "-").ssl === false) {
    throw refuse(`DATABASE_URL in ${file} points to this computer, not to the live database.`);
  }
  return migrateDatabase(DATABASE_URL, DATABASE_CA_CERT);
}

/** What to do about it, or the message of Postgres with the statement that it refused. */
function reasonOf(error: unknown, isLocal: boolean): string {
  const cause = (error instanceof DrizzleQueryError ? error.cause : error) as DatabaseError;
  const problem = isLocal ? connectionProblem(cause.code) : null;
  if (problem) return problem;
  // Only errors that Postgres itself sends have a severity.
  if (!cause.severity) {
    const hint = isLocal ? "" : "Check the host, the port and the certificate in .env.deploy.";
    return [`The connection failed: ${cause.message || cause.code}`, hint].filter(Boolean).join("\n");
  }
  // Postgres refused the connection, such as for a wrong password, so no statement is to blame.
  const isRefused = cause.severity === "FATAL";
  const statement = error instanceof DrizzleQueryError && !isRefused ? `In: ${error.query.trim()}` : "";
  return [cause.message, cause.detail, statement].filter(Boolean).join("\n");
}
