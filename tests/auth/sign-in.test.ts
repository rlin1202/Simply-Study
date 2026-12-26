import { ADMIN_EMAIL } from "./env";

import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import { account, user } from "@/db/schema";

import { authRequest, deleteTestUsers, invite, newProviderUser, signIn } from "./oauth-harness";

afterEach(deleteTestUsers);

const usersWithEmail = (email: string) => db.select().from(user).where(eq(user.email, email));

describe.each(["google", "github"] as const)("sign-in with %s", (provider) => {
  it("lets in an invited, verified email", async () => {
    const person = newProviderUser();
    await invite(person.email);

    const { location, cookie } = await signIn(provider, person);

    expect(location).toBe("/tasks");
    expect(cookie).toContain("session_token");
    expect(await usersWithEmail(person.email)).toHaveLength(1);
  });

  it("turns away an email that was not invited", async () => {
    const person = newProviderUser();

    const { location, cookie } = await signIn(provider, person);

    expect(location).toMatch(/^\/login\?error=email_not_allowed/);
    expect(cookie).not.toContain("session_token");
    expect(await usersWithEmail(person.email)).toHaveLength(0);
  });

  it("turns away an invited email that the provider has not verified", async () => {
    const person = newProviderUser({ verified: false });
    await invite(person.email);

    const { location, cookie } = await signIn(provider, person);

    expect(location).toMatch(/^\/login\?error=email_not_verified/);
    expect(cookie).not.toContain("session_token");
    expect(await usersWithEmail(person.email)).toHaveLength(0);
  });

  it("stores no provider tokens", async () => {
    const person = newProviderUser();
    await invite(person.email);
    await signIn(provider, person);
    await signIn(provider, person);

    const [{ id }] = await usersWithEmail(person.email);
    const accounts = await db.select().from(account).where(eq(account.userId, id));

    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ accessToken: null, refreshToken: null, idToken: null });
  });
});

describe("allowlist", () => {
  it("ignores the case of the provider's email", async () => {
    const person = newProviderUser();
    await invite(person.email);

    const { location } = await signIn("github", { ...person, email: person.email.toUpperCase() });

    expect(location).toBe("/tasks");
  });

  it("lets in ADMIN_EMAIL without an invitation", async () => {
    const { location } = await signIn("github", newProviderUser({ email: ADMIN_EMAIL }));

    expect(location).toBe("/tasks");
  });
});

describe("one person with two providers", () => {
  it("links both to one user when the email matches", async () => {
    const google = newProviderUser();
    await invite(google.email);
    await signIn("google", google);
    await signIn("github", newProviderUser({ email: google.email }));

    const users = await usersWithEmail(google.email);
    expect(users).toHaveLength(1);
    expect(await db.select().from(account).where(eq(account.userId, users[0].id))).toHaveLength(2);
  });

  it("refuses to link an unverified email, which could take over the account", async () => {
    const victim = newProviderUser();
    await invite(victim.email);
    await signIn("google", victim);

    const attacker = newProviderUser({ email: victim.email, verified: false });
    const { location, cookie } = await signIn("github", attacker);

    expect(location).toMatch(/^\/login\?error=account_not_linked/);
    expect(cookie).not.toContain("session_token");
  });
});

describe("other ways in", () => {
  it("has no email and password sign-up", async () => {
    const { email } = newProviderUser();
    await invite(email);

    const response = await authRequest("/sign-up/email", {
      body: { email, password: "long-enough-password", name: "Test User" },
    });

    expect(response.ok).toBe(false);
    expect(await usersWithEmail(email)).toHaveLength(0);
  });
});
