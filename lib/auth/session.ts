import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { getOrCreateProfile, type Profile } from "@/db/queries/profiles";

import { auth } from ".";
import { isAdminEmail } from "./admin";
import { parseTimezone, TIMEZONE_COOKIE } from "./timezone";

/*
 * The only source of `userId` for the functions in db/queries. Call these in every page, Server
 * Action and route handler that touches user data, and never accept a user id from the browser.
 *
 * They read cookies, so a component that calls them must be inside <Suspense>.
 */

/** Checks the cookie against the session table. `cache` limits it to one query per page render. */
const getSession = cache(async () => {
  // A prefetch stops here. Next.js answers it without waiting for queries, and Vercel may then
  // pause the server while it still opens a database connection, which fails when it wakes up.
  await io();
  return auth.api.getSession({ headers: await headers() });
});

/** For route handlers, which should answer 401 when this is null. */
export async function getUserId(): Promise<string | null> {
  return (await getSession())?.user.id ?? null;
}

/** For pages and Server Actions. Sends signed-out visitors to the login page. */
export async function requireUserId(): Promise<string> {
  return (await getUserId()) ?? redirect("/login");
}

/** The signed-in user's role, timezone and display name. Creates the profile on first use. */
export const requireProfile = cache(async (): Promise<Profile> => {
  const session = await getSession();
  if (!session) redirect("/login");

  const timezone = (await cookies()).get(TIMEZONE_COOKIE)?.value;
  return getOrCreateProfile(session.user.id, {
    role: isAdminEmail(session.user.email) ? "admin" : "student",
    timezone: parseTimezone(timezone),
  });
});

/** Names, username and email, for /welcome and Settings. Google and GitHub accounts start without a username. */
export async function requireAccount() {
  const session = await getSession();
  if (!session) redirect("/login");

  const { firstName, lastName, username, email } = session.user;
  return {
    firstName: firstName ?? "",
    lastName: lastName ?? "",
    username: username ?? "",
    email,
    isComplete: Boolean(firstName && lastName && username),
  };
}
