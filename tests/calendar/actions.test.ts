import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTaskFromEventAction, deleteEventAction } from "@/app/(app)/calendar/actions";
import { listMonthEvents, listMonthTasks } from "@/db/queries/calendar";
import { listBoardTasks } from "@/db/queries/tasks";
import { monthGrid } from "@/lib/calendar/month";

import { vevent } from "../ics/helpers";
import { testUserFactory } from "../users";
import { insertCalendar } from "./helpers";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => ({
  requireUserId: async () => {
    if (!session.userId) throw new Error("redirect to /login");
    return session.userId;
  },
}));
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
const MARCH = monthGrid("2025-03-14");
let userA: string;
let userB: string;
let eventId: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
  const { idOf } = await insertCalendar(userA, [vevent("UID:essay", "SUMMARY:Essay", "DTSTART:20250314")]);
  eventId = idOf("essay");
});

const eventsOf = async (userId: string) =>
  (await listMonthEvents(userId, MARCH, "UTC")).map(({ title }) => title);

describe("tenant isolation", () => {
  it("gives User B no way to use or delete User A's event", async () => {
    session.userId = userB;
    expect(await createTaskFromEventAction(eventId)).toMatchObject({ ok: false });
    expect(await deleteEventAction(eventId)).toMatchObject({ ok: false });

    expect(await eventsOf(userA)).toEqual(["Essay"]);
    expect([await listBoardTasks(userA), await listBoardTasks(userB)]).toEqual([[], []]);
  });

  it("refuses a visitor who is signed out", async () => {
    session.userId = null;
    await expect(createTaskFromEventAction(eventId)).rejects.toThrow("/login");
    await expect(deleteEventAction(eventId)).rejects.toThrow("/login");
    expect(await eventsOf(userA)).toEqual(["Essay"]);
  });
});

it("puts a task in the place of the event", async () => {
  expect(await createTaskFromEventAction(eventId)).toMatchObject({ ok: true });
  // A second click that was already on its way is no error.
  expect(await createTaskFromEventAction(eventId)).toMatchObject({ ok: true });
  expect(await eventsOf(userA)).toEqual([]);
  expect(await listMonthTasks(userA, MARCH, "UTC")).toMatchObject([
    { title: "Essay", dueDate: "2025-03-14" },
  ]);
});

it("deletes an event once", async () => {
  expect(await deleteEventAction(eventId)).toMatchObject({ ok: true });
  expect(await eventsOf(userA)).toEqual([]);
  expect(await deleteEventAction(eventId)).toMatchObject({ ok: false });
});

it.each([undefined, 1, "essay", { id: "x" }, randomUUID()])("refuses %j as an event", async (id) => {
  expect(await createTaskFromEventAction(id)).toMatchObject({ ok: false });
  expect(await deleteEventAction(id)).toMatchObject({ ok: false });
});
