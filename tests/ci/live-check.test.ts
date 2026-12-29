import { describe, expect, it } from "vitest";

import { checkLive, judge } from "../../.github/scripts/live-check.mjs";

const NEW = "a".repeat(40);
const OLD = "b".repeat(40);
const working = { status: 200, body: { ok: true, commit: NEW } };
const failing = { status: 503, body: { ok: false, commit: NEW } };
const oldVersion = { status: 200, body: { ok: true, commit: OLD } };

describe("judge", () => {
  it.each([
    ["the old version", oldVersion],
    ["a version without this address", { status: 404, body: null }],
    ["no answer", { status: 0, body: null }],
    ["a version that doesn't name its commit", { status: 200, body: { ok: true, commit: null } }],
  ])("keeps waiting for %s", (_, answer) => {
    expect(judge(answer, NEW)).toBe("waiting");
  });

  it("passes only a new version that reaches its database", () => {
    expect(judge(working, NEW)).toBe("working");
    expect(judge(failing, NEW)).toBe("failing");
    expect(judge({ ...working, status: 500 }, NEW)).toBe("failing");
    expect(judge({ status: 200, body: { commit: NEW } }, NEW)).toBe("failing");
  });
});

describe("checkLive", () => {
  /** Answers /api/health with each of these in turn, and then with the last one. */
  function check(healths: { status: number; body: object | null }[], signInStatus = 200) {
    let requests = 0;
    let minutes = 0;
    return checkLive({
      commit: NEW,
      now: () => minutes * 60_000,
      pause: async () => void minutes++,
      get: async (path) =>
        path === "/api/auth/ok"
          ? { status: signInStatus, body: null }
          : healths[Math.min(requests++, healths.length - 1)],
    });
  }

  it("waits for the new version and passes when it works", async () => {
    expect(await check([oldVersion, oldVersion, working])).toBeNull();
  });

  it("forgives one failure", async () => {
    expect(await check([failing, working])).toBeNull();
  });

  it("reports a new version without a database", async () => {
    expect(await check([oldVersion, failing])).toContain("can't reach its database");
  });

  it("reports a new version where signing in fails", async () => {
    expect(await check([working], 500)).toContain("signing in doesn't work (HTTP 500)");
  });

  it("says what to turn on when the app doesn't know its commit", async () => {
    const unnamed = { status: 200, body: { ok: true, commit: null } };
    expect(await check([unnamed])).toContain("System Environment Variables");
  });

  it("reports a version that never goes live, instead of passing the old one", async () => {
    expect(await check([oldVersion])).toContain("didn't go live");
  });

  it("stops after 15 minutes, also when each request takes long to fail", async () => {
    let minutes = 0;
    const problem = await checkLive({
      commit: NEW,
      now: () => minutes * 60_000,
      pause: async () => {},
      get: async () => {
        minutes += 0.5;
        return { status: 0, body: null };
      },
    });
    expect(problem).toContain("didn't go live");
    expect(minutes).toBe(15);
  });
});
