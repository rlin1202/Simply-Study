import { randomUUID } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";

import { db } from "@/db";
import { rateLimit } from "@/db/schema";

/**
 * One row for the whole app, which exists while emails don't get through. It lives in the
 * rate-limit table because it has the same shape, a name and a time, and holds nothing about a
 * person. In memory it would be lost, because the next request may reach another server.
 */
const KEY = "email-service-down";
/** After this long without a new failure, nobody knows whether it still fails. */
const REMEMBERED_MS = 60 * 60 * 1000;

export async function markEmailDown(): Promise<void> {
  const lastRequest = Date.now();
  await db
    .insert(rateLimit)
    .values({ id: randomUUID(), key: KEY, count: 1, lastRequest })
    .onConflictDoUpdate({ target: rateLimit.key, set: { lastRequest } });
}

export async function markEmailWorking(): Promise<void> {
  await db.delete(rateLimit).where(eq(rateLimit.key, KEY));
}

export async function isEmailDown(): Promise<boolean> {
  const rows = await db
    .select({ key: rateLimit.key })
    .from(rateLimit)
    .where(and(eq(rateLimit.key, KEY), gt(rateLimit.lastRequest, Date.now() - REMEMBERED_MS)));
  return rows.length > 0;
}
