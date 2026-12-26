import { and, eq, lt, or } from "drizzle-orm";

import { db } from "@/db";
import { user } from "@/db/schema";

const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes sign-ups whose email was never verified: the one for this address, and every one older
 * than a day. Nobody could sign in to them, so they hold no data.
 *
 * - This address: whoever signed up first may not own the inbox. The newest sign-up replaces
 *   theirs, so they cannot block the owner.
 * - Older ones: otherwise bots could hold on to usernames forever.
 *
 * Runs before anyone is signed in, so there is no `userId` to scope by. O(log n + rows deleted).
 */
export async function deletePendingSignUps(email: string): Promise<void> {
  const expired = lt(user.createdAt, new Date(Date.now() - MAX_AGE_MS));
  await db
    .delete(user)
    .where(
      and(eq(user.emailVerified, false), or(eq(user.email, email.toLowerCase()), expired)),
    );
}
