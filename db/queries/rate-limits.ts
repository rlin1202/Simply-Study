import { createHash, randomUUID } from "node:crypto";
import { lt, lte, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { rateLimit } from "@/db/schema";

export interface Limit {
  /** What is being limited, such as "sign-in". */
  action: string;
  max: number;
  windowMs: number;
}

/**
 * Counts one attempt and says whether it is allowed. The count starts again once `windowMs` has
 * passed since the last allowed attempt.
 *
 * Checking and counting are one statement. Postgres locks the row for it, so attempts that arrive
 * together cannot all read the same old count. O(log n): one lookup on the unique key.
 */
export async function takeAttempt(limit: Limit, subject: string): Promise<boolean> {
  const now = Date.now();
  const windowStart = now - limit.windowMs;
  // Hashed, so this table is not a list of people's emails.
  const subjectHash = createHash("sha256").update(subject.toLowerCase()).digest("hex");

  const rows = await db
    .insert(rateLimit)
    .values({
      id: randomUUID(),
      key: `${limit.action}:${subjectHash}`,
      count: 1,
      lastRequest: now,
    })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`CASE WHEN ${lte(rateLimit.lastRequest, windowStart)} THEN 1 ELSE ${rateLimit.count} + 1 END`,
        lastRequest: now,
      },
      setWhere: or(lte(rateLimit.lastRequest, windowStart), lt(rateLimit.count, limit.max)),
    })
    .returning({ key: rateLimit.key });
  return rows.length > 0;
}
