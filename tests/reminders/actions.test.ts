import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createReminderAction,
  deleteReminderAction,
  finishReminderAction,
  loadRemindersAction,
  unfinishReminderAction,
  updateReminderAction,
} from "@/app/(app)/reminders/actions";
import { db } from "@/db";
import { lockForUser } from "@/db/locks";
import { listReminders } from "@/db/queries/own-reminders";
import { reminders } from "@/db/schema";
import { NO_REPEAT } from "@/lib/calendar/repeat";
import { MAX_PER_USER } from "@/lib/storage-limits";

import { collide } from "../db/race";
import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => session.userId,
  requireUserId: async () => {
    if (!session.userId) throw new Error("redirect to /login");
    return session.userId;
  },
}));
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
let userA: string;
let userB: string;

const at = (time: string) => new Date(`2027-01-04T${time}:00Z`);
const setClock = (now: Date) => vi.setSystemTime(now);

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
  // Only the clock, or the database would never answer.
  vi.useFakeTimers({ toFake: ["Date"], now: at("08:00") });
});
afterEach(() => vi.useRealTimers());

const daily = { ...NO_REPEAT, kind: "daily" };
const values = (extra: object = {}) => ({
  title: "Take a break",
  day: "2027-01-04",
  time: "09:00",
  repeat: daily,
  timeZone: "UTC",
  byEmail: false,
  ...extra,
});
const list = (userId = userA) => listReminders(userId, new Date());
async function add(extra?: object) {
  const added = await createReminderAction(values(extra));
  const reminders = await list();
  expect(reminders.map(({ id }) => ({ ok: true, data: id }))).toContainEqual(added);
  return reminders[0];
}

describe("tenant isolation", () => {
  it("gives User B no way to see, change or delete User A's reminder", async () => {
    const { id, version } = await add();
    setClock(at("09:00"));
    const before = await list();
    expect(await loadRemindersAction()).toEqual({ reminders: before, loadedAt: at("09:00") });

    session.userId = userB;
    expect(await list(userB)).toEqual([]);
    expect(await loadRemindersAction()).toMatchObject({ reminders: [] });
    expect(await updateReminderAction(id, values({ title: "Mine" }), version)).toMatchObject({ ok: false });
    expect(await finishReminderAction(id, at("09:00"))).toMatchObject({ ok: false });
    expect(await deleteReminderAction(id)).toMatchObject({ ok: false });
    expect(await list()).toEqual(before);

    session.userId = userA;
    await finishReminderAction(id, at("09:00"));
    session.userId = userB;
    expect(await unfinishReminderAction(id, at("09:00"))).toMatchObject({ ok: false });
    expect((await list())[0].due).toBeNull();
  });

  it("refuses a visitor who is signed out, without losing what a form has", async () => {
    const { id, version } = await add();
    session.userId = null;
    const signedOut = { ok: false, error: expect.stringContaining("signed out") };
    expect(await createReminderAction(values())).toMatchObject(signedOut);
    expect(await loadRemindersAction()).toBeNull();
    expect(await updateReminderAction(id, values(), version)).toMatchObject(signedOut);
    await expect(finishReminderAction(id, at("09:00"))).rejects.toThrow("/login");
    await expect(unfinishReminderAction(id, at("09:00"))).rejects.toThrow("/login");
    await expect(deleteReminderAction(id)).rejects.toThrow("/login");
    expect(await list()).toHaveLength(1);
  });
});

it("is due from its time on, until Done, and comes back the next day", async () => {
  const { id } = await add();
  expect((await list())[0]).toMatchObject({ due: null, repeat: { kind: "daily" } });
  setClock(at("09:00"));
  expect((await list())[0].due).toEqual(at("09:00"));

  expect(await finishReminderAction(id, at("09:00"))).toMatchObject({ ok: true });
  // A second click that was already on its way is no error.
  expect(await finishReminderAction(id, at("09:00"))).toMatchObject({ ok: true });
  expect((await list())[0].due).toBeNull();
  expect(await unfinishReminderAction(id, at("09:00"))).toMatchObject({ ok: true });
  expect((await list())[0].due).toEqual(at("09:00"));

  // Three days later there is one to deal with, not three.
  setClock(new Date("2027-01-07T12:00Z"));
  expect((await list())[0].due).toEqual(new Date("2027-01-07T09:00Z"));
  await finishReminderAction(id, new Date("2027-01-07T09:00Z"));
  // Done for an older day doesn't bring the newer one back.
  expect(await finishReminderAction(id, at("09:00"))).toMatchObject({ ok: true });
  expect((await list())[0].due).toBeNull();
});

it("can't be done before its time, or for a time it doesn't have", async () => {
  const { id } = await add();
  expect(await finishReminderAction(id, at("09:00"))).toMatchObject({ ok: false });
  // The clock of the student's device is a little fast.
  setClock(at("08:56"));
  expect(await finishReminderAction(id, at("09:00"))).toMatchObject({ ok: true });
  // Otherwise that device would show it as due again.
  const [{ due, upcoming }] = await list();
  expect(due).toBeNull();
  expect(upcoming[0].getTime()).toBeGreaterThan(at("09:00").getTime());
  expect(await unfinishReminderAction(id, at("09:00"))).toMatchObject({ ok: true });
  setClock(at("12:00"));
  expect(await finishReminderAction(id, at("10:00"))).toMatchObject({ ok: false });
  expect((await list())[0].due).toEqual(at("09:00"));
});

it("lists due ones first, then the next ones, then finished ones", async () => {
  await add({ title: "Later", time: "11:00" });
  await add({ title: "Finished", time: "08:30", repeat: NO_REPEAT });
  await add({ title: "Due" });
  await add({ title: "Soon", time: "10:00" });
  setClock(at("09:30"));
  const finished = (await list()).find(({ title }) => title === "Finished")!;
  await finishReminderAction(finished.id, at("08:30"));
  expect((await list()).map(({ title }) => title)).toEqual(["Due", "Soon", "Later", "Finished"]);
});

describe("editing", () => {
  it("keeps what is due when only the title changes, and drops it with a new time", async () => {
    const { id, version } = await add({ repeat: NO_REPEAT });
    setClock(at("10:00"));
    expect(
      await updateReminderAction(id, values({ title: "Call home", repeat: NO_REPEAT }), version),
    ).toMatchObject({ ok: true });
    const [renamed] = await list();
    expect(renamed).toMatchObject({ title: "Call home", due: at("09:00") });

    expect(await updateReminderAction(id, values({ time: "09:30" }), renamed.version)).toMatchObject({ ok: true });
    expect((await list())[0]).toMatchObject({ due: null, upcoming: expect.arrayContaining([new Date("2027-01-05T09:30Z")]) });
  });

  it("stays due when only the last day changes", async () => {
    const { id, version } = await add();
    setClock(at("10:00"));
    const repeat = { ...daily, until: "2027-02-01" };
    expect(await updateReminderAction(id, values({ repeat }), version)).toMatchObject({ ok: true });
    expect((await list())[0]).toMatchObject({ due: at("09:00"), repeat });
  });

  it("saves nothing over a change from another tab", async () => {
    const { id, version } = await add();
    await updateReminderAction(id, values({ title: "First" }), version);
    for (const seen of [version, undefined, { version }]) {
      expect(await updateReminderAction(id, values({ title: "Second" }), seen)).toMatchObject({
        ok: false,
        error: expect.stringContaining("another tab"),
      });
    }
    expect((await list())[0].title).toBe("First");
  });
});

describe("without a time", () => {
  const onDay = (extra: object = {}) => values({ time: "", repeat: NO_REPEAT, ...extra });

  it("comes at 9 AM, and is due right away when that is already over today", async () => {
    await createReminderAction(onDay());
    expect((await list())[0]).toMatchObject({ isAllDay: true, due: null, upcoming: [at("09:00")] });
    setClock(at("22:00"));
    await createReminderAction(onDay({ title: "Added late" }));
    expect((await list()).map(({ title, due }) => [title, due])).toEqual([
      ["Added late", at("09:00")],
      ["Take a break", at("09:00")],
    ]);
  });

  it("refuses a day that is over, on the clock of the student", async () => {
    // It is still January 3 in New York.
    setClock(at("04:00"));
    const newYork = (day: string) => onDay({ day, timeZone: "America/New_York" });
    expect(await createReminderAction(newYork("2027-01-02"))).toMatchObject({ ok: false, field: "day" });
    expect(await createReminderAction(newYork("2027-01-03"))).toMatchObject({ ok: true });
  });

  it("can lose its time in an edit, and is due then if its day has come", async () => {
    const { id, version } = await add({ time: "20:00", repeat: NO_REPEAT });
    setClock(at("12:00"));
    expect(await updateReminderAction(id, onDay(), version)).toMatchObject({ ok: true });
    expect((await list())[0]).toMatchObject({ isAllDay: true, due: at("09:00") });
  });

  it("stays done when only the last day changes", async () => {
    const { id } = await add({ time: "" });
    setClock(at("12:00"));
    await finishReminderAction(id, at("09:00"));
    const [{ version }] = await list();
    const repeat = { ...daily, until: "2027-02-01" };
    expect(await updateReminderAction(id, onDay({ repeat }), version)).toMatchObject({ ok: true });
    expect((await list())[0]).toMatchObject({ due: null, repeat });
  });
});

describe("refuses", () => {
  it.each([
    [{ title: "  " }, "title"],
    [{ title: "a\0b" }, "title"],
    [{ title: "a".repeat(501) }, "title"],
    [{ day: "2027-02-30" }, "day"],
    [{ time: "9" }, "time"],
    [{ timeZone: "Mars/Base" }, "timeZone"],
    [{ repeat: { ...daily, kind: "hourly" } }, "repeat"],
    [{ repeat: { ...daily, until: "2027-01-03" } }, "until"],
    [{ time: "07:59", repeat: NO_REPEAT }, "time"],
    [{ day: "2027-01-01", repeat: { ...daily, until: "2027-01-03" } }, "until"],
    // The clocks skip 2:30 AM on this day in New York.
    [{ day: "2027-03-14", time: "02:30", timeZone: "America/New_York" }, "time"],
  ])("%j", async (extra, field) => {
    expect(await createReminderAction(values(extra))).toMatchObject({ ok: false, field });
    const { id, version } = await add();
    expect(await updateReminderAction(id, values(extra), version)).toMatchObject({ ok: false, field });
    expect(await list()).toHaveLength(1);
  });

  it.each([undefined, 1, "x", { id: "x" }, randomUUID()])("%j as a reminder", async (id) => {
    expect(await updateReminderAction(id, values(), "")).toMatchObject({ ok: false });
    expect(await finishReminderAction(id, at("09:00"))).toMatchObject({ ok: false });
    expect(await unfinishReminderAction(id, at("09:00"))).toMatchObject({ ok: false });
    expect(await deleteReminderAction(id)).toMatchObject({ ok: false });
  });

  it.each([undefined, "2027-01-04T09:00:00Z", new Date(NaN), 0, new Date(8.64e15), new Date("0000-01-01")])("%j as a time", async (due) => {
    const { id } = await add();
    setClock(at("10:00"));
    expect(await finishReminderAction(id, due)).toMatchObject({ ok: false });
    expect(await unfinishReminderAction(id, due)).toMatchObject({ ok: false });
  });
});

it("keeps to the limit when many are added at once", async () => {
  await db.insert(reminders).values(
    Array.from({ length: MAX_PER_USER.reminders - 1 }, () => ({ userId: userA, title: "Old", startsAt: at("09:00"), timezone: "UTC" })),
  );
  const results = await collide(
    (tx) => lockForUser(tx, "reminders", userA),
    () => Promise.all([1, 2, 3, 4].map(() => createReminderAction(values()))),
    4,
  );
  expect(results.filter(({ ok }) => ok)).toHaveLength(1);
  expect(await list()).toHaveLength(MAX_PER_USER.reminders);
});
