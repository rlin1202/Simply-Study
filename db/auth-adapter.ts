import { drizzleAdapter } from "@better-auth/drizzle-adapter";

import { db } from "./index";
import { account, rateLimit, session, user, verification } from "./schema";

/**
 * Better Auth's access to its own five tables. It lives here so that `lib/auth` never holds
 * the raw database client.
 *
 * Keep `transaction` off (the default). The hooks in `lib/auth` can query on their
 * own connection. Inside a transaction, two sign-ups at once would hold both production
 * connections (`max: 2`) and then wait forever for a third. A sign-up that stops halfway repairs
 * itself: Google and GitHub link the account at the next sign-in, and a new sign-up by email
 * replaces the unverified one.
 */
export const authDatabase = drizzleAdapter(db, {
  provider: "pg",
  schema: { user, session, account, verification, rateLimit },
});
