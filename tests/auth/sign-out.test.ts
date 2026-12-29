import "./env";

import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";

import { db } from "@/db";
import { session, user } from "@/db/schema";
import { auth } from "@/lib/auth";
import { signOut, signOutEverywhere } from "@/lib/auth/actions";

import { deleteTestUsers, newProviderUser, signIn } from "./oauth-harness";

// Next only provides these inside a request.
const browser = vi.hoisted(() => ({ cookie: "" }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: browser.cookie }),
  cookies: async () => ({ set: () => {}, get: () => undefined }),
}));

afterEach(deleteTestUsers);

async function signInNewUser() {
  const person = newProviderUser();
  const { cookie } = await signIn("github", person);
  const [{ id }] = await db.select().from(user).where(eq(user.email, person.email));
  return { id, cookie, person };
}

const sessionsOf = (userId: string) =>
  db.select().from(session).where(eq(session.userId, userId));

it("ends User B's session and leaves User A signed in", async () => {
  const userA = await signInNewUser();
  const userB = await signInNewUser();
  browser.cookie = userB.cookie;

  await expect(signOut()).rejects.toMatchObject({ digest: expect.stringContaining("/login") });

  expect(await sessionsOf(userB.id)).toHaveLength(0);
  expect(await sessionsOf(userA.id)).toHaveLength(1);
});

it("ends all of User B's sessions and leaves User A signed in", async () => {
  const userA = await signInNewUser();
  const userB = await signInNewUser();
  await signIn("github", userB.person);
  expect(await sessionsOf(userB.id)).toHaveLength(2);
  browser.cookie = userB.cookie;

  await expect(signOutEverywhere()).rejects.toMatchObject({
    digest: expect.stringContaining("/login"),
  });

  expect(await sessionsOf(userB.id)).toHaveLength(0);
  expect(await sessionsOf(userA.id)).toHaveLength(1);
});

it("sends someone whose session already ended to the login page", async () => {
  browser.cookie = "";

  await expect(signOutEverywhere()).rejects.toMatchObject({
    digest: expect.stringContaining("/login"),
  });
});

it("doesn't look finished when the database can't end the session", async () => {
  const person = await signInNewUser();
  browser.cookie = person.cookie;
  // Better Auth catches this error, clears the cookie and only logs it.
  const context = await auth.$context;
  vi.spyOn(context.internalAdapter, "deleteSession").mockRejectedValueOnce(new Error("lost"));

  await expect(signOut()).rejects.toMatchObject({
    digest: expect.stringContaining("/login?error=SIGN_OUT_INCOMPLETE"),
  });
  expect(await sessionsOf(person.id)).toHaveLength(1);
});
