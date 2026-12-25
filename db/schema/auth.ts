import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, unique } from "drizzle-orm/pg-core";

import { instant, isOneOf, timestamps } from "./helpers";

// `user`, `session`, `account` and `verification` are read and written by Better Auth.
// Its Drizzle adapter looks fields up by property name (`emailVerified`, `userId`, ...),
// so keep the property names and rename only the SQL columns if you ever need to.

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  ...timestamps(),
});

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
    // Better Auth's model includes this column. It stays NULL while sign-in is OAuth only.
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

export const allowedEmails = pgTable(
  "allowed_emails",
  {
    email: text("email").primaryKey(),
    invitedByUserId: text("invited_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [check("allowed_emails_email_lowercase_check", sql`${t.email} = lower(${t.email})`)],
);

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
  },
  (t) => [check("user_profiles_role_check", isOneOf(t.role, USER_ROLES))],
);
