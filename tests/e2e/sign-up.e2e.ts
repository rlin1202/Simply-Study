import { createHmac, randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

import { AUTH_SECRET } from "./env";
import { expect, expectAccessible, expectNoSidewaysScroll, newUsername, test } from "./test";

const PASSWORD = "correct horse battery";

/** The server prints the email instead of sending it, so the test signs the same link itself. */
function verificationLink(email: string, userId: string) {
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const content = `${encode({ alg: "HS256" })}.${encode({ email, userId, iat: now, exp: now + 600 })}`;
  const signature = createHmac("sha256", AUTH_SECRET).update(content).digest("base64url");
  const callback = encodeURIComponent("/login?verified=1");
  return `/api/auth/verify-email?token=${content}.${signature}&callbackURL=${callback}`;
}

/** Next.js keeps the page you came from hidden behind the new one, with fields of its own. */
const field = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true }).filter({ visible: true });

function newNetwork() {
  const part = () => Math.floor(Math.random() * 250) + 1;
  return `10.${part()}.${part()}.${part()}`;
}

/** Limits count per network, so each test gets its own address and they cannot use up each other's. */
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": newNetwork() });
});

async function signIn(page: Page, identifier: string, password: string) {
  await field(page, "Username or email").fill(identifier);
  await field(page, "Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function sessionCookieExpiry(page: Page) {
  const cookies = await page.context().cookies();
  return cookies.find(({ name }) => name === "better-auth.session_token")!.expires;
}

test("someone signs up, confirms, signs in and changes a forgotten password", { tag: "@phone" }, async ({
  page,
  pool,
}) => {
  const username = newUsername();
  const email = `${randomUUID()}@example.test`;
  try {
    await page.goto("/login");
    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page.getByRole("heading", { name: "Create an account" })).toBeVisible();

    // An empty form explains what is missing and moves to the first problem.
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(field(page, "First name")).toBeFocused();
    await expect(page.getByText("Enter your first name.")).toBeVisible();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);

    await field(page, "First name").fill("Ada");
    await field(page, "Last name").fill("Lovelace");
    await field(page, "Username").fill(username.toUpperCase());
    await field(page, "Email").fill(email);
    await field(page, "Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    await expectAccessible(page);

    await page.goto("/login");
    await signIn(page, username, PASSWORD);
    await expect(page.getByRole("alert").filter({ hasText: "Confirm your email" })).toBeVisible();

    const { rows } = await pool.query(`SELECT id FROM "user" WHERE email = $1`, [email]);
    await page.goto(verificationLink(email, rows[0].id));
    await expect(page.getByText("Your email is confirmed.")).toBeVisible();
    await expectAccessible(page);
    await signIn(page, username, "not the password");
    await expect(page.getByRole("alert").filter({ hasText: "isn't right" })).toBeVisible();
    await field(page, "Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(field(page, "Password")).toHaveAttribute("type", "text");
    await expect(field(page, "Password")).toHaveValue(PASSWORD);
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
    await page.getByText("Remember me", { exact: true }).click();
    await signIn(page, username, PASSWORD);
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
    // -1 means that the browser drops the cookie when it closes.
    expect(await sessionCookieExpiry(page)).toBe(-1);

    await page.context().clearCookies();
    await page.goto("/forgot-password");
    await expectAccessible(page);
    await field(page, "Email").fill(email);
    await page.getByRole("button", { name: "Send link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    const reset = await pool.query(
      `SELECT identifier FROM verification WHERE value = $1 AND identifier LIKE 'reset-password:%'`,
      [rows[0].id],
    );
    const token = reset.rows[0].identifier.replace("reset-password:", "");
    await page.goto(`/reset-password?token=${token}`);
    await expectAccessible(page);
    await field(page, "New password").fill("a brand new password");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByText("Your password is changed.")).toBeVisible();
    await signIn(page, email, "a brand new password");
    await expect(page).toHaveURL("/");
    const daysLeft = ((await sessionCookieExpiry(page)) - Date.now() / 1000) / 86_400;
    expect(daysLeft).toBeCloseTo(30, 1);
  } finally {
    await pool.query(`DELETE FROM "user" WHERE email = $1`, [email]);
  }
});

test("a username that is taken is explained next to the field", async ({ page, user, pool }) => {
  const { rows } = await pool.query(`SELECT username FROM "user" WHERE id = $1`, [user.id]);
  await page.goto("/sign-up");
  await field(page, "First name").fill("Ada");
  await field(page, "Last name").fill("Lovelace");
  await field(page, "Username").fill(rows[0].username);
  await field(page, "Email").fill(`${randomUUID()}@example.test`);
  await field(page, "Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByText("This username is taken. Try another.")).toBeVisible();
  await expect(field(page, "Username")).toBeFocused();
  await expect(field(page, "Username")).toHaveAttribute("aria-invalid", "true");
});

test("a new Google or GitHub user chooses a username before the app opens", { tag: "@phone" }, async ({
  user,
  userPage: page,
  pool,
}) => {
  await pool.query(`UPDATE "user" SET username = NULL WHERE id = $1`, [user.id]);
  await page.goto("/notes");
  await expect(page).toHaveURL("/welcome");
  await expect(field(page, "First name")).toHaveValue("Test");
  await expectAccessible(page);

  await field(page, "Username").fill(newUsername());
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL("/");
});

test("one network can only ask for ten password links an hour", async ({ page }) => {
  const network = newNetwork();
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    const response = await page.request.post("/api/auth/request-password-reset", {
      data: { email: `${randomUUID()}@example.test` },
      headers: { "x-forwarded-for": network },
    });
    statuses.push(response.status());
  }
  expect(statuses).toEqual([...Array(10).fill(200), 429]);
});
