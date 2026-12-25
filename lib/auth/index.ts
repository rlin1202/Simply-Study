import { APIError, betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";

import { authDatabase } from "@/db/auth-adapter";
import { isEmailInvited } from "@/db/queries/allowed-emails";

import { isAdminEmail } from "./admin";

const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;

/** A provider without credentials is switched off, so one can be set up before the other. */
function provider(clientId: string | undefined, clientSecret: string | undefined) {
  return {
    clientId: clientId ?? "",
    clientSecret: clientSecret ?? "",
    enabled: Boolean(clientId && clientSecret),
  };
}

/**
 * The app only needs to know who signed in and never calls Google or GitHub for the user, so
 * it does not keep their tokens. A leaked database then gives no access to those accounts.
 */
const dropProviderTokens = async () => ({
  data: { accessToken: null, refreshToken: null, idToken: null },
});

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: authDatabase,

  // Email and password sign-in is off by default, so these are the only ways in.
  socialProviders: {
    google: provider(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET),
    github: provider(process.env.GITHUB_CLIENT_ID, process.env.GITHUB_CLIENT_SECRET),
  },

  session: {
    expiresIn: THIRTY_DAYS_SECONDS,
    // Sliding expiry needs to rewrite the cookie, which Server Components cannot do. The database
    // row would be extended while the cookie still ran out, so use a fixed length instead.
    disableSessionRefresh: true,
  },

  account: { updateAccountOnSignIn: false },

  databaseHooks: {
    user: {
      create: {
        /** The gate: nobody gets a user row without a verified and invited email. */
        before: async (user) => {
          // An unverified email proves nothing: anyone can type someone else's address.
          if (!user.emailVerified) {
            throw new APIError("FORBIDDEN", {
              code: "email_not_verified",
              message: "Verify your email with Google or GitHub, then try again.",
            });
          }
          if (!isAdminEmail(user.email) && !(await isEmailInvited(user.email))) {
            throw new APIError("FORBIDDEN", {
              code: "email_not_allowed",
              message: "This email has not been invited.",
            });
          }
        },
      },
    },
    account: {
      create: { before: dropProviderTokens },
      update: { before: dropProviderTokens },
    },
  },

  // The login page reads `?error=<code>` and shows the matching message.
  onAPIError: { errorURL: "/login" },

  // Lets Server Actions set auth cookies, for example to sign out. Must stay last.
  plugins: [nextCookies()],
});
