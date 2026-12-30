import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createEventAction,
  createTaskFromEventAction,
  deleteEventAction,
  loadEventAction,
  updateEventAction,
} from "@/app/(app)/calendar/actions";
import { db } from "@/db";
import { listMonthEvents } from "@/db/queries/calendar";
import { createOwnEvent, getOwnEvent } from "@/db/queries/own-events";
import { isFull } from "@/db/queries/storage";
import { calendarEvents, calendarSources, tasks } from "@/db/schema";
import { monthGrid } from "@/lib/calendar/month";
import { MAX_PER_USER } from "@/lib/storage-limits";

import { vevent } from "../ics/helpers";
import { testUserFactory } from "../users";
import { insertCalendar } from "./helpers";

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
const MARCH = monthGrid("2027-03-10");
const values = {
  title: "Study group",
  description: "Chapter 4",
  url: "https://example.com/room",
  timeZone: "America/New_York",
  isAllDay: false,
  startDay: "2027-03-10",
  startTime: "14:00",
  endDay: "2027-03-10",
  endTime: "16:00",
};
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
});

const eventsOf = (userId: string) => listMonthEvents(userId, MARCH, "America/New_York");
const rowsOf = (userId: string) => db.select().from(calendarEvents).where(eq(calendarEvents.userId, userId));

/** Adds an event as User A and returns its id and version. */
async function add(extra: Partial<typeof values> = {}) {
  expect(await createEventAction({ ...values, ...extra })).toMatchObject({ ok: true });
  // Postgres returns rows in any order, so an imported one could come first.
  const { id } = (await rowsOf(userA)).find(({ icsUid }) => icsUid === null)!;
  const { version } = (await getOwnEvent(userA, id))!;
  return { id, version };
}

it("adds an event to the calendar", async () => {
  await add();
  expect(await eventsOf(userA)).toMatchObject([
    {
      title: "Study group",
      description: "Chapter 4",
      url: "https://example.com/room",
      startsAt: new Date("2027-03-10T19:00:00Z"),
      endsAt: new Date("2027-03-10T21:00:00Z"),
      calendarName: "My events",
      isOwn: true,
      canBecomeTask: true,
    },
  ]);
});

it("edits an event, also into an all-day one", async () => {
  const { id, version } = await add();
  const change = { ...values, title: "Exam", description: " ", url: "", isAllDay: true, endDay: "2027-03-11" };
  expect(await updateEventAction(id, change, version)).toMatchObject({ ok: true });
  expect(await eventsOf(userA)).toMatchObject([
    { title: "Exam", description: null, url: null, startDate: "2027-03-10", endDate: "2027-03-12", startsAt: null },
  ]);
});

it("doesn't overwrite a change from another tab", async () => {
  const { id, version } = await add();
  expect(await updateEventAction(id, { ...values, title: "First tab" }, version)).toMatchObject({ ok: true });
  expect(await updateEventAction(id, { ...values, title: "Second tab" }, version)).toMatchObject({
    ok: false,
    error: expect.stringContaining("another tab"),
  });
  expect(await updateEventAction(id, values, undefined)).toMatchObject({ ok: false });
  expect((await eventsOf(userA)).map(({ title }) => title)).toEqual(["First tab"]);
});

it("lets only one of two edits from the same version through when they collide", async () => {
  const { id, version } = await add();
  let edits: Promise<{ ok: boolean }[]> | undefined;
  await db.transaction(async (tx) => {
    // Both edits have to wait here, so they are sure to overlap.
    await tx.select().from(calendarEvents).where(and(eq(calendarEvents.userId, userA), eq(calendarEvents.id, id))).for("update");
    edits = Promise.all(["One", "Two"].map((title) => updateEventAction(id, { ...values, title }, version)));
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  expect((await edits!).map(({ ok }) => ok).sort()).toEqual([false, true]);
});

it("makes one calendar when several first events arrive at once", async () => {
  const timing = { isAllDay: true, startDate: "2027-03-10", endDate: "2027-03-11", startsAt: null, endsAt: null, timezone: null } as const;
  const texts = { title: "Quiz", description: null, url: null };
  await Promise.all(Array.from({ length: 8 }, () => createOwnEvent(userA, texts, timing)));
  expect(await rowsOf(userA)).toHaveLength(8);
  const calendars = await db.select().from(calendarSources).where(eq(calendarSources.userId, userA));
  expect(calendars).toHaveLength(1);
  // The index is what decides, not the check before it.
  await expect(
    db.insert(calendarSources).values({ userId: userA, name: "Second", kind: "native", colorToken: "info" }),
  ).rejects.toMatchObject({ cause: { constraint: "calendar_sources_one_native_per_user_unique" } });
});

describe("a task made from the event", () => {
  const dueOf = async () => (await db.select().from(tasks).where(eq(tasks.userId, userA)))[0]?.dueAt;

  it("leaves the event in the calendar and moves along with it", async () => {
    const { id, version } = await add();
    expect(await createTaskFromEventAction(id)).toMatchObject({ ok: true });
    expect(await eventsOf(userA)).toMatchObject([{ id, linkedTask: { isArchived: false } }]);

    await updateEventAction(id, { ...values, startDay: "2027-03-12", endDay: "2027-03-12" }, version);
    expect(await dueOf()).toEqual(new Date("2027-03-12T19:00:00Z"));
  });

  it("stays where the student moved it", async () => {
    const { id, version } = await add();
    await createTaskFromEventAction(id);
    const own = new Date("2027-03-09T12:00:00Z");
    await db.update(tasks).set({ dueAt: own }).where(eq(tasks.userId, userA));

    await updateEventAction(id, { ...values, startDay: "2027-03-12", endDay: "2027-03-12" }, version);
    expect(await dueOf()).toEqual(own);
  });

  it("stays when the event is deleted", async () => {
    const { id } = await add();
    await createTaskFromEventAction(id);
    expect(await deleteEventAction(id)).toMatchObject({ ok: true });
    // Really deleted: no upload could bring it back.
    expect(await rowsOf(userA)).toEqual([]);
    expect(await db.select().from(tasks).where(eq(tasks.userId, userA))).toMatchObject([{ sourceEventId: null }]);
  });
});

describe("what can't be edited", () => {
  it("refuses an imported event", async () => {
    const { idOf } = await insertCalendar(userA, [vevent("UID:essay", "SUMMARY:Essay", "DTSTART:20270310")]);
    expect(await loadEventAction(idOf("essay"))).toMatchObject({ ok: false });
    expect(await updateEventAction(idOf("essay"), values, "")).toMatchObject({ ok: false });
    expect(await eventsOf(userA)).toMatchObject([{ title: "Essay", isOwn: false }]);
  });

  it("gives User B no way to read, change or delete User A's event", async () => {
    const { id, version } = await add();
    session.userId = userB;
    expect(await loadEventAction(id)).toMatchObject({ ok: false });
    expect(await updateEventAction(id, { ...values, title: "Mine" }, version)).toMatchObject({ ok: false });
    expect(await deleteEventAction(id)).toMatchObject({ ok: false });
    expect(await eventsOf(userB)).toEqual([]);
    expect(await eventsOf(userA)).toMatchObject([{ title: "Study group" }]);
  });

  it("keeps the form open for someone who is signed out", async () => {
    session.userId = null;
    expect(await createEventAction(values)).toMatchObject({ ok: false, error: expect.stringContaining("signed out") });
    expect(await updateEventAction(randomUUID(), values, "")).toMatchObject({ ok: false, error: expect.stringContaining("signed out") });
  });
});

it.each([
  [{ title: "  " }, "title"],
  [{ title: "a\0b" }, "title"],
  [{ url: "javascript:alert(1)" }, "url"],
  [{ url: "mailto:a@example.com" }, "url"],
  [{ startDay: "2027-02-30" }, "start"],
  [{ startTime: "24:00" }, "start"],
  [{ endTime: "" }, "end"],
  [{ endTime: "13:00" }, "end"],
  [{ timeZone: "Mars/Base" }, undefined],
  [{ isAllDay: "yes" }, undefined],
])("refuses %j and says where", async (extra, field) => {
  const result = await createEventAction({ ...values, ...extra });
  expect(result.ok).toBe(false);
  expect(result).toHaveProperty("field", field);
  expect(await rowsOf(userA)).toEqual([]);
});

it("stops at the limit, which imported events don't count towards", async () => {
  await insertCalendar(userA, [vevent("UID:essay", "DTSTART:20270310")]);
  await add();
  const [own] = (await rowsOf(userA)).filter(({ icsUid }) => icsUid === null);
  const copies = Array.from({ length: MAX_PER_USER.events - 2 }, () => ({ ...own, id: randomUUID() }));
  for (let i = 0; i < copies.length; i += 1_000) {
    await db.insert(calendarEvents).values(copies.slice(i, i + 1_000));
  }
  expect(await isFull(userA, "events")).toBe(false);
  expect(await createEventAction(values)).toMatchObject({ ok: true });
  expect(await createEventAction(values)).toMatchObject({ ok: false, error: expect.stringContaining("5,000 events") });
});
