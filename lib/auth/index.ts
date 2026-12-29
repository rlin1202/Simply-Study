import { APIError, betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins/username";
import { after } from "next/server";

import { authDatabase } from "@/db/auth-adapter";
import { deletePendingSignUps } from "@/db/queries/pending-sign-ups";
import { getTimezone } from "@/db/queries/profiles";
import { takeAttempt } from "@/db/queries/rate-limits";
import { canSendEmail } from "@/lib/email/send";

import {
  sendAlreadyRegistered,
  sendPasswordChanged,
  sendPasswordResetLink,
  sendVerificationLink,
} from "./emails";
import {
  firstNameSchema,
  fullName,
  lastNameSchema,
  normalizeUsername,
  PASSWORD_MAX,
  PASSWORD_MIN,
  signUpSchema,
  usernameSchema,
} from "./input";
import { providerNames, splitName } from "./provider-names";

const HOUR_SECONDS = 60 * 60;
const THIRTY_DAYS_SECONDS = HOUR_SECONDS * 24 * 30;

/**
 * Per email and per username, on top of the limit per network. Someone who guesses from many
 * networks at once gets this many tries with each. They can also use them up and block password sign-in for the
 * real owner for a while, so it is not lower.
 */
const ACCOUNT_LIMIT = { action: "sign-in", max: 20, windowMs: 15 * 60 * 1000 };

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

/** Never rejects: the new password is already saved, and a missing email must not undo that. */
async function tellPasswordChanged({ id, email }: { id: string; email: string }) {
  const changedAt = new Date();
  try {
    const timezone = await getTimezone(id).catch(() => "UTC");
    await sendPasswordChanged(email, changedAt, timezone);
  } catch (error) {
    // Errors from sendEmail never hold the address or the text.
    console.error("The email about a changed password was not sent:", (error as Error).message);
  }
}

/** Checks sign-up and sign-in requests before Better Auth handles them. */
const beforeRequest = createAuthMiddleware(async (ctx) => {
  if (ctx.path === "/sign-up/email") {
    const input = signUpSchema.safeParse(ctx.body);
    if (!input.success) {
      throw new APIError("BAD_REQUEST", {
        code: "INVALID_SIGN_UP",
        message: input.error.issues[0].message,
      });
    }
    await deletePendingSignUps(input.data.email);
    const { firstName, lastName } = input.data;
    return { context: { body: { ...input.data, name: fullName(firstName, lastName) } } };
  }

  if (ctx.path === "/sign-in/social") {
    // Signing in without "Remember me" leaves a cookie that outlives the 24 hours in an open
    // browser. Better Auth would apply it to Google and GitHub too, which have no such choice.
    const { name, attributes } = ctx.context.authCookies.dontRememberToken;
    ctx.setCookie(name, "", { ...attributes, maxAge: 0 });
    return;
  }

  if (ctx.path === "/sign-in/email" || ctx.path === "/sign-in/username") {
    // Read only the field that this path signs in with, in the form that it looks up. Otherwise
    // an extra field or a space would give the same account a fresh set of attempts.
    const account =
      ctx.path === "/sign-in/email"
        ? String(ctx.body?.email).toLowerCase()
        : normalizeUsername(String(ctx.body?.username));
    if (!(await takeAttempt(ACCOUNT_LIMIT, account))) {
      throw new APIError("TOO_MANY_REQUESTS", { message: "Too many attempts. Try again later." });
    }
  }
});

/**
 * `nextCookies`, except while the session is being looked up. If that one is gone, Better Auth
 * clears its cookie, and any cookie that a Server Action writes makes Next.js load the page again.
 * That leads to the login page and takes away what the student was typing. Sessions have a fixed
 * length, so a lookup has no other cookie to write.
 */
function cookiesForActions() {
  const plugin = nextCookies();
  const [after] = plugin.hooks.after;
  return {
    ...plugin,
    hooks: {
      ...plugin.hooks,
      after: [
        { ...after, matcher: (ctx: { path?: string }) => ctx.path !== "/get-session" },
      ],
    },
  };
}

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: authDatabase,

  emailAndPassword: {
    enabled: canSendEmail(),
    // Until the link in the email is opened, the password does not work. This also makes sign-up
    // answer the same for a new and a known email, so it does not reveal who has an account.
    requireEmailVerification: true,
    minPasswordLength: PASSWORD_MIN,
    maxPasswordLength: PASSWORD_MAX,
    onExistingUserSignUp: ({ user }) => sendAlreadyRegistered(user.email),
    sendResetPassword: ({ user, token }) => sendPasswordResetLink(user.email, token),
    resetPasswordTokenExpiresIn: HOUR_SECONDS,
    // A new password should also lock out whoever knew the old one.
    revokeSessionsOnPasswordReset: true,
    onPasswordReset: async ({ user }) => after(tellPasswordChanged(user)),
  },

  emailVerification: {
    sendVerificationEmail: ({ user, url }) =>
      sendVerificationLink(user.email, (user as { username?: string }).username ?? "", url),
    expiresIn: HOUR_SECONDS,
    // The right password on an unverified account sends a new link.
    sendOnSignIn: true,
    // Opening the link only proves who owns the inbox. Signing in still takes the password.
    autoSignInAfterVerification: false,
  },

  // `mapProfileToUser` runs before Better Auth looks for a user with this email. Clearing an
  // unverified sign-up there lets the inbox's real owner in, instead of refusing to link.
  socialProviders: {
    google: {
      ...provider(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET),
      mapProfileToUser: async (profile) => {
        await deletePendingSignUps(profile.email);
        return providerNames(profile.given_name, profile.family_name);
      },
    },
    github: {
      ...provider(process.env.GITHUB_CLIENT_ID, process.env.GITHUB_CLIENT_SECRET),
      mapProfileToUser: async (profile) => {
        if (profile.email) await deletePendingSignUps(profile.email);
        return splitName(profile.name);
      },
    },
  },

  user: {
    additionalFields: {
      firstName: { type: "string", required: false, validator: { input: firstNameSchema } },
      lastName: { type: "string", required: false, validator: { input: lastNameSchema } },
    },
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
        /** Google and GitHub must have verified the email. Sign-up by email verifies it later. */
        before: async (user, ctx) => {
          // An unverified email proves nothing: anyone can type someone else's address.
          if (!user.emailVerified && ctx?.path !== "/sign-up/email") {
            throw new APIError("FORBIDDEN", {
              code: "email_not_verified",
              message: "Verify your email with Google or GitHub, then try again.",
            });
          }
          return { data: { image: null } };
        },
      },
      update: {
        /**
         * Keeps the full name in step with its parts. Better Auth also accepts `name` and `image`
         * by themselves, of any length, so those are dropped.
         */
        before: async (user) => {
          const { firstName, lastName } = user as { firstName?: string; lastName?: string };
          const name = firstName && lastName ? fullName(firstName, lastName) : undefined;
          return { data: { name, image: undefined } };
        },
      },
    },
    account: {
      create: { before: dropProviderTokens },
      update: { before: dropProviderTokens },
    },
  },

  hooks: { before: beforeRequest },

  // Per network (IP address) and path. On top of these, `takeAttempt` limits each account and
  // inbox. Kept in Postgres, because every server instance on Vercel has its own memory.
  rateLimit: {
    storage: "database",
    customRules: {
      "/sign-in/*": { window: 5 * 60, max: 20 },
      "/sign-up/*": { window: HOUR_SECONDS, max: 10 },
      "/request-password-reset": { window: HOUR_SECONDS, max: 10 },
      // Saving a profile says whether a username is taken, like sign-up does.
      "/update-user": { window: 5 * 60, max: 20 },
    },
  },

  advanced: {
    // Sends email after the response. It is not slower for an email that has an account, so the
    // time does not reveal it either.
    backgroundTasks: { handler: (task) => after(task) },
  },

  // Sign-up already says when a username is taken. The first would let bots check them in bulk,
  // and the second would send verification emails without a password. No page uses the third, and
  // it would change a password without the email about it.
  disabledPaths: ["/is-username-available", "/send-verification-email", "/change-password"],

  // The login page reads `?error=<code>` and shows the matching message.
  onAPIError: { errorURL: "/login" },

  plugins: [
    username({
      displayUsername: false,
      usernameNormalization: normalizeUsername,
      usernameValidator: (value) => usernameSchema.safeParse(value).success,
    }),
    // Lets Server Actions set auth cookies, for example to sign out. Must stay last.
    cookiesForActions(),
  ],
});
