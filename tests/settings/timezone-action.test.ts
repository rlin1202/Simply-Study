import { beforeEach, expect, it, vi } from "vitest";

import {
  setFocusLengthsAction,
  setMorningEmailAction,
  updateTimezoneAction,
} from "@/app/(app)/settings/preferences/actions";
import { getOrCreateProfile } from "@/db/queries/profiles";

import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => ({
  requireProfile: async () => {
    if (!session.userId) throw new Error("redirect to /login");
    return { userId: session.userId };
  },
}));
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
const profileOf = (userId: string) => getOrCreateProfile(userId, { role: "student", timezone: "UTC" });
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  await Promise.all([profileOf(userA), profileOf(userB)]);
  session.userId = userA;
});

it("changes only the timezone, and only for the user who asks", async () => {
  const before = await profileOf(userA);

  expect(await updateTimezoneAction("Asia/Tokyo")).toEqual({ ok: true });
  expect(await profileOf(userA)).toEqual({ ...before, timezone: "Asia/Tokyo" });
  expect((await profileOf(userB)).timezone).toBe("UTC");
});

it("gives User B no way to change User A's timezone, whatever the argument claims", async () => {
  session.userId = userB;

  expect(await updateTimezoneAction({ userId: userA, timezone: "Asia/Tokyo" })).toMatchObject({
    ok: false,
  });
  await updateTimezoneAction("Asia/Tokyo");
  expect((await profileOf(userA)).timezone).toBe("UTC");
});

it.each(["Mars/Olympus_Mons", "+05:00", "", null])("refuses %j", async (value) => {
  expect(await updateTimezoneAction(value)).toMatchObject({ ok: false });
  expect((await profileOf(userA)).timezone).toBe("UTC");
});

it("does nothing for a signed-out visitor", async () => {
  session.userId = null;
  await expect(updateTimezoneAction("Asia/Tokyo")).rejects.toThrow("/login");
});

it("turns the morning email on only for the user who asks", async () => {
  expect(await setMorningEmailAction(true)).toEqual({ ok: true });
  expect((await profileOf(userA)).morningEmail).toBe(true);
  expect((await profileOf(userB)).morningEmail).toBe(false);
  expect(await setMorningEmailAction({ userId: userB, isOn: true })).toMatchObject({ ok: false });
  expect((await profileOf(userB)).morningEmail).toBe(false);
  // Other tests count who has it on.
  await setMorningEmailAction(false);
});

it("saves the focus lengths only for the user who asks, and only valid ones", async () => {
  const lengths = { plannedWorkMinutes: 50, plannedBreakMinutes: 10, plannedLongBreakMinutes: null };
  const saved = { focusWorkMinutes: 50, focusBreakMinutes: 10, focusLongBreakMinutes: null };
  const before = await profileOf(userB);

  expect(await setFocusLengthsAction({ ...lengths, userId: userB })).toEqual({ ok: true, lengths });
  expect(await profileOf(userA)).toMatchObject(saved);
  expect(await profileOf(userB)).toEqual(before);

  for (const wrong of [{ plannedWorkMinutes: 4 }, { plannedBreakMinutes: 31 }, { plannedLongBreakMinutes: 4 }]) {
    expect(await setFocusLengthsAction({ ...lengths, ...wrong })).toMatchObject({ ok: false });
  }
  expect(await setFocusLengthsAction(null)).toMatchObject({ ok: false });
  expect(await profileOf(userA)).toMatchObject(saved);
});

it("changes only the focus lengths that were sent, so an old tab can't undo another", async () => {
  await setFocusLengthsAction({ plannedBreakMinutes: 10, plannedLongBreakMinutes: null });
  const lengths = { plannedWorkMinutes: 50, plannedBreakMinutes: 10, plannedLongBreakMinutes: null };
  expect(await setFocusLengthsAction({ plannedWorkMinutes: 50 })).toEqual({ ok: true, lengths });
  expect(await setFocusLengthsAction({})).toEqual({ ok: true, lengths });
});
