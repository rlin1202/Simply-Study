import "./env";

import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";

import { db } from "@/db";
import { session, user } from "@/db/schema";
import { signOut } from "@/lib/auth/actions";

import { deleteTestUsers, invite, newProviderUser, signIn } from "./oauth-harness";

// Next only provides these inside a request.
const browser = vi.hoisted(() => ({ cookie: "" }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: browser.cookie }),
  cookies: async () => ({ set: () => {}, get: () => undefined }),
}));

afterEach(deleteTestUsers);

async function signInNewUser() {
  const person = newProviderUser();
  await invite(person.email);
  const { cookie } = await signIn("github", person);
  const [{ id }] = await db.select().from(user).where(eq(user.email, person.email));
  return { id, cookie };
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
