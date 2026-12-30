import { sql } from "drizzle-orm";

import { db } from "@/db";
import type { Transaction } from "@/db/locks";

/**
 * Makes two writes collide, every time. `change` runs in a transaction that stays open until `run`
 * waits for it, and `run` finishes after that. Two calls in `Promise.all` rarely overlap, so a test
 * with those passes without the lock too.
 *
 * Fails if `run` finishes without waiting. With `waiting`, that many queries have to wait at once.
 */
export async function collide<T>(
  change: (tx: Transaction) => Promise<unknown>,
  run: () => Promise<T>,
  waiting = 1,
): Promise<T> {
  let isDone = false;
  let hadToWait = false;
  let result!: Promise<T>;
  await db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`);
    await change(tx);
    result = run().finally(() => (isDone = true));
    // It is awaited below. Until then, an error in it must not count as an unhandled one.
    result.catch(() => {});
    while (!isDone && !hadToWait) hadToWait = (await countWaitingFor(rows[0].pid)) >= waiting;
  });
  const value = await result;
  if (!hadToWait) throw new Error("It did not wait for the other transaction.");
  return value;
}

/** Connections that wait for this one, or for another one that does. */
async function countWaitingFor(pid: number): Promise<number> {
  const { rows } = await db.execute<{ count: number }>(sql`
    WITH RECURSIVE waiting AS (
      SELECT pid FROM pg_stat_activity WHERE ${pid}::int = ANY (pg_blocking_pids(pid))
      UNION
      SELECT other.pid FROM pg_stat_activity other
      JOIN waiting ON waiting.pid = ANY (pg_blocking_pids(other.pid))
    )
    SELECT count(*)::int AS count FROM waiting
  `);
  return rows[0].count;
}
