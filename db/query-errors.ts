import { DrizzleQueryError } from "drizzle-orm";
import { NodePgPreparedQuery } from "drizzle-orm/node-postgres";

/** What Postgres adds to an error by quoting the row or the query. */
const QUOTES_VALUES = ["detail", "where"] as const;

/**
 * Keeps what people typed out of errors, which end up in the log. The SQL text stays, because it
 * only has placeholders such as $1. So does the cause, whose code says what went wrong.
 */
function withoutValues(error: unknown): unknown {
  if (!(error instanceof DrizzleQueryError)) return error;
  const { cause } = error;
  if (cause) for (const key of QUOTES_VALUES) Reflect.deleteProperty(cause, key);
  // A new error, because the message and the stack of the old one already contain the values.
  return new DrizzleQueryError(error.query, [], cause);
}

/**
 * Every query that Drizzle runs passes through here, also those of Better Auth. Drizzle has no
 * setting for this, so it replaces the method. tests/db/lost-connection.test.ts fails if an update
 * of Drizzle goes around it.
 */
const { execute } = NodePgPreparedQuery.prototype;
NodePgPreparedQuery.prototype.execute = async function (...args) {
  try {
    return await execute.apply(this, args);
  } catch (error) {
    throw withoutValues(error);
  }
};
