import { randomUUID } from "node:crypto";

import { NAV_ITEMS } from "@/components/shell/nav-items";

import { expect, sessionCookie, test } from "./test";

/**
 * Next.js answers a prefetch without waiting for queries. On Vercel the server may then be paused
 * while it still opens a database connection, and the next visitor's request finds it broken.
 *
 * Better Auth deletes an expired session as soon as it looks it up. So the row shows whether a
 * request reached the database, without counting queries that other tests run at the same time.
 */
test("a prefetch never queries the database", async ({ userPage, user, pool, playwright }) => {
  /** Sends a GET with a new, expired session and tells whether the server looked that up. */
  async function looksUpSession(url: string, headers: Record<string, string>): Promise<boolean> {
    const token = randomUUID();
    await pool.query(
      `INSERT INTO session (id, user_id, token, expires_at) VALUES ($1, $2, $3, now() - interval '1 hour')`,
      [randomUUID(), user.id, token],
    );
    const { name, value } = sessionCookie(token);
    const client = await playwright.request.newContext();
    const response = await client.get(url, {
      headers: { ...headers, cookie: `${name}=${value}` },
      maxRedirects: 0,
    });
    expect(response.status(), url).toBeLessThan(400);
    await client.dispose();

    // The query of a prefetch goes on after the answer, so give it time to arrive.
    const isGone = async () =>
      (await pool.query("SELECT 1 FROM session WHERE token = $1", [token])).rowCount === 0;
    const deadline = Date.now() + 1_000;
    while (Date.now() < deadline) {
      if (await isGone()) return true;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return false;
  }

  // Use the browser's own prefetches, because their headers are internal to Next.js.
  const prefetches = new Map<string, { url: string; headers: Record<string, string> }>();
  userPage.on("request", (request) => {
    const headers = request.headers();
    const isPagePrefetch =
      headers["next-router-prefetch"] && headers["next-router-segment-prefetch"] !== "/_tree";
    if (isPagePrefetch) {
      prefetches.set(new URL(request.url()).pathname, { url: request.url(), headers });
    }
  });
  await userPage.goto("/settings/account");
  const sections = NAV_ITEMS.map((item) => item.href);
  await expect.poll(() => [...prefetches.keys()]).toEqual(expect.arrayContaining(sections));

  const queried = await Promise.all(
    [...prefetches].map(async ([path, { url, headers }]) =>
      (await looksUpSession(url, headers)) ? path : null,
    ),
  );
  expect(queried.filter(Boolean)).toEqual([]);

  // Proves that the check can fail: a real visit does look the session up.
  expect(await looksUpSession(new URL("/tasks", userPage.url()).href, {})).toBe(true);
});
