import { sql } from "drizzle-orm";
import { connection } from "next/server";

// eslint-disable-next-line no-restricted-imports
import { db } from "@/db";

export async function GET() {
  await connection();
  await db.execute(sql`SELECT 1`);
  return Response.json({ ok: true });
}
