import { randomUUID } from "node:crypto";

import { NAV_ITEMS } from "@/components/shell/nav-items";

import { expect, sessionCookie, test } from "./test";

/**
 * Next.js answers a prefetch without waiting for queries. On Vercel the server may then be paused
 * while it still opens a database connection, and the next visitor's request finds it broken.
 *
 * Better Auth deletes an expired session as soon as it looks it up. So the row shows whether a
 * request reached the database, without counting queries that other tests run at the same time.
 *
 * Nothing in the browser shows when the server has finished with a prefetch. That no query comes
 * later is proven in tests/auth/prefetch.test.ts. This test checks the browser's real prefetches.
 */
test("a prefetch never queries the database", async ({ userPage, user, pool, playwright }) => {
  /** Sends a GET with a new, expired session. Returns the token of that session. */
  async function visit(url: string, headers: Record<string, string> = {}): Promise<string> {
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
    return token;
  }
  const isLookedUp = async (token: string) =>
    (await pool.query("SELECT 1 FROM session WHERE token = $1", [token])).rowCount === 0;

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

  const tokens = new Map<string, string>();
  for (const [path, { url, headers }] of prefetches) tokens.set(path, await visit(url, headers));

  // The query of a prefetch goes on after the answer, so let real visits go through first. They also
  // prove that the check can fail.
  for (let i = 0; i < 3; i++) {
    const token = await visit(new URL("/tasks", userPage.url()).href);
    await expect.poll(() => isLookedUp(token)).toBe(true);
  }
  const queried: string[] = [];
  for (const [path, token] of tokens) if (await isLookedUp(token)) queried.push(path);
  expect(queried).toEqual([]);
});
