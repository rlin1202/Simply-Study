import { ADMIN_EMAIL } from "./env";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { io } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { session, user, userProfiles } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getUserId, requireAccount, requireProfile, requireUserId } from "@/lib/auth/session";

import { authRequest, deleteTestUsers, newProviderUser, signIn } from "./oauth-harness";

// Next only provides headers() and cookies() inside a request, so the test supplies the browser's.
const browser = vi.hoisted(() => ({ cookie: "", timezone: undefined as string | undefined }));

vi.mock("next/cache", () => ({ io: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: browser.cookie }),
  cookies: async () => ({
    get: (name: string) =>
      name === "timezone" && browser.timezone ? { name, value: browser.timezone } : undefined,
  }),
}));

beforeEach(() => {
  browser.cookie = "";
  browser.timezone = undefined;
});
afterEach(deleteTestUsers);

async function signInAs(email?: string) {
  const person = newProviderUser(email ? { email } : {});
  const { cookie } = await signIn("github", person);
  const [{ id }] = await db.select().from(user).where(eq(user.email, person.email));
  return { id, cookie };
}

describe("userId", () => {
  it("is not looked up during a prefetch", async () => {
    // In a prefetch, `io` never resolves.
    let resume!: () => void;
    vi.mocked(io).mockReturnValueOnce(new Promise((resolve) => (resume = resolve)));
    const lookUp = vi.spyOn(auth.api, "getSession");
    const userId = getUserId();
    await vi.waitFor(() => expect(io).toHaveBeenCalled());
    expect(lookUp).not.toHaveBeenCalled();
    resume();
    await userId;
    expect(lookUp).toHaveBeenCalledOnce();
    lookUp.mockRestore();
  });

  it("is the user the cookie belongs to", async () => {
    const userA = await signInAs();
    const userB = await signInAs();

    browser.cookie = userA.cookie;
    expect(await requireUserId()).toBe(userA.id);
    browser.cookie = userB.cookie;
    expect(await requireUserId()).toBe(userB.id);
  });

  it("is refused without a session, with a forged cookie and after expiry", async () => {
    const { id, cookie } = await signInAs();

    expect(await getUserId()).toBeNull();
    await expect(requireUserId()).rejects.toMatchObject({
      digest: expect.stringContaining("/login"),
    });

    // A real token with a different signature.
    browser.cookie = cookie.replace(/(session_token=[^.;]+)\.[^;]+/, "$1.forged");
    expect(browser.cookie).not.toBe(cookie);
    expect(await getUserId()).toBeNull();

    browser.cookie = cookie;
    expect(await getUserId()).toBe(id);
    await db.update(session).set({ expiresAt: new Date(0) }).where(eq(session.userId, id));
    expect(await getUserId()).toBeNull();
  });

  it("stops working as soon as the user signs out", async () => {
    const { cookie } = await signInAs();
    browser.cookie = cookie;
    expect(await getUserId()).not.toBeNull();

    await authRequest("/sign-out", { cookie, body: {} });

    expect(await getUserId()).toBeNull();
  });
});

describe("tenant isolation on the auth routes", () => {
  it("gives User B no way to read or change User A", async () => {
    const userA = await signInAs();
    const userB = await signInAs();
    const [sessionA] = await db.select().from(session).where(eq(session.userId, userA.id));
    const [before] = await db.select().from(user).where(eq(user.id, userA.id));

    const list = await authRequest("/list-sessions", { cookie: userB.cookie });
    const listed = (await list.json()) as { userId: string }[];
    expect(listed.map((row) => row.userId)).toEqual([userB.id]);

    await authRequest("/revoke-session", {
      cookie: userB.cookie,
      body: { token: sessionA.token },
    });
    await authRequest("/update-user", {
      cookie: userB.cookie,
      body: { id: userA.id, userId: userA.id, name: "Changed by B" },
    });

    browser.cookie = userA.cookie;
    expect(await getUserId()).toBe(userA.id);
    expect(await db.select().from(user).where(eq(user.id, userA.id))).toEqual([before]);
  });
});

describe("requireProfile", () => {
  it("creates a student profile with the browser's timezone", async () => {
    const { id, cookie } = await signInAs();
    browser.cookie = cookie;
    browser.timezone = "America/New_York";

    expect(await requireProfile()).toEqual({
      userId: id,
      role: "student",
      timezone: "America/New_York",
      displayName: null,
    });
  });

  it("makes ADMIN_EMAIL an admin", async () => {
    browser.cookie = (await signInAs(ADMIN_EMAIL)).cookie;

    expect(await requireProfile()).toMatchObject({ role: "admin" });
  });

  it("keeps the saved timezone when the browser's changes later", async () => {
    browser.cookie = (await signInAs()).cookie;
    browser.timezone = "America/New_York";
    await requireProfile();

    browser.timezone = "Asia/Tokyo";

    expect(await requireProfile()).toMatchObject({ timezone: "America/New_York" });
  });

  it("creates one profile when several requests arrive together", async () => {
    const { id, cookie } = await signInAs();
    browser.cookie = cookie;

    const profiles = await Promise.all(Array.from({ length: 8 }, () => requireProfile()));

    expect(new Set(profiles.map((profile) => profile.userId))).toEqual(new Set([id]));
    expect(
      await db.select().from(userProfiles).where(eq(userProfiles.userId, id)),
    ).toHaveLength(1);
  });
});

describe("requireAccount", () => {
  it("is complete once the names and username are saved", async () => {
    const { id, cookie } = await signInAs();
    browser.cookie = cookie;
    expect(await requireAccount()).toMatchObject({ username: "", isComplete: false });

    const name = `u_${randomUUID().slice(0, 8)}`;
    const body = { firstName: "Ada", lastName: "Lovelace", username: name };
    const response = await authRequest("/update-user", { cookie, body });

    expect(response.ok).toBe(true);
    const [saved] = await db.select().from(user).where(eq(user.id, id));
    expect(await requireAccount()).toEqual({ ...body, email: saved.email, isComplete: true });
    expect(saved.name).toBe("Ada Lovelace");
  });
});
