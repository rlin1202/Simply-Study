import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import { deleteFocusSession, getStudyTime, listFocusHistory, type HistorySession } from "@/db/queries/focus-history";
import { createTask, deleteTask } from "@/db/queries/tasks";
import { focusSessions, journalEntries } from "@/db/schema";
import { barLabel, buildHistory, stepWeek, studyTimeText, weekOf, weekTitle } from "@/lib/focus/history";
import { MAX_WEEK_SESSIONS } from "@/lib/focus/limits";

import { testUserFactory } from "../users";

const NEW_YORK = "America/New_York";

describe("the week", () => {
  it("goes from Monday to Sunday", () => {
    const week = { from: "2027-01-11", to: "2027-01-17" };
    for (const day of ["2027-01-11", "2027-01-13", "2027-01-17"]) expect(weekOf(day, "2027-02-01")).toEqual(week);
    expect(weekOf("2027-01-18", "2027-02-01").from).toBe("2027-01-18");
  });

  it("is never one after the current week", () => {
    expect(weekOf("2099-01-01", "2027-01-13")).toEqual({ from: "2027-01-11", to: "2027-01-17" });
  });

  it("steps over the end of a year", () => {
    const week = { from: "2026-12-28", to: "2027-01-03" };
    expect(stepWeek(week, 1)).toBe("2027-01-04");
    expect(stepWeek(week, -1)).toBe("2026-12-21");
  });

  it.each([
    ["2027-01-11", "January 11 to 17"],
    ["2027-01-28", "January 25 to 31"],
    ["2027-02-25", "February 22 to 28"],
    ["2027-03-30", "March 29 to April 4"],
    ["2026-12-30", "December 28, 2026 to January 3, 2027"],
    ["2026-05-06", "May 4 to 10, 2026"],
  ])("with %s is called %s", (day, title) => {
    expect(weekTitle(weekOf(day, "2027-12-01"), "2027-12-01")).toBe(title);
  });
});

const session = (startedAt: string, minutes: number, task: string | null = null): HistorySession => ({
  id: randomUUID(),
  taskId: task,
  taskTitle: task,
  isFlowtime: false,
  startedAt: new Date(startedAt),
  endedAt: new Date(new Date(startedAt).getTime() + minutes * 60_000),
  workSeconds: minutes * 60,
  stoppingPointNote: null,
  nextActionNote: null,
  entryId: null,
});

describe("buildHistory", () => {
  const week = { from: "2027-01-11", to: "2027-01-17" };

  it("adds up days and tasks, the task with the most time first", () => {
    const sessions = [
      session("2027-01-13T21:10Z", 50, "Read"),
      session("2027-01-13T18:05Z", 25),
      session("2027-01-12T16:20Z", 25, "Essay"),
      session("2027-01-11T20:00Z", 50, "Read"),
      session("2027-01-11T10:00Z", 5),
    ];
    const { seconds, days, tasks } = buildHistory(sessions, week, "UTC");
    expect(seconds).toBe(155 * 60);
    expect(days.map((day) => day.seconds / 60)).toEqual([55, 25, 75, 0, 0, 0, 0]);
    expect(days[2].sessions).toEqual(sessions.slice(0, 2));
    expect(tasks.map(({ title, seconds: time }) => [title, time / 60])).toEqual([["Read", 100], [null, 30], ["Essay", 25]]);
  });

  it("gives a session to the day it started on, where the student is", () => {
    // 11:30 PM on Tuesday in New York, which is Wednesday in UTC.
    const { days } = buildHistory([session("2027-01-13T04:30Z", 60)], week, NEW_YORK);
    expect(days.map((day) => day.seconds / 60)).toEqual([0, 60, 0, 0, 0, 0, 0]);
  });
});

it("writes times in words", () => {
  expect([0, 20, 60, 3_600, 13_200].map(studyTimeText)).toEqual(["0 min", "Under 1 min", "1 min", "1 h", "3 h 40 min"]);
  expect([300, 5_700, 36_000].map(barLabel)).toEqual(["0:05", "1:35", "10:00"]);
});

describe("in the database", () => {
  const createUser = testUserFactory();
  let userA: string;
  let userB: string;
  beforeEach(async () => {
    [userA, userB] = [await createUser(), await createUser()];
  });

  type Row = Partial<typeof focusSessions.$inferInsert>;
  const ended = (userId: string, startedAt: string, extra: Row = {}) => ({
    userId,
    mode: "pomodoro" as const,
    status: "completed" as const,
    startedAt: new Date(startedAt),
    endedAt: new Date(new Date(startedAt).getTime() + 1_800_000),
    actualWorkSeconds: 1_500,
    ...extra,
  });
  const newTask = (userId: string, title: string) =>
    createTask(userId, { title, descriptionMd: "", priority: "none", dueDate: null, dueAt: null, tagIds: [], checklist: [] });
  const week = { from: "2027-03-08", to: "2027-03-14" };
  const starts = async (userId: string, range = week) =>
    (await listFocusHistory(userId, range, NEW_YORK)).sessions.map(({ startedAt }) => startedAt.toISOString().slice(0, 16));

  it("lists a student's own sessions of the week that are over, the newest first", async () => {
    await db.insert(focusSessions).values([
      // The clocks change on the last day, so this week ends at 04:00 UTC and not at 05:00.
      ended(userA, "2027-03-08T04:59Z"),
      ended(userA, "2027-03-08T05:00Z"),
      ended(userA, "2027-03-15T03:59Z", { status: "abandoned" }),
      ended(userA, "2027-03-15T04:00Z"),
      ended(userB, "2027-03-10T12:00Z"),
      { userId: userA, mode: "pomodoro", status: "running", currentPhase: "work", phaseStartedAt: new Date("2027-03-11T12:00Z"), startedAt: new Date("2027-03-11T12:00Z") },
    ]);
    expect(await starts(userA)).toEqual(["2027-03-15T03:59", "2027-03-08T05:00"]);
    expect(await starts(userB)).toEqual(["2027-03-10T12:00"]);
  });

  it("knows whether there is an older session", async () => {
    await db.insert(focusSessions).values([ended(userA, "2027-03-10T12:00Z"), ended(userB, "2027-01-10T12:00Z"),
      // One that is still open is not in the history, so there is nothing to go back to.
      { userId: userA, mode: "pomodoro", status: "running", currentPhase: "work", phaseStartedAt: new Date("2027-03-01T12:00Z"), startedAt: new Date("2027-03-01T12:00Z") }]);
    expect((await listFocusHistory(userA, week, NEW_YORK)).hasEarlier).toBe(false);
    await db.insert(focusSessions).values(ended(userA, "2027-03-08T04:59Z"));
    expect((await listFocusHistory(userA, week, NEW_YORK)).hasEarlier).toBe(true);
  });

  it("knows the newest entry about each session", async () => {
    const [first, second] = [randomUUID(), randomUUID()];
    await db.insert(focusSessions).values([ended(userA, "2027-03-10T12:00Z", { id: first }), ended(userA, "2027-03-09T12:00Z", { id: second })]);
    const entry = async (number: number, focusSessionId: string | null) =>
      (await db.insert(journalEntries).values({ userId: userA, entryNumber: number, entryDate: "2027-03-10", focusSessionId }).returning())[0].id;
    await entry(1, first);
    const newest = await entry(2, first);
    await entry(3, null);
    expect((await listFocusHistory(userA, week, NEW_YORK)).sessions.map(({ id, entryId }) => [id, entryId])).toEqual([[first, newest], [second, null]]);
  });

  it("stops at a limit, and says so", async () => {
    await db.insert(focusSessions).values(Array(MAX_WEEK_SESSIONS).fill(ended(userA, "2027-03-10T12:00Z")));
    expect((await listFocusHistory(userA, week, NEW_YORK)).isCut).toBe(false);
    await db.insert(focusSessions).values(ended(userA, "2027-03-09T12:00Z"));
    const { sessions, isCut } = await listFocusHistory(userA, week, NEW_YORK);
    expect([sessions.length, isCut]).toEqual([MAX_WEEK_SESSIONS, true]);
    expect(sessions.at(-1)?.startedAt).toEqual(new Date("2027-03-10T12:00Z"));
  });

  it("keeps the time of a task that was deleted", async () => {
    const taskId = await newTask(userA, "Essay");
    await db.insert(focusSessions).values(ended(userA, "2027-03-10T12:00Z", { taskId }));
    const first = async () => (await listFocusHistory(userA, week, NEW_YORK)).sessions[0];
    expect(await first()).toMatchObject({ taskId, taskTitle: "Essay", workSeconds: 1_500, isFlowtime: false });
    await deleteTask(userA, taskId);
    expect(await first()).toMatchObject({ taskId: null, taskTitle: null, workSeconds: 1_500 });
  });

  it("adds up the study time of one task", async () => {
    const [essay, other] = [await newTask(userA, "Essay"), await newTask(userA, "Other")];
    expect(await getStudyTime(userA, essay)).toBeNull();
    await db.insert(focusSessions).values([
      ended(userA, "2027-03-10T12:00Z", { taskId: essay }),
      ended(userA, "2026-03-10T12:00Z", { taskId: essay, actualWorkSeconds: 600 }),
      ended(userA, "2027-03-12T12:00Z", { taskId: other }),
      { userId: userA, taskId: essay, mode: "pomodoro", status: "running", currentPhase: "work", phaseStartedAt: new Date(), actualWorkSeconds: 60 },
    ]);
    expect(await getStudyTime(userA, essay)).toEqual({ seconds: 2_100, sessions: 2, lastStartedAt: new Date("2027-03-10T12:00Z") });
    expect(await getStudyTime(userB, essay)).toBeNull();
  });

  it("doesn't delete a session that is still open", async () => {
    const [{ id }] = await db
      .insert(focusSessions)
      .values({ userId: userA, mode: "pomodoro", status: "running", currentPhase: "work", phaseStartedAt: new Date() })
      .returning();
    await deleteFocusSession(userA, id);
    expect(await db.$count(focusSessions, eq(focusSessions.id, id))).toBe(1);
  });
});
