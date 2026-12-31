import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadTaskAction } from "@/app/(app)/tasks/actions";
import { deletePlanAction, savePlanAction } from "@/app/(app)/tasks/plan-actions";
import { db } from "@/db";
import { listPlannedFor, listPlannedWork } from "@/db/queries/planned-work";
import { archiveTask, createTask, deleteTask, listBoardTasks } from "@/db/queries/tasks";
import { taskDoBlocks } from "@/db/schema";
import { lengthLabel, PLAN_LENGTHS, planFor } from "@/lib/calendar/planned";
import { MAX_PER_USER } from "@/lib/storage-limits";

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
const NEW_YORK = "America/New_York";
const plan = { day: "2027-03-10", time: "14:00", minutes: 90, timeZone: NEW_YORK };
let userA: string;
let userB: string;
let taskId: string;

const newTask = (userId: string, title = "Essay") =>
  createTask(userId, {
    title,
    descriptionMd: "",
    priority: "none",
    dueDate: null,
    dueAt: null,
    tagIds: [],
    checklist: [],
  });
const on = (from: string, to = from, userId = userA) => listPlannedWork(userId, { from, to }, NEW_YORK);

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
  taskId = await newTask(userA);
});

/** Plans time for the task and returns the id. */
async function planned(values: Partial<typeof plan> = {}): Promise<string> {
  expect(await savePlanAction({ taskId }, { ...plan, ...values })).toMatchObject({ ok: true });
  const all = await listPlannedFor(userA, taskId);
  return all[all.length - 1].id;
}

describe("tenant isolation", () => {
  it("gives User B no way to see, add, change or remove User A's planned time", async () => {
    const plannedId = await planned();
    const before = await listPlannedFor(userA, taskId);
    session.userId = userB;

    expect(await savePlanAction({ taskId }, plan)).toMatchObject({ ok: false });
    expect(await savePlanAction({ plannedId }, { ...plan, time: "09:00" })).toMatchObject({ ok: false });
    await deletePlanAction(plannedId);
    expect(await loadTaskAction(taskId)).toMatchObject({ ok: false });
    expect(await listPlannedFor(userB, taskId)).toEqual([]);
    expect(await on("2027-03-10", "2027-03-10", userB)).toEqual([]);

    expect(await listPlannedFor(userA, taskId)).toEqual(before);
    expect(await db.$count(taskDoBlocks, eq(taskDoBlocks.userId, userB))).toBe(0);
  });

  it("refuses a visitor who is signed out", async () => {
    session.userId = null;
    expect(await savePlanAction({ taskId }, plan)).toMatchObject({ ok: false });
    await expect(deletePlanAction(randomUUID())).rejects.toThrow("/login");
    expect(await listPlannedFor(userA, taskId)).toEqual([]);
  });
});

it("plans time, changes it and removes it", async () => {
  const plannedId = await planned();
  expect(await on("2027-03-10")).toEqual([
    {
      id: plannedId,
      taskId,
      title: "Essay",
      status: "todo",
      startsAt: new Date("2027-03-10T19:00:00Z"),
      endsAt: new Date("2027-03-10T20:30:00Z"),
    },
  ]);

  const change = { ...plan, day: "2027-03-11", minutes: 30 };
  expect(await savePlanAction({ plannedId }, change)).toMatchObject({ ok: true });
  expect(await on("2027-03-10")).toEqual([]);
  expect(await loadTaskAction(taskId)).toMatchObject({
    data: { planned: [{ endsAt: new Date("2027-03-11T19:30:00Z") }] },
  });

  expect(await deletePlanAction(plannedId)).toMatchObject({ ok: true });
  // A second tab that asks for the same gets no error.
  expect(await deletePlanAction(plannedId)).toMatchObject({ ok: true });
  expect(await listPlannedFor(userA, taskId)).toEqual([]);
});

it("keeps the planned time of two tasks apart", async () => {
  await planned();
  const other = await newTask(userA, "Quiz");
  await savePlanAction({ taskId: other }, { ...plan, minutes: 30 });
  expect((await on("2027-03-10")).map(({ title, taskId }) => [title, taskId]).sort()).toEqual([
    ["Essay", taskId],
    ["Quiz", other],
  ]);
  expect(await listPlannedFor(userA, other)).toMatchObject([{ endsAt: new Date("2027-03-10T19:30:00Z") }]);
});

it("shows work over midnight on both days, and on no other", async () => {
  await planned({ time: "23:00", minutes: 120 });
  expect(await on("2027-03-09")).toEqual([]);
  expect(await on("2027-03-10")).toHaveLength(1);
  expect(await on("2027-03-11")).toHaveLength(1);
  expect(await on("2027-03-12")).toEqual([]);
});

it("doesn't show work until midnight on the next day", async () => {
  await planned({ time: "23:00", minutes: 60 });
  expect(await on("2027-03-11")).toEqual([]);
});

it("hides planned time with an archived task, and removes it with a deleted one", async () => {
  await planned();
  await archiveTask(userA, taskId);
  expect(await on("2027-03-10")).toEqual([]);
  expect(await savePlanAction({ taskId }, plan)).toMatchObject({ ok: false });
  expect(await listPlannedFor(userA, taskId)).toHaveLength(1);

  await deleteTask(userA, taskId);
  expect(await db.$count(taskDoBlocks, eq(taskDoBlocks.userId, userA))).toBe(0);
});

describe("times that clocks change", () => {
  it("refuses a time that is skipped, and saves nothing", async () => {
    // Clocks go from 2:00 to 3:00 AM on this day.
    const skipped = { ...plan, day: "2027-03-14", time: "02:30" };
    expect(await savePlanAction({ taskId }, skipped)).toMatchObject({ ok: false, field: "time" });
    expect(await listPlannedFor(userA, taskId)).toEqual([]);
  });

  it("keeps an hour an hour", async () => {
    await planned({ day: "2027-03-14", time: "01:30", minutes: 60 });
    const [{ startsAt, endsAt }] = await listPlannedFor(userA, taskId);
    expect(endsAt.getTime() - startsAt.getTime()).toBe(3_600_000);
  });

  it("keeps the second 1:30 when only the length changes", async () => {
    const [startsAt, endsAt] = [new Date("2027-11-07T06:30:00Z"), new Date("2027-11-07T07:30:00Z")];
    const [{ id }] = await db
      .insert(taskDoBlocks)
      .values({ userId: userA, taskId, startsAt, endsAt })
      .returning({ id: taskDoBlocks.id });
    const form = planFor({ id, startsAt, endsAt }, "2027-01-01", new Date(), NEW_YORK);
    expect(form).toEqual({ day: "2027-11-07", time: "01:30", minutes: 60, timeZone: NEW_YORK });

    await savePlanAction({ plannedId: id }, { ...form, minutes: 30 });
    expect(await listPlannedFor(userA, taskId)).toMatchObject([
      { startsAt, endsAt: new Date("2027-11-07T07:00:00Z") },
    ]);
  });
});

it.each([
  ["a day that doesn't exist", { day: "2027-02-30" }, "day"],
  ["a time that doesn't exist", { time: "25:00" }, "time"],
  ["a length that isn't offered", { minutes: 7 }, "minutes"],
  ["an unknown timezone", { timeZone: "Mars/Olympus" }, "timeZone"],
])("refuses %s", async (_, change, field) => {
  expect(await savePlanAction({ taskId }, { ...plan, ...change })).toMatchObject({ ok: false, field });
  expect(await listPlannedFor(userA, taskId)).toEqual([]);
});

it.each([[{}], [{ taskId: "x" }], [{ plannedId: null }]])("refuses the target %j", async (target) => {
  expect(await savePlanAction(target as never, plan)).toMatchObject({ ok: false });
});

it("refuses more than the limit", async () => {
  const startsAt = new Date("2027-01-01T10:00:00Z");
  const row = { userId: userA, taskId, startsAt, endsAt: new Date("2027-01-01T11:00:00Z") };
  await db.insert(taskDoBlocks).values(Array(MAX_PER_USER["planned times"]).fill(row));
  expect(await savePlanAction({ taskId }, plan)).toEqual({
    ok: false,
    error: "You have reached the limit of 5,000 planned times. Delete some to make room.",
  });
});

it("starts a new one at the next full hour today, and at 9 AM on another day", () => {
  const now = new Date("2027-03-10T19:20:00Z");
  expect(planFor(null, "2027-03-10", now, NEW_YORK)).toMatchObject({ time: "15:00", minutes: 60 });
  expect(planFor(null, "2027-03-12", now, NEW_YORK)).toMatchObject({ time: "09:00" });
});

it("names the lengths", () => {
  expect(PLAN_LENGTHS.map(lengthLabel)).toEqual([
    "15 minutes",
    "30 minutes",
    "45 minutes",
    "1 hour",
    "1.5 hours",
    "2 hours",
    "3 hours",
    "4 hours",
  ]);
});

it("a card of the board has the next planned time of its own task, also while it goes on", async () => {
  await newTask(userA, "Without a plan");
  const other = await newTask(userA, "Lab");
  const at = (time: string, day = "2027-03-10") => ({ ...plan, day, time, minutes: 60 });
  // The later one first, so the order they were added in doesn't help.
  for (const when of [at("16:00"), at("14:00"), at("09:00")]) await savePlanAction({ taskId }, when);
  await savePlanAction({ taskId: other }, at("08:00", "2027-03-11"));
  session.userId = userB;
  await savePlanAction({ taskId: await newTask(userB) }, at("13:00"));

  const starts = async (now: string, userId = userA) =>
    Object.fromEntries(
      (await listBoardTasks(userId, new Date(now))).map(({ title, planned }) => [title, planned[0]?.startsAt.toISOString()]),
    );
  const lab = { Lab: "2027-03-11T13:00:00.000Z", "Without a plan": undefined };
  expect(await starts("2027-03-10T15:00Z")).toEqual({ ...lab, Essay: "2027-03-10T19:00:00.000Z" });
  expect(await starts("2027-03-10T19:59Z")).toEqual({ ...lab, Essay: "2027-03-10T19:00:00.000Z" });
  expect(await starts("2027-03-10T20:00Z")).toEqual({ ...lab, Essay: "2027-03-10T21:00:00.000Z" });
  expect(await starts("2027-03-12T00:00Z")).toEqual({ Lab: undefined, "Without a plan": undefined, Essay: undefined });
  expect(await starts("2027-03-10T15:00Z", userB)).toEqual({ Essay: "2027-03-10T18:00:00.000Z" });
});

it("the board loads the planned times of the next two days and the first one later, in order", async () => {
  for (const hour of [15, 9, 14, 10, 13, 11, 12]) {
    await savePlanAction({ taskId }, { ...plan, day: "2027-03-10", time: `${String(hour).padStart(2, "0")}:00`, minutes: 60 });
  }
  for (const day of ["2027-03-15", "2027-03-14", "2027-03-12"]) {
    await savePlanAction({ taskId }, { ...plan, day, time: "09:00", minutes: 60 });
  }
  // Another task's time must not count as one of these.
  const other = await newTask(userA, "Lab");
  await savePlanAction({ taskId: other }, { ...plan, day: "2027-03-13", time: "09:00", minutes: 60 });
  const board = await listBoardTasks(userA, new Date("2027-03-10T15:00Z"));
  const { planned } = board.find(({ id }) => id === taskId)!;
  // The one at 9 has ended by now, which is 10 in New York.
  const today = [15, 16, 17, 18, 19, 20].map((hour) => `2027-03-10T${hour}:00:00.000Z`);
  expect(planned.map(({ startsAt }) => startsAt.toISOString())).toEqual([
    ...today,
    "2027-03-12T14:00:00.000Z",
    "2027-03-14T13:00:00.000Z",
  ]);
});
