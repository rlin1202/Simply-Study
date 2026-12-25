import { drizzleAdapter } from "@better-auth/drizzle-adapter";

import { db } from "./index";
import { account, session, user, verification } from "./schema";

/**
 * Better Auth's access to its own four tables. It lives here so that `lib/auth` never holds
 * the raw database client.
 *
 * Keep `transaction` off (the default). The sign-up hook in `lib/auth` queries the allowlist
 * on its own connection. Inside a transaction, two sign-ups at once would hold both production
 * connections (`max: 2`) and then wait forever for a third. If a sign-up stops halfway, the
 * next sign-in finds the user by verified email and links the account.
 */
export const authDatabase = drizzleAdapter(db, {
  provider: "pg",
  schema: { user, session, account, verification },
});
