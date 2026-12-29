import { sql } from "drizzle-orm";

import { db } from "@/db";

/** Fails if the database can't be reached. Reads no table, so it costs next to nothing. */
export async function pingDatabase(): Promise<void> {
  await db.execute(sql`SELECT 1`);
}
