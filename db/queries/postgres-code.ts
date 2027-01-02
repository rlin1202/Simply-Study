import { DrizzleQueryError } from "drizzle-orm";

export const UNIQUE_VIOLATION = "23505";
export const FOREIGN_KEY_VIOLATION = "23503";

/** The code that Postgres gave a failed query, such as UNIQUE_VIOLATION, or null. */
export function postgresCode(error: unknown): string | null {
  const cause = error instanceof DrizzleQueryError ? error.cause : null;
  return cause && "code" in cause ? String(cause.code) : null;
}
