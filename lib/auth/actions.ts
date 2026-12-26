"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from ".";
import { requireUserId } from "./session";

/** Deletes the session that the cookie belongs to. It takes no arguments, so it cannot end another. */
export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/login");
}

/** Deletes every session of the signed-in user, so a lost or shared device is signed out too. */
export async function signOutEverywhere(): Promise<void> {
  // An expired session has nothing left to end. This sends it to the login page, not to an error.
  await requireUserId();
  await auth.api.revokeSessions({ headers: await headers() });
  redirect("/login");
}
