import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";

import { giveBackAttempt, hasAttemptLeft, takeAttempt } from "@/db/queries/rate-limits";

const HOUR = 3_600_000;
const limit = { action: "test", max: 2, windowMs: HOUR };

afterEach(() => {
  vi.useRealTimers();
});

it("allows attempts again once the window has passed, and counts from the start", async () => {
  const subject = randomUUID();
  const now = Date.now();
  vi.useFakeTimers({ toFake: ["Date"], now });
  const take = () => takeAttempt(limit, subject);
  expect([await take(), await take(), await take()]).toEqual([true, true, false]);
  expect(await hasAttemptLeft(limit, subject)).toBe(false);

  vi.setSystemTime(now + HOUR + 1);
  expect(await hasAttemptLeft(limit, subject)).toBe(true);
  expect([await take(), await take(), await take()]).toEqual([true, true, false]);
});

it("gives back one attempt of one person, and never more than were taken", async () => {
  const [ada, ben] = [randomUUID(), randomUUID()];
  for (const subject of [ada, ada, ben, ben]) await takeAttempt(limit, subject);
  await giveBackAttempt(limit, ada);
  expect(await hasAttemptLeft(limit, ada)).toBe(true);
  expect(await hasAttemptLeft(limit, ben)).toBe(false);

  for (let i = 0; i < 5; i++) await giveBackAttempt(limit, ada);
  const taken = [];
  for (let i = 0; i < 3; i++) taken.push(await takeAttempt(limit, ada));
  expect(taken).toEqual([true, true, false]);
});
