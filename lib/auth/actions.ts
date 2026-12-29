"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from ".";
import { requireUserId } from "./session";

/** Deletes the session that the cookie belongs to. It takes no arguments, so it cannot end another. */
export async function signOut(): Promise<void> {
  const request = { headers: await headers() };
  await auth.api.signOut(request);
  // Better Auth clears the cookie even when the database fails, and only logs that. On a shared
  // computer that is right, but it must not look finished. These headers still have the cookie.
  const isEnded = await auth.api.getSession(request).then(
    (session) => session === null,
    () => false,
  );
  redirect(isEnded ? "/login" : "/login?error=SIGN_OUT_INCOMPLETE");
}

/** Deletes every session of the signed-in user, so a lost or shared device is signed out too. */
export async function signOutEverywhere(): Promise<void> {
  // An expired session has nothing left to end. This sends it to the login page, not to an error.
  await requireUserId();
  await auth.api.revokeSessions({ headers: await headers() });
  redirect("/login");
}
