import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";

import { instant, isOneOf, timestamps } from "./helpers";

// `user`, `session`, `account` and `verification` are read and written by Better Auth.
// Its Drizzle adapter looks fields up by property name (`emailVerified`, `userId`, ...),
// so keep the property names and rename only the SQL columns if you ever need to.

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    /** "First Last". Better Auth requires it, so `lib/auth` derives it from the two below. */
    name: text("name").notNull(),
    // These three stay NULL after a first Google or GitHub sign-in, until /welcome is filled in.
    firstName: text("first_name"),
    lastName: text("last_name"),
    username: text("username").unique(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    ...timestamps(),
  },
  (t) => [
    // Lowercase only, so the unique constraint also covers "Ryan" and "ryan". No "@", so login can
    // tell a username from an email.
    check("user_username_check", sql`${t.username} ~ '^[a-z0-9_]{3,30}$'`),
    // Finds sign-ups that were never verified, without reading everyone else.
    index("user_unverified_created_at_idx")
      .on(t.createdAt)
      .where(sql`NOT ${t.emailVerified}`),
  ],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: instant("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    ...timestamps(),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    providerId: text("provider_id").notNull(),
    accountId: text("account_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: instant("access_token_expires_at"),
    refreshTokenExpiresAt: instant("refresh_token_expires_at"),
    scope: text("scope"),
    // A scrypt hash for `credential` accounts. NULL for Google and GitHub.
    password: text("password"),
    ...timestamps(),
  },
  (t) => [
    unique("account_provider_id_account_id_unique").on(t.providerId, t.accountId),
    index("account_user_id_idx").on(t.userId),
  ],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: instant("expires_at").notNull(),
    ...timestamps(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/**
 * Counts attempts per window. Better Auth adds one row per network and path, and
 * `db/queries/rate-limits.ts` one per account or inbox. It has no owner, so no `user_id`.
 */
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  /** Milliseconds since 1970, which is what Better Auth reads and writes. */
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const USER_ROLES = ["student", "admin"] as const;

// One row per user, keyed by `user_id` itself, so it needs no separate `(user_id, id)` key.
export const userProfiles = pgTable(
  "user_profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: USER_ROLES }).notNull().default("student"),
    // IANA name, such as "America/New_York".
    timezone: text("timezone").notNull().default("UTC"),
    displayName: text("display_name"),
    /** One email in the morning with the tasks that are due. */
    morningEmail: boolean("morning_email").notNull().default(false),
    // For the link that turns the email off without signing in. Never send it to the browser.
    unsubscribeToken: uuid("unsubscribe_token").notNull().unique().defaultRandom(),
    // What a new focus session starts with. The ranges are those of focus_sessions.
    focusWorkMinutes: integer("focus_work_minutes").notNull().default(25),
    focusBreakMinutes: integer("focus_break_minutes").notNull().default(5),
    /** NULL means no long breaks. */
    focusLongBreakMinutes: integer("focus_long_break_minutes").default(15),
  },
  (t) => [
    check("user_profiles_role_check", isOneOf(t.role, USER_ROLES)),
    check("user_profiles_focus_work_minutes_check", sql`${t.focusWorkMinutes} BETWEEN 5 AND 90`),
    check("user_profiles_focus_break_minutes_check", sql`${t.focusBreakMinutes} BETWEEN 1 AND 30`),
    check(
      "user_profiles_focus_long_break_minutes_check",
      sql`${t.focusLongBreakMinutes} BETWEEN 5 AND 60`,
    ),
  ],
);
