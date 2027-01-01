import { ADMIN_EMAIL } from "./env";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { account, session, user, userProfiles } from "@/db/schema";
import { isEmailDown, markEmailWorking } from "@/db/queries/email-status";
import type { Email } from "@/lib/email/send";
import { EmailServiceDown } from "@/lib/email/types";

import {
  authRequest,
  cookieHeader,
  deleteTestUsers,
  newEmail,
  newProviderUser,
  signIn,
} from "./oauth-harness";
import { oneJobAtATime } from "../reminders/one-job-at-a-time";

const server = vi.hoisted(() => ({
  outbox: [] as { to: string; subject: string; text: string; html: string }[],
  isDown: false,
  refusesAddress: false,
  afterResponse: [] as Promise<unknown>[],
}));

vi.mock("@/lib/email/send", () => ({
  EmailServiceDown,
  canSendEmail: () => true,
  sendEmail: async (email: Email) => {
    if (server.isDown) throw new EmailServiceDown("Gmail didn't send the email (ETIMEDOUT).");
    if (server.refusesAddress) throw new Error("Gmail didn't send the email (550).");
    server.outbox.push(email);
  },
}));
vi.mock("next/server", () => ({
  after: (task: Promise<unknown>) => void server.afterResponse.push(task),
}));

beforeEach(() => {
  server.outbox.length = 0;
  server.isDown = false;
  server.refusesAddress = false;
});
afterEach(deleteTestUsers);

const PASSWORD = "correct horse battery";
const newUsername = () => `u_${randomUUID().slice(0, 12).replace("-", "")}`;

const newPerson = (overrides: object = {}) => ({
  firstName: "Ada",
  lastName: "Lovelace",
  username: newUsername(),
  email: newEmail(),
  password: PASSWORD,
  ...overrides,
});

/** Posts and waits for the emails too, which are sent after the response. */
async function post(path: string, body: object) {
  const response = await authRequest(path, { body });
  await Promise.all(server.afterResponse.splice(0));
  return response;
}

const signUp = (person: ReturnType<typeof newPerson>) =>
  post("/sign-up/email", { ...person, name: "ignored", callbackURL: "/ignored" });

function linkIn(email: Email | undefined) {
  const url = new URL(email?.text.match(/https?:\S+/)?.[0] ?? "");
  return `${url.pathname.replace("/api/auth", "")}${url.search}`;
}

/** Opens the link in the newest email and returns where it leads. */
const openLink = async (email = server.outbox.at(-1)) =>
  (await authRequest(linkIn(email))).headers.get("location");

async function signUpAndVerify(overrides: object = {}) {
  const person = newPerson(overrides);
  await signUp(person);
  await openLink();
  return person;
}

const findUser = async (email: string) =>
  (await db.select().from(user).where(eq(user.email, email))).at(0);

const errorCode = async (response: Response) => ((await response.json()) as { code: string }).code;

describe("sign-up", () => {
  it("creates an account that works only after the email is confirmed", async () => {
    const person = newPerson();
    const { email, password } = person;

    const response = await signUp(person);
    expect(response.ok).toBe(true);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await findUser(email)).toMatchObject({
      name: "Ada Lovelace",
      username: person.username,
      emailVerified: false,
    });

    const early = await post("/sign-in/email", { email, password });
    expect(early.status).toBe(403);
    expect(await errorCode(early)).toBe("EMAIL_NOT_VERIFIED");

    expect(await openLink()).toBe("/login?verified=1");
    expect((await post("/sign-in/email", { email, password })).ok).toBe(true);
  });

  it("sends the link again when an unconfirmed person signs in", async () => {
    const { email, password } = newPerson();
    await signUp(newPerson({ email }));
    server.outbox.length = 0;

    await post("/sign-in/email", { email, password: "not the password" });
    expect(server.outbox).toHaveLength(0);
    await post("/sign-in/email", { email, password });
    expect(server.outbox).toHaveLength(1);
    expect(await openLink()).toBe("/login?verified=1");
  });

  it("stores a hash instead of the password", async () => {
    const { email } = await signUpAndVerify();

    const { id } = (await findUser(email))!;
    const [{ password }] = await db.select().from(account).where(eq(account.userId, id));
    expect(password).toBeTruthy();
    expect(password).not.toContain(PASSWORD);
  });

  it("refuses a username that is taken, whatever its case", async () => {
    const { username } = await signUpAndVerify();
    const second = newPerson({ username: username.toUpperCase() });

    const response = await signUp(second);

    expect(await errorCode(response)).toBe("USERNAME_IS_ALREADY_TAKEN");
    expect(await findUser(second.email)).toBeUndefined();
  });

  it.each([{ username: "a@b.c" }, { username: "ab" }, { password: "short" }, { firstName: " " }])(
    "checks the rules on the server: %j",
    async (invalid) => {
      const person = newPerson(invalid);

      expect((await signUp(person)).status).toBe(400);
      expect(await findUser(person.email)).toBeUndefined();
    },
  );

  it("answers the same for an email that has an account, and tells only its owner", async () => {
    const existing = await signUpAndVerify();
    const known = await signUp(newPerson({ email: existing.email }));
    expect(server.outbox.at(-1)).toMatchObject({
      to: existing.email,
      subject: "You already have a Simply Study account",
    });
    const unknown = await signUp(newPerson());

    expect(known.status).toBe(unknown.status);
    const [knownBody, unknownBody] = [await known.json(), await unknown.json()];
    expect(Object.keys(knownBody.user).sort()).toEqual(Object.keys(unknownBody.user).sort());
    expect(await findUser(existing.email)).toMatchObject({ username: existing.username });
  });

  it("never puts the typed names in an email, because they could carry an advert", async () => {
    await signUp(newPerson({ firstName: "Win", lastName: "at http://spam.example" }));

    expect(server.outbox).toHaveLength(1);
    expect(JSON.stringify(server.outbox)).not.toContain("spam");
  });

  it("gives ADMIN_EMAIL nothing before the email is confirmed", async () => {
    await signUp(newPerson({ email: ADMIN_EMAIL }));

    const response = await post("/sign-in/email", { email: ADMIN_EMAIL, password: PASSWORD });

    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});

describe("a sign-up that was never confirmed", () => {
  it("is replaced by a newer one, and its link stops working", async () => {
    const attacker = newPerson();
    await signUp(attacker);
    const [attackersEmail] = server.outbox;
    const owner = newPerson({ email: attacker.email });
    await signUp(owner);

    expect(await openLink(attackersEmail)).toMatch(/error=INVALID_TOKEN/);
    expect(await openLink()).toBe("/login?verified=1");
    expect(await findUser(owner.email)).toMatchObject({ username: owner.username });
  });

  it("does not block the owner from using Google, and its password is gone", async () => {
    const attacker = newPerson();
    await signUp(attacker);

    const { location } = await signIn("google", newProviderUser({ email: attacker.email }));

    expect(location).toBe("/");
    const { email, password } = attacker;
    expect((await post("/sign-in/email", { email, password })).status).toBe(401);
  });

  it("frees its username after a day", async () => {
    const old = newPerson();
    await signUp(old);
    const { username } = old;
    expect(await errorCode(await signUp(newPerson({ username })))).toBe(
      "USERNAME_IS_ALREADY_TAKEN",
    );

    const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await db.update(user).set({ createdAt: yesterday }).where(eq(user.email, old.email));

    expect((await signUp(newPerson({ username }))).ok).toBe(true);
  });

  it("is the only thing that is replaced: a confirmed account stays", async () => {
    const person = await signUpAndVerify();
    const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await db.update(user).set({ createdAt: yesterday }).where(eq(user.email, person.email));
    const before = await findUser(person.email);

    await signUp(newPerson({ email: person.email }));

    expect(await findUser(person.email)).toEqual(before);
  });
});

describe("sign-in", () => {
  it("works with the username or the email, in any case", async () => {
    const { username, email, password } = await signUpAndVerify();

    for (const response of [
      await post("/sign-in/username", { username: username.toUpperCase(), password }),
      await post("/sign-in/email", { email: email.toUpperCase(), password }),
    ]) {
      expect(response.ok).toBe(true);
      expect(cookieHeader(response)).toContain("session_token");
    }
  });

  it("answers the same for a wrong password and an unknown account", async () => {
    const { username, email } = await signUpAndVerify();
    const password = "not the password";

    const answers = await Promise.all(
      [
        await post("/sign-in/email", { email, password }),
        await post("/sign-in/email", { email: newEmail(), password }),
      ].map(async (response) => [response.status, await response.json()]),
    );
    expect(answers[0]).toEqual(answers[1]);

    const byName = await post("/sign-in/username", { username, password });
    const unknownName = await post("/sign-in/username", { username: newUsername(), password });
    expect([byName.status, await byName.json()]).toEqual([
      unknownName.status,
      await unknownName.json(),
    ]);
  });

  it("stops guesses at one account after 20 tries", async () => {
    const email = newEmail();
    const guess = () => post("/sign-in/email", { email, password: "a wrong guess" });

    const statuses = (await Promise.all(Array.from({ length: 25 }, guess))).map((r) => r.status);

    expect(statuses.filter((status) => status === 401)).toHaveLength(20);
    expect(statuses.filter((status) => status === 429)).toHaveLength(5);
  });

  it("counts every way of writing one username together", async () => {
    const username = newUsername();
    const spellings = [username, ` ${username}`, `${username}\t`, username.toUpperCase()];
    const guess = (_: unknown, i: number) =>
      post("/sign-in/username", {
        username: spellings[i % spellings.length],
        // This path ignores the email, so it must not count under it either.
        email: newEmail(),
        password: "a wrong guess",
      });

    const statuses = (await Promise.all(Array.from({ length: 24 }, guess))).map((r) => r.status);

    expect(statuses.filter((status) => status === 429)).toHaveLength(4);
  });

  it("joins Google to the same account when both have confirmed the email", async () => {
    const person = await signUpAndVerify();

    await signIn("google", newProviderUser({ email: person.email }));

    const found = (await findUser(person.email))!;
    expect(found).toMatchObject({ username: person.username });
    const accounts = await db.select().from(account).where(eq(account.userId, found.id));
    expect(accounts.map((row) => row.providerId).sort()).toEqual(["credential", "google"]);
  });
});

describe("Remember me", () => {
  const HOUR = 60 * 60 * 1000;
  const sessionCookie = (response: Response) =>
    response.headers.getSetCookie().find((cookie) => cookie.includes("session_token="))!;

  /** Signs in and returns the cookie, plus how many hours the session in the database lasts. */
  async function signInWith(path: string, body: object) {
    const { email, username } = await signUpAndVerify();
    const account = path === "/sign-in/email" ? { email } : { username };
    const response = await post(path, { ...account, password: PASSWORD, ...body });
    const { id } = (await findUser(email))!;
    const [{ expiresAt }] = await db.select().from(session).where(eq(session.userId, id));
    const hours = Math.round((expiresAt.getTime() - Date.now()) / HOUR);
    return { response, cookie: sessionCookie(response), hours };
  }

  it.each(["/sign-in/email", "/sign-in/username"])("decides how long %s lasts", async (path) => {
    const ticked = await signInWith(path, { rememberMe: true });
    expect(ticked.hours).toBe(30 * 24);
    expect(ticked.cookie).toContain(`Max-Age=${30 * 24 * 60 * 60}`);

    // Without an age, the browser drops the cookie when it closes.
    const unticked = await signInWith(path, { rememberMe: false });
    expect(unticked.hours).toBe(24);
    expect(unticked.cookie).not.toMatch(/Max-Age|Expires/i);
  });

  it("stays unticked when the profile is saved", async () => {
    const { response } = await signInWith("/sign-in/email", { rememberMe: false });

    const saved = await authRequest("/update-user", {
      cookie: cookieHeader(response),
      body: { firstName: "Grace", lastName: "Hopper" },
    });

    expect(saved.ok).toBe(true);
    expect(sessionCookie(saved)).not.toMatch(/Max-Age|Expires/i);
  });

  it("does not carry over to Google and GitHub", async () => {
    const { response } = await signInWith("/sign-in/email", { rememberMe: false });
    expect(cookieHeader(response)).toContain("dont_remember=");

    const start = await authRequest("/sign-in/social", {
      cookie: cookieHeader(response),
      body: { provider: "google", callbackURL: "/" },
    });

    expect(start.ok).toBe(true);
    expect(start.headers.getSetCookie().join("\n")).toMatch(/dont_remember=;.*Max-Age=0/);
  });
});

describe("password reset", () => {
  const resetTokenFor = async (email: string) => {
    await post("/request-password-reset", { email });
    return new URL(`http://x${linkIn(server.outbox.at(-1))}`).searchParams.get("token");
  };

  it("replaces the password, ends every session and works once", async () => {
    const { email } = await signUpAndVerify();
    await post("/sign-in/email", { email, password: PASSWORD });
    const { id } = (await findUser(email))!;

    const token = await resetTokenFor(email);
    const newPassword = "a brand new password";
    expect((await post("/reset-password", { token, newPassword })).ok).toBe(true);

    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(0);
    expect((await post("/sign-in/email", { email, password: PASSWORD })).status).toBe(401);
    expect((await post("/sign-in/email", { email, password: newPassword })).ok).toBe(true);
    expect((await post("/reset-password", { token, newPassword })).status).toBe(400);
  });

  it("tells the owner afterwards, in their own time and without a limit", async () => {
    const { email } = await signUpAndVerify();
    const { id } = (await findUser(email))!;
    await db.insert(userProfiles).values({ userId: id, timezone: "America/New_York" });
    let token: string | null = null;
    // Uses up the limit of this inbox, which must not hide the change.
    for (let i = 0; i < 6; i++) token = await resetTokenFor(email);

    await post("/reset-password", { token, newPassword: "a brand new password" });

    const notice = server.outbox.at(-1)!;
    expect(notice).toMatchObject({ to: email, subject: "Your Simply Study password was changed" });
    expect(notice.text).toMatch(/\d{4} at \d{1,2}:\d{2} [AP]M, New York time\. Every device/);
    expect(new URL(notice.text.match(/https?:\S+/)![0]).pathname).toBe("/forgot-password");
  });

  it("sends no notice when the link was wrong", async () => {
    const body = { token: "made-up", newPassword: "a brand new password" };
    expect((await post("/reset-password", body)).status).toBe(400);
    expect(server.outbox).toEqual([]);
  });

  it("keeps the new password when the notice can't be sent", async () => {
    const { email } = await signUpAndVerify();
    const token = await resetTokenFor(email);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    server.isDown = true;

    const newPassword = "a brand new password";
    expect((await post("/reset-password", { token, newPassword })).ok).toBe(true);

    expect((await post("/sign-in/email", { email, password: newPassword })).ok).toBe(true);
    expect(logged).toHaveBeenCalledOnce();
    expect(JSON.stringify(logged.mock.calls)).not.toContain(email);
    logged.mockRestore();
  });

  it("is the only way to change a password, so the notice can't be skipped", async () => {
    const { email } = await signUpAndVerify();
    const cookie = cookieHeader(await post("/sign-in/email", { email, password: PASSWORD }));
    const body = { currentPassword: PASSWORD, newPassword: "a brand new password" };

    expect((await authRequest("/change-password", { cookie, body })).status).toBe(404);
  });

  it("answers the same for an unknown email and sends nothing", async () => {
    const { email } = await signUpAndVerify();
    const known = await post("/request-password-reset", { email });
    server.outbox.length = 0;
    const unknown = await post("/request-password-reset", { email: newEmail() });

    expect([known.status, await known.json()]).toEqual([unknown.status, await unknown.json()]);
    expect(server.outbox).toEqual([]);
  });

  it("sends at most five emails an hour to one inbox", async () => {
    const { email } = await signUpAndVerify();
    for (let i = 0; i < 8; i++) await post("/request-password-reset", { email });

    expect(server.outbox.filter(({ to }) => to === email)).toHaveLength(5);
  });
});

describe("fields that the app does not use", () => {
  it("ignores a picture and a separate full name, at sign-up and later", async () => {
    const image = "x".repeat(100_000);
    const { email } = await signUpAndVerify({ image });
    const before = await findUser(email);
    expect(before!.image).toBeNull();

    const cookie = cookieHeader(await post("/sign-in/email", { email, password: PASSWORD }));
    const body = { image, name: "x".repeat(100_000) };
    expect((await authRequest("/update-user", { cookie, body })).ok).toBe(true);
    expect(await findUser(email)).toMatchObject({ image: null, name: before!.name });
  });
});

describe("tenant isolation", () => {
  it("does not let User B take User A's username or change User A", async () => {
    const userA = await signUpAndVerify();
    const userB = await signUpAndVerify();
    const before = await findUser(userA.email);
    const signedIn = await post("/sign-in/email", { email: userB.email, password: PASSWORD });

    const response = await authRequest("/update-user", {
      cookie: cookieHeader(signedIn),
      body: { id: before!.id, username: userA.username, firstName: "Changed", lastName: "By B" },
    });

    expect(await errorCode(response)).toBe("USERNAME_IS_ALREADY_TAKEN");
    expect(await findUser(userA.email)).toEqual(before);
    expect(await findUser(userB.email)).toMatchObject({ username: userB.username });
  });
});

describe("while emails can't be sent", () => {
  // The app remembers that in one row for everyone, and the tests of the job change it too.
  oneJobAtATime();
  beforeEach(markEmailWorking);
  afterEach(markEmailWorking);

  /** The sixth email within an hour is not sent, so this counts what is left of the five. */
  async function emailsLeft(email: string) {
    server.outbox.length = 0;
    for (let i = 0; i < 6; i++) await post("/request-password-reset", { email });
    return server.outbox.length;
  }

  it("says so to everyone, until an email gets through", async () => {
    const { email } = await signUpAndVerify();
    expect(await isEmailDown()).toBe(false);

    server.isDown = true;
    expect((await post("/request-password-reset", { email })).ok).toBe(true);
    expect(await isEmailDown()).toBe(true);

    server.isDown = false;
    await post("/request-password-reset", { email });
    expect(await isEmailDown()).toBe(false);
  });

  it("forgets a failure after an hour, when nobody knows whether it lasts", async () => {
    const { email } = await signUpAndVerify();
    server.isDown = true;
    await post("/request-password-reset", { email });

    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 59 * 60 * 1000);
    expect(await isEmailDown()).toBe(true);
    clock.mockReturnValue(now + 61 * 60 * 1000);
    expect(await isEmailDown()).toBe(false);
    clock.mockRestore();
  });

  it("gives back the attempts, so they don't use up the five per hour", async () => {
    const { email } = await signUpAndVerify();
    server.isDown = true;
    for (let i = 0; i < 6; i++) await post("/request-password-reset", { email });

    server.isDown = false;
    // The email that confirmed the account was the first of the five.
    expect(await emailsLeft(email)).toBe(4);
  });

  it("counts a refused address, and doesn't tell everyone about it", async () => {
    const { email } = await signUpAndVerify();
    server.refusesAddress = true;
    for (let i = 0; i < 2; i++) await post("/request-password-reset", { email });
    expect(await isEmailDown()).toBe(false);

    server.refusesAddress = false;
    expect(await emailsLeft(email)).toBe(2);
  });
});
