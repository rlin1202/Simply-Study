"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from ".";

/** Deletes the session that the cookie belongs to. It takes no arguments, so it cannot end another. */
export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/login");
}
