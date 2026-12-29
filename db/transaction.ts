import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";

type RunTransaction = NodePgDatabase["transaction"];

/**
 * Drizzle's own `transaction` on a pool sends `begin` before its error handling. If the connection
 * is lost right then, it is never given back, and two of those block a server that has two.
 *
 * This one takes the connection itself, so it always gives it back, and closes one that is broken
 * instead of handing it to the next request.
 */
export function transactionOn(pool: Pool): RunTransaction {
  return async (run, config) => {
    const client = await pool.connect();
    let failure: { error: unknown } | undefined;
    let isBroken = false;
    try {
      return await drizzle(client).transaction(async (tx) => {
        try {
          return await run(tx);
        } catch (error) {
          failure = { error };
          // After a timeout the query still occupies the connection, so a rollback would wait just
          // as long. Closing the connection makes Postgres roll back by itself.
          if (isTimeout(error)) void client.end();
          throw error;
        }
      }, config);
    } catch (error) {
      // The error of `run` comes back unchanged only when the rollback worked. Any other one means
      // that `begin`, `commit` or `rollback` failed.
      isBroken = error !== failure?.error;
      throw failure ? failure.error : error;
    } finally {
      client.release(isBroken);
    }
  };
}

function isTimeout(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && cause.message === "Query read timeout";
}
