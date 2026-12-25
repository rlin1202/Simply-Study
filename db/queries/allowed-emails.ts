import { eq } from "drizzle-orm";

import { db } from "@/db";
import { allowedEmails } from "@/db/schema";

/**
 * Whether this email was invited. Runs before a user exists, so there is no `userId` to scope by.
 * O(log n): a lookup on the primary key, which only stores lowercase emails.
 */
export async function isEmailInvited(email: string): Promise<boolean> {
  const rows = await db
    .select({ email: allowedEmails.email })
    .from(allowedEmails)
    .where(eq(allowedEmails.email, email.toLowerCase()))
    .limit(1);
  return rows.length > 0;
}
