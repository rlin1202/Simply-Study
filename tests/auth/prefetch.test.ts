// Next.js needs this before the rest of it is loaded.
import "next/dist/server/node-environment-baseline";

import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { beforeEach, expect, it, vi } from "vitest";

import { EmailDownNotice } from "@/components/auth/email-accounts";
import { isEmailDown } from "@/db/queries/email-status";
import { auth } from "@/lib/auth";
import { getUserId, requireAccount, requireProfile, requireUserId } from "@/lib/auth/session";

vi.mock("@/db/queries/email-status", () => ({ isEmailDown: vi.fn(async () => false) }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

const lookUps = [vi.spyOn(auth.api, "getSession").mockResolvedValue(null), vi.mocked(isEmailDown)];
beforeEach(() => lookUps.forEach((lookUp) => lookUp.mockClear()));

/**
 * Runs `work` the way Next.js does for a prefetch, and returns once it has ended. Next.js ends a
 * prefetch by aborting it, which rejects whatever still waits for `io()`. So no query can come
 * later, as it could after the answer to a real prefetch.
 */
async function duringPrefetch(work: () => Promise<unknown>) {
  const prefetch = new AbortController();
  // Only what `io()` reads. These stores are internal, so an update of Next.js may change them.
  const page = { route: "/" } as never;
  const request = {
    type: "prerender-runtime",
    phase: "render",
    renderSignal: prefetch.signal,
  } as never;
  const result = workAsyncStorage.run(page, () => workUnitAsyncStorage.run(request, work));
  prefetch.abort();
  return Promise.allSettled([result]);
}

it.each([
  ["getUserId", getUserId],
  ["requireUserId", requireUserId],
  ["requireProfile", requireProfile],
  ["requireAccount", requireAccount],
  ["EmailDownNotice", EmailDownNotice],
])("%s asks the database for a visit, but not for a prefetch", async (_, work) => {
  await duringPrefetch(work);
  for (const lookUp of lookUps) expect(lookUp).not.toHaveBeenCalled();

  await Promise.allSettled([work()]);
  expect(lookUps.flatMap((lookUp) => lookUp.mock.calls)).toHaveLength(1);
});
