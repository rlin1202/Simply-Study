import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import {
  completePhase,
  createFocusNote,
  deleteSession,
  endSession,
  finishPhase,
  linkTask,
  pauseSession,
  reportActivity,
  resumeSession,
  saveScratchpad,
  startSession,
} from "@/app/(app)/focus/actions";
import { db } from "@/db";
import { getNote, saveNote } from "@/db/queries/notes";
import { createTask } from "@/db/queries/tasks";
import { focusSessions } from "@/db/schema";

import { testUserFactory } from "../users";

// The cookie check has its own tests. Here the signed-in user is whoever the test says.
const signedIn = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth/session", () => ({
  requireUserId: async () => signedIn.userId,
  getUserId: async () => signedIn.userId || null,
}));

// It only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  signedIn.userId = userA;
});

const PLAN = { taskId: null, plannedWorkMinutes: 25, plannedBreakMinutes: 5, plannedLongBreakMinutes: null };
const NOTES = { stoppingPoint: "", nextAction: "", scratchpad: "" };

/** For a student with room for another session. */
async function start(plan: Parameters<typeof startSession>[0]) {
  const result = await startSession(plan);
  if ("refusal" in result) throw new Error(result.refusal);
  return result;
}

const row = async (id: string) =>
  (await db.select().from(focusSessions).where(eq(focusSessions.id, id)))[0];

describe("focus actions", () => {
  it("run a session for the signed-in user", async () => {
    const { session } = await start(PLAN);
    expect((await row(session.id)).userId).toBe(userA);

    expect(await pauseSession(session.id)).toMatchObject({ status: "paused" });
    expect(await resumeSession(session.id)).toMatchObject({ status: "running" });
    expect(await saveScratchpad(session.id, "x = 2\0")).toBe("saved");
    expect((await row(session.id)).scratchpadMd).toBe("x = 2");
    const input = { stoppingPoint: "  Question 4 ", nextAction: "   ", scratchpad: "x = 3" };
    expect(await endSession(session.id, input)).toEqual({
      ended: true,
      notes: { stoppingPointNote: "Question 4", nextActionNote: null },
    });
    expect(await row(session.id)).toMatchObject({ status: "completed", scratchpadMd: "x = 3" });
  });

  it("do not let User B read or change User A's session", async () => {
    const { session } = await start(PLAN);
    const before = await row(session.id);

    signedIn.userId = userB;
    expect(await pauseSession(session.id)).toBeNull();
    expect(await resumeSession(session.id)).toBeNull();
    expect(await completePhase(session.id)).toBeNull();
    expect(await finishPhase(session.id, before.phaseStartedAt!)).toBeNull();
    expect(await saveScratchpad(session.id, "changed")).toBe("ended");
    expect(await linkTask(session.id, null)).toBe(false);
    expect(await endSession(session.id, NOTES)).toMatchObject({ ended: false });

    expect(await row(session.id)).toEqual(before);
  });

  it("note the activity only for the student whose session it is", async () => {
    const { session } = await start({ taskId: null, isFlowtime: true });
    const before = await row(session.id);
    signedIn.userId = userB;
    await reportActivity(session.id);
    signedIn.userId = "";
    expect(await reportActivity(session.id)).toBe("signed-out");
    expect(await row(session.id)).toEqual(before);

    signedIn.userId = userA;
    await expect.poll(async () => {
      const noted = await reportActivity(session.id);
      expect((await row(session.id)).lastActiveAt).toEqual(noted);
      return noted! > before.lastActiveAt!;
    }).toBe(true);
  });

  it("answer a signed-out student instead of leaving the page with their text", async () => {
    const { session } = await start(PLAN);
    const before = await row(session.id);

    signedIn.userId = "";
    expect(await saveScratchpad(session.id, "typed")).toBe("signed-out");
    expect(await endSession(session.id, { ...NOTES, nextAction: "typed" })).toBeNull();

    expect(await row(session.id)).toEqual(before);
  });

  it("return the session as it is now when an old tab would cut off newer work", async () => {
    const { session } = await start({ taskId: null, isFlowtime: true });
    const until = new Date(session.phaseStartedAt!.getTime() - 10 * 60_000);
    expect(await endSession(session.id, { ...NOTES, until })).toMatchObject({ ended: false, changed: { id: session.id } });
    expect(await row(session.id)).toMatchObject({ status: "running" });
  });

  it("return the session when it was paused in another tab, and keep its scratchpad", async () => {
    const { session } = await start(PLAN);
    const seen = { isPaused: false, phaseStartedAt: session.phaseStartedAt! };
    await saveScratchpad(session.id, "from the phone");
    await pauseSession(session.id);
    const input = { ...NOTES, scratchpad: null };
    expect(await endSession(session.id, { ...input, seen })).toMatchObject({ ended: false, changed: { status: "paused" } });
    expect(await endSession(session.id, { ...input, seen: { ...seen, isPaused: true } })).toMatchObject({ ended: true });
    expect((await row(session.id)).scratchpadMd).toBe("from the phone");
  });

  it("create a note that only the signed-in user has", async () => {
    const result = await createFocusNote();
    if ("refusal" in result) throw new Error(result.refusal);
    // The first save creates it, so opening one leaves nothing behind.
    expect(await getNote(userA, result.noteId)).toBeNull();
    await saveNote(userA, result.noteId, 0, { title: "Mine", bodyMd: "" });
    expect(await getNote(userA, result.noteId)).toMatchObject({ version: 2 });
    expect(await getNote(userB, result.noteId)).toBeNull();
  });

  it("do not let User B link User A's task", async () => {
    const taskId = await createTask(userA, {
      title: "Private",
      descriptionMd: "",
      priority: "none",
      dueDate: null,
      dueAt: null,
      tagIds: [],
      checklist: [],
    });

    signedIn.userId = userB;
    const { session } = await start({ ...PLAN, taskId });
    expect(session.taskId).toBeNull();
    expect(await linkTask(session.id, taskId)).toBe(false);
  });

  it.each([
    ["a work phase that is too long", () => startSession({ ...PLAN, plannedWorkMinutes: 91 })],
    ["a work phase that is too short", () => startSession({ ...PLAN, plannedWorkMinutes: 4 })],
    ["a long break that is too long", () => startSession({ ...PLAN, plannedLongBreakMinutes: 61 })],
    ["flowtime with a wrong task", () => startSession({ taskId: "x", isFlowtime: true })],
    ["a fraction of a minute", () => startSession({ ...PLAN, plannedBreakMinutes: 1.5 })],
    [
      "a length sent as text",
      () => startSession({ ...PLAN, plannedWorkMinutes: "25" as unknown as number }),
    ],
    ["a task id that is not an id", () => startSession({ ...PLAN, taskId: "1 OR 1=1" })],
    [
      "a phase start that is not a date",
      () => finishPhase(crypto.randomUUID(), "2027-01-01" as unknown as Date),
    ],
    ["a session id that is not an id", () => pauseSession("x")],
    [
      "a note that is too long",
      () => endSession(crypto.randomUUID(), { ...NOTES, nextAction: "a".repeat(2_001) }),
    ],
    [
      "a scratchpad that is too long",
      () => saveScratchpad(crypto.randomUUID(), "a".repeat(100_001)),
    ],
  ])("reject %s", async (_name, call) => {
    await expect(call()).rejects.toThrow(ZodError);
  });
});

it("deletes a session of the signed-in user only", async () => {
  const { session } = await start(PLAN);
  await endSession(session.id, NOTES);
  signedIn.userId = userB;
  await deleteSession(session.id);
  expect(await row(session.id)).toBeDefined();
  signedIn.userId = userA;
  await deleteSession(session.id);
  expect(await row(session.id)).toBeUndefined();
});
