import "./env";

import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import { account, user } from "@/db/schema";

import { deleteTestUsers, newProviderUser, signIn } from "./oauth-harness";

afterEach(deleteTestUsers);

const usersWithEmail = (email: string) => db.select().from(user).where(eq(user.email, email));

describe.each(["google", "github"] as const)("sign-in with %s", (provider) => {
  it("lets in a verified email", async () => {
    const person = newProviderUser();

    const { location, cookie } = await signIn(provider, person);

    expect(location).toBe("/tasks");
    expect(cookie).toContain("session_token");
    expect(await usersWithEmail(person.email)).toHaveLength(1);
  });

  it("turns away an email that the provider has not verified", async () => {
    const person = newProviderUser({ verified: false });

    const { location, cookie } = await signIn(provider, person);

    expect(location).toMatch(/^\/login\?error=email_not_verified/);
    expect(cookie).not.toContain("session_token");
    expect(await usersWithEmail(person.email)).toHaveLength(0);
  });

  it("keeps the names for /welcome and leaves the username open", async () => {
    const person = newProviderUser({ name: "Ada Lovelace" });
    await signIn(provider, person);

    expect(await usersWithEmail(person.email)).toMatchObject([
      { name: "Ada Lovelace", firstName: "Ada", lastName: "Lovelace", username: null },
    ]);
  });

  it("does not let a name that is too long stop someone from signing in", async () => {
    const { location } = await signIn(provider, newProviderUser({ name: `Ada ${"x".repeat(60)}` }));

    expect(location).toBe("/tasks");
  });

  it("stores no provider tokens", async () => {
    const person = newProviderUser();
    await signIn(provider, person);
    await signIn(provider, person);

    const [{ id }] = await usersWithEmail(person.email);
    const accounts = await db.select().from(account).where(eq(account.userId, id));

    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ accessToken: null, refreshToken: null, idToken: null });
  });
});

describe("one person with two providers", () => {
  it("links both to one user when the email matches", async () => {
    const google = newProviderUser();
    await signIn("google", google);
    await signIn("github", newProviderUser({ email: google.email }));

    const users = await usersWithEmail(google.email);
    expect(users).toHaveLength(1);
    expect(await db.select().from(account).where(eq(account.userId, users[0].id))).toHaveLength(2);
  });

  it("refuses to link an unverified email, which could take over the account", async () => {
    const victim = newProviderUser();
    await signIn("google", victim);

    const attacker = newProviderUser({ email: victim.email, verified: false });
    const { location, cookie } = await signIn("github", attacker);

    expect(location).toMatch(/^\/login\?error=account_not_linked/);
    expect(cookie).not.toContain("session_token");
  });
});
