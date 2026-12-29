import { afterEach, expect, it, vi } from "vitest";

import { authProblem, postAuth, requestSignInUrl, TRY_AGAIN, WRONG_ADDRESS } from "@/lib/auth/client";

afterEach(() => vi.unstubAllGlobals());

/** What Better Auth answers is checked in tests/e2e/auth.e2e.ts, on a real other address. */
it("doesn't blame the connection when the app is open at another address", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ code: "INVALID_ORIGIN" }, { status: 403 }));
  expect(authProblem((await postAuth("/sign-in/email", {}))!)).toBe(WRONG_ADDRESS);
  expect(authProblem((await requestSignInUrl("google")).error!)).toBe(WRONG_ADDRESS);
});

it("returns the provider's page", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ url: "https://accounts.example/" }));
  expect(await requestSignInUrl("google")).toEqual({
    error: null,
    data: { url: "https://accounts.example/" },
  });
});

it("blames the connection when there is no answer", async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
  expect(authProblem((await requestSignInUrl("google")).error!)).toBe(TRY_AGAIN);
});
