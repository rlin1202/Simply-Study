import { createHmac, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";

import { TIMEZONE_COOKIE } from "../../lib/auth/timezone";
import { AUTH_SECRET, BASE_URL } from "./env";

/** These tests write to the database, so refuse anything but a local one. */
function localDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
  const { hostname } = new URL(url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
    throw new Error(`Refusing to run browser tests against "${hostname}".`);
  }
  return url;
}

/** The cookie Better Auth would set: the session token and its signature. */
export function sessionCookie(token: string) {
  const signature = createHmac("sha256", AUTH_SECRET).update(token).digest("base64");
  return {
    name: "better-auth.session_token",
    value: encodeURIComponent(`${token}.${signature}`),
    url: BASE_URL,
    httpOnly: true,
    sameSite: "Lax" as const,
  };
}

/** Opens the form for something new in the calendar. */
export async function chooseNew(page: Page, what: "Event" | "Task" | "Reminder") {
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("menuitem", { name: what }).click();
}

type TestUser = { id: string; sessionToken: string };

export const newUsername = () => `e2e_${randomUUID().replaceAll("-", "").slice(0, 16)}`;

/**
 * `user` is new for every test and is deleted afterwards with all their rows. Google and GitHub
 * cannot be used in a test, so the session is written straight to the database. `userPage` is a
 * page signed in as that user.
 */
export const test = base.extend<{ user: TestUser; userPage: Page }, { pool: Pool }>({
  pool: [
    async ({}, provide) => {
      const pool = new Pool({ connectionString: localDatabaseUrl(), max: 2 });
      await provide(pool);
      await pool.end();
    },
    { scope: "worker" },
  ],
  user: async ({ pool }, provide) => {
    const id = `e2e-${randomUUID()}`;
    const sessionToken = randomUUID();
    await pool.query(
      `INSERT INTO "user" (id, name, first_name, last_name, username, email, email_verified)
       VALUES ($1, 'Test User', 'Test', 'User', $2, $3, true)`,
      [id, newUsername(), `${id}@example.test`],
    );
    await pool.query(
      `INSERT INTO session (id, user_id, token, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')`,
      [randomUUID(), id, sessionToken],
    );
    await provide({ id, sessionToken });
    await pool.query(`DELETE FROM "user" WHERE id = $1`, [id]);
  },
  userPage: async ({ page, user }, provide) => {
    // The login page would have set the timezone. Without it the app is in UTC, where it is already
    // tomorrow in the evening of New York, and tests about today would fail then.
    await page.context().addCookies([
      sessionCookie(user.sessionToken),
      { name: TIMEZONE_COOKIE, value: encodeURIComponent("America/New_York"), url: BASE_URL },
    ]);
    await provide(page);
  },
});

/** Something that is still fading in has low contrast for a moment, which is not a real problem. */
async function finishAnimations(page: Page) {
  await page.evaluate(async () => {
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    // What was just added starts its animation in the next frame.
    await nextFrame();
    await nextFrame();
    const ending = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    // One that is cancelled rejects, for example when its element is removed.
    await Promise.allSettled(ending.map((animation) => animation.finished));
  });
}

/**
 * Fails on any WCAG A or AA problem that axe can detect. It cannot detect all of them.
 *
 * Pass `within` for an open list. Radix hides the page behind it and keeps the focus inside, but
 * axe only sees hidden elements that could still get focus.
 */
export async function expectAccessible(page: Page, within = "html") {
  // Reducing motion cancels what is still closing, and Radix then never removes it from the page.
  await finishAnimations(page);
  // A toast can appear after the wait below, and would then fade in while axe is looking at it.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await finishAnimations(page);
  // Next.js can send the title just after the page. A page that never gets one still fails.
  await expect(page).toHaveTitle(/./);
  const { violations } = await new AxeBuilder({ page })
    .include(within)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id, nodes }) => ({ id, where: nodes.map((n) => n.target) }))).toEqual([]);
}

export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

/** What is typed in a field, also in one with formatting, which is no input element. */
export const typedIn = (field: Locator) =>
  field.evaluate((element) => ("value" in element ? element.value : element.textContent));

/**
 * Lets the server be reached again, but holds every answer until the returned function is called.
 * "Retry sync" goes away with the first save that works, and the automatic retry can be that save. So
 * a test that presses the button has to hold the saves until it has done so.
 */
export async function holdSaves(page: Page, url: string) {
  const pressed = Promise.withResolvers<void>();
  // The newest route wins, so this one replaces a route that refuses the saves.
  await page.route(url, async (route) => {
    await pressed.promise;
    await route.continue();
  });
  return pressed.resolve;
}

export { expect };
