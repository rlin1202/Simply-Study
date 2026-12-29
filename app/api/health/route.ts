import { io } from "next/cache";

import { pingDatabase } from "@/db/queries/health";

/**
 * Says whether this deployment can reach its database, for the check after each deploy. A page
 * proves nothing, because some never ask the database.
 *
 * Anyone can open it, so it says nothing about the reason. The commit is public anyway, and tells
 * the check whether the new version is live yet.
 */
export async function GET() {
  await io();
  const commit = process.env.VERCEL_GIT_COMMIT_SHA ?? null;
  const ok = await pingDatabase().then(
    () => true,
    (error: Error) => {
      const { message } = error.cause instanceof Error ? error.cause : error;
      console.error("The database can't be reached:", message);
      return false;
    },
  );
  return Response.json(
    { ok, commit },
    { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
