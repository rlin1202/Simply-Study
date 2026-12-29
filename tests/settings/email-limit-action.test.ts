import "../auth/env";

import { afterEach, expect, it, vi } from "vitest";

import { canEmailMeAction } from "@/app/(app)/settings/account/actions";
import { takeAttempt } from "@/db/queries/rate-limits";

import { deleteTestUsers, newProviderUser, signIn } from "../auth/oauth-harness";

// Next only provides these inside a request.
const browser = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: browser.cookie }),
  cookies: async () => ({ set: () => {}, get: () => undefined }),
}));

afterEach(deleteTestUsers);

it("knows when User A's inbox has had enough, and never tells User B", async () => {
  const [userA, userB] = [newProviderUser(), newProviderUser()];
  const cookies = [(await signIn("github", userA)).cookie, (await signIn("github", userB)).cookie];

  browser.cookie = cookies[0];
  // The same limit as in lib/auth/emails.ts. The fifth email still goes out.
  const limit = { action: "email", max: 5, windowMs: 60 * 60 * 1000 };
  for (let sent = 0; sent < 5; sent++) {
    expect(await canEmailMeAction()).toBe(true);
    await takeAttempt(limit, userA.email);
  }
  expect(await canEmailMeAction()).toBe(false);

  browser.cookie = cookies[1];
  expect(await canEmailMeAction()).toBe(true);
  // It takes no argument, and ignores one that a changed request adds.
  expect(await (canEmailMeAction as (email: string) => Promise<boolean>)(userA.email)).toBe(true);
});
