import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  completeFocusPhase,
  endFocusSession,
  finishFocusPhase,
  getActiveFocusSession,
  getReadyToResumeNote,
  linkFocusTask,
  listFocusTaskOptions,
  pauseFocusSession,
  recordFocusActivity,
  resumeFocusSession,
  saveFocusScratchpad,
  startFocusSession,
} from "@/db/queries/focus";
import { archiveTask, createTask, moveTask } from "@/db/queries/tasks";
import { focusSessions, tasks } from "@/db/schema";

import { collide } from "../db/race";
import { testUserFactory } from "../users";
import { at } from "./helpers";

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
});

const PLAN = { taskId: null, plannedWorkMinutes: 25, plannedBreakMinutes: 5, plannedLongBreakMinutes: null };
const NO_NOTES = { stoppingPointNote: null, nextActionNote: null, scratchpadMd: "" };
const HOUR = 60;

const newTask = (userId: string, title: string) =>
  createTask(userId, {
    title,
    descriptionMd: "",
    priority: "none",
    dueDate: null,
    dueAt: null,
    tagIds: [],
    checklist: [],
  });

/** Starts a session at `at(0)` and returns its id. */
const start = async (userId: string, plan = {}) =>
  (await startFocusSession(userId, { ...PLAN, ...plan }, at(0))).session.id;

const row = async (id: string) =>
  (await db.select().from(focusSessions).where(eq(focusSessions.id, id)))[0];

describe("starting", () => {
  it("starts a work phase with the chosen lengths and task", async () => {
    const taskId = await newTask(userA, "Essay");
    const plan = { taskId, plannedWorkMinutes: 50, plannedBreakMinutes: 10, plannedLongBreakMinutes: 20 };

    const { started, session } = await startFocusSession(userA, plan, at(0));

    expect(started).toBe(true);
    expect(session).toMatchObject({
      ...plan,
      status: "running",
      currentPhase: "work",
      phaseStartedAt: at(0),
    });
    expect((await row(session.id)).mode).toBe("custom");
    expect((await row(await start(userB))).mode).toBe("pomodoro");
  });

  it("returns the active session instead of starting a second one", async () => {
    const id = await start(userA);
    const second = await startFocusSession(userA, PLAN, at(5));
    expect(second).toMatchObject({ started: false, session: { id } });
  });

  it("gives both of two simultaneous starts the same session", async () => {
    const results = await Promise.all([
      startFocusSession(userA, PLAN, at(0)),
      startFocusSession(userA, PLAN, at(0)),
    ]);
    expect(results.filter((result) => result.started)).toHaveLength(1);
    expect(results[0].session.id).toBe(results[1].session.id);
  });

  it("clears a stale session out of the way", async () => {
    const stale = await start(userA);
    const { started } = await startFocusSession(userA, PLAN, at(13 * HOUR));
    expect(started).toBe(true);
    expect((await row(stale)).status).toBe("abandoned");
  });
});

describe("running a session", () => {
  it("saves pause, resume and the move to the break", async () => {
    const id = await start(userA);

    expect(await pauseFocusSession(userA, id, at(10))).toMatchObject({ status: "paused" });
    expect(await resumeFocusSession(userA, id, at(40))).toMatchObject({
      status: "running",
      phaseStartedAt: at(30),
    });
    expect(await completeFocusPhase(userA, id, at(55))).toMatchObject({
      currentPhase: "break",
      phaseStartedAt: at(55),
      actualWorkSeconds: 25 * 60,
    });
    expect(await getActiveFocusSession(userA, at(56))).toMatchObject({ currentPhase: "break" });
  });

  it("does not start the break again when a second tab completes the same phase", async () => {
    const id = await start(userA);
    const afterWork = {
      currentPhase: "break" as const,
      phaseStartedAt: at(25),
      actualWorkSeconds: 25 * 60,
    };
    const second = await collide(
      (tx) => tx.update(focusSessions).set(afterWork).where(eq(focusSessions.id, id)),
      () => completeFocusPhase(userA, id, at(26)),
    );
    expect(second).toMatchObject(afterWork);
    expect(await row(id)).toMatchObject(afterWork);
  });

  it("counts work phases, and gives the fourth a long break", async () => {
    const id = await start(userA, { plannedLongBreakMinutes: 20 });
    let now = 0;
    for (let phase = 1; phase <= 4; phase += 1) {
      const rest = await completeFocusPhase(userA, id, at((now += 25)));
      expect(rest).toMatchObject({ currentPhase: "break", completedWorkPhases: phase });
      if (phase < 4) await completeFocusPhase(userA, id, at((now += 5)));
    }
    // After the short break's five minutes the long one still runs.
    expect(await completeFocusPhase(userA, id, at(now + 19))).toMatchObject({ currentPhase: "break" });
    expect(await completeFocusPhase(userA, id, at(now + 20))).toMatchObject({
      currentPhase: "work",
      completedWorkPhases: 4,
      actualBreakSeconds: (3 * 5 + 20) * 60,
    });
  });

  it("finishes a phase early and saves what was worked", async () => {
    const id = await start(userA);
    const other = await start(userB);
    expect(await finishFocusPhase(userA, id, at(0), at(20))).toMatchObject({
      currentPhase: "break",
      phaseStartedAt: at(20),
      actualWorkSeconds: 20 * 60,
    });
    expect(await row(id)).toMatchObject({ currentPhase: "break", actualWorkSeconds: 20 * 60 });
    expect(await row(other)).toMatchObject({ currentPhase: "work", actualWorkSeconds: 0 });
  });

  it("does not finish the break when an old tab finishes the work before it", async () => {
    const id = await start(userA);
    const afterWork = { currentPhase: "break" as const, phaseStartedAt: at(20), actualWorkSeconds: 1200 };
    const second = await collide(
      (tx) => tx.update(focusSessions).set(afterWork).where(eq(focusSessions.id, id)),
      () => finishFocusPhase(userA, id, at(0), at(21)),
    );
    expect(second).toMatchObject(afterWork);
    expect(await row(id)).toMatchObject({ ...afterWork, actualBreakSeconds: 0 });
  });

  it("counts a paused session until the pause when it goes stale", async () => {
    const id = await start(userA);
    await pauseFocusSession(userA, id, at(10));
    expect(await getActiveFocusSession(userA, at(13 * HOUR))).toBeNull();
    expect(await row(id)).toMatchObject({ status: "abandoned", actualWorkSeconds: 10 * 60 });
  });

  it("changes nothing when an action no longer applies", async () => {
    const id = await start(userA);
    expect(await resumeFocusSession(userA, id, at(5))).toMatchObject({ phaseStartedAt: at(0) });
    expect(await completeFocusPhase(userA, id, at(24))).toMatchObject({ currentPhase: "work" });
    await pauseFocusSession(userA, id, at(10));
    expect(await pauseFocusSession(userA, id, at(20))).toMatchObject({ pausedAt: at(10) });
    expect(await completeFocusPhase(userA, id, at(90))).toMatchObject({ status: "paused" });
  });

  it("abandons a session after 12 hours and keeps completed time", async () => {
    const id = await start(userA);
    await completeFocusPhase(userA, id, at(25));
    await completeFocusPhase(userA, id, at(30));

    expect(await getActiveFocusSession(userA, at(12 * HOUR))).toMatchObject({ id });
    expect(await getActiveFocusSession(userA, at(13 * HOUR))).toBeNull();
    expect(await row(id)).toMatchObject({
      status: "abandoned",
      actualWorkSeconds: 25 * 60,
      actualBreakSeconds: 5 * 60,
      endedAt: at(55),
    });
  });

  it("does not resume a stale session", async () => {
    const id = await start(userA);
    await pauseFocusSession(userA, id, at(10));
    expect(await resumeFocusSession(userA, id, at(13 * HOUR))).toBeNull();
    expect((await row(id)).status).toBe("abandoned");
  });
});

describe("ending", () => {
  const notes = {
    stoppingPointNote: "Question 4",
    nextActionNote: "Draw the diagram",
    scratchpadMd: "x = 2",
  };

  it("saves the notes and offers the latest ones next time", async () => {
    expect(await getReadyToResumeNote(userA)).toBeNull();

    const first = await start(userA);
    expect(await endFocusSession(userA, first, notes, at(25))).toBe(true);
    expect(await row(first)).toMatchObject({
      ...notes,
      status: "completed",
      endedAt: at(25),
      actualWorkSeconds: 25 * 60,
    });

    const later = [
      { ...NO_NOTES, nextActionNote: "Revise" },
      { ...NO_NOTES, stoppingPointNote: "Page 9" },
    ];
    for (const [index, written] of later.entries()) {
      const { session } = await startFocusSession(userA, PLAN, at(60 + index * 20));
      await endFocusSession(userA, session.id, written, at(70 + index * 20));
      const { stoppingPointNote, nextActionNote } = written;
      expect(await getReadyToResumeNote(userA)).toEqual({ stoppingPointNote, nextActionNote });
    }
  });

  it("does not end a session twice", async () => {
    const id = await start(userA);
    await endFocusSession(userA, id, notes, at(10));
    expect(await endFocusSession(userA, id, NO_NOTES, at(20))).toBe(true);
    expect(await row(id)).toMatchObject({ ...notes, endedAt: at(10) });
  });

  it("keeps a note written for a session that another tab has ended", async () => {
    const id = await start(userA);
    await endFocusSession(userA, id, { ...notes, nextActionNote: null }, at(10));
    const late = { ...NO_NOTES, nextActionNote: "Revise" };

    expect(await endFocusSession(userB, id, late, at(20))).toBe(false);
    expect((await row(id)).nextActionNote).toBeNull();
    expect(await endFocusSession(userA, id, late, at(20))).toBe(true);
    expect(await row(id)).toMatchObject({ ...notes, nextActionNote: "Revise", endedAt: at(10) });
  });

  it("keeps the notes of a session that went stale", async () => {
    const id = await start(userA);
    expect(await endFocusSession(userA, id, notes, at(13 * HOUR))).toBe(true);
    expect(await row(id)).toMatchObject({ ...notes, status: "abandoned", actualWorkSeconds: 0 });
  });
});

describe("linked tasks", () => {
  it("lists open tasks, in-progress ones first", async () => {
    const ids: Record<string, string> = {};
    for (const title of ["later", "next", "started", "finished", "archived"]) {
      ids[title] = await newTask(userA, title);
    }
    await moveTask(userA, ids.started, { status: "in_progress", afterId: null });
    await moveTask(userA, ids.finished, { status: "done", afterId: null });
    await archiveTask(userA, ids.archived);

    const titles = (await listFocusTaskOptions(userA)).map((task) => task.title);
    expect(titles).toEqual(["started", "next", "later"]);

    const withLinked = await listFocusTaskOptions(userA, ids.finished);
    expect(withLinked.map((task) => task.title)).toContain("finished");
    expect(await listFocusTaskOptions(userB, ids.finished)).toEqual([]);
  });

  it("changes and removes the link", async () => {
    const id = await start(userA);
    const taskId = await newTask(userA, "Essay");
    expect(await linkFocusTask(userA, id, taskId)).toBe(true);
    expect((await row(id)).taskId).toBe(taskId);
    expect(await linkFocusTask(userA, id, null)).toBe(true);
    expect((await row(id)).taskId).toBeNull();
  });
});

describe("a task that is being deleted", () => {
  /** Runs `write` while a delete of the task is still uncommitted, then lets the delete finish. */
  const duringDelete = <T>(taskId: string, write: () => Promise<T>) =>
    collide((tx) => tx.delete(tasks).where(eq(tasks.id, taskId)), write);

  it("does not stop a session from starting", async () => {
    const taskId = await newTask(userA, "Essay");
    const { session } = await duringDelete(taskId, () =>
      startFocusSession(userA, { ...PLAN, taskId }, at(0)),
    );
    expect(session.taskId).toBeNull();
  });

  it("is reported when linking", async () => {
    const id = await start(userA);
    const taskId = await newTask(userA, "Essay");
    expect(await duringDelete(taskId, () => linkFocusTask(userA, id, taskId))).toBe(false);
  });
});

describe("tenant isolation", () => {
  it("hides User A's session, notes and tasks from User B", async () => {
    await newTask(userA, "Private");
    const ended = await start(userA);
    await endFocusSession(userA, ended, { ...NO_NOTES, nextActionNote: "Private" }, at(5));
    await start(userA);

    expect(await getActiveFocusSession(userB, at(1))).toBeNull();
    expect(await getReadyToResumeNote(userB)).toBeNull();
    expect(await listFocusTaskOptions(userB)).toEqual([]);
  });

  it("does not let User B change User A's session", async () => {
    const id = await start(userA);
    const before = await row(id);

    expect(await pauseFocusSession(userB, id, at(30))).toBeNull();
    expect(await resumeFocusSession(userB, id, at(30))).toBeNull();
    expect(await completeFocusPhase(userB, id, at(30))).toBeNull();
    expect(await finishFocusPhase(userB, id, at(0), at(30))).toBeNull();
    expect(await saveFocusScratchpad(userB, id, "changed")).toBe(false);
    expect(await linkFocusTask(userB, id, null)).toBe(false);
    expect(await endFocusSession(userB, id, NO_NOTES, at(30))).toBe(false);
    // Past 12 hours, reading as User B must not abandon it either.
    expect(await getActiveFocusSession(userB, at(13 * HOUR))).toBeNull();

    expect(await row(id)).toEqual(before);
  });

  it("does not let User B link User A's task", async () => {
    const taskId = await newTask(userA, "Private");
    const id = await start(userB, { taskId });
    expect((await row(id)).taskId).toBeNull();
    expect(await linkFocusTask(userB, id, taskId)).toBe(false);
    expect((await row(id)).taskId).toBeNull();
  });
});

describe("saveFocusScratchpad", () => {
  it("saves while the session is active and not afterwards", async () => {
    const id = await start(userA);
    expect(await saveFocusScratchpad(userA, id, "draft")).toBe(true);
    await endFocusSession(userA, id, { ...NO_NOTES, scratchpadMd: "final" }, at(5));
    expect(await saveFocusScratchpad(userA, id, "late")).toBe(false);
    expect((await row(id)).scratchpadMd).toBe("final");
  });
});

describe("flowtime", () => {
  const startFlowtime = async (userId: string) =>
    (await startFocusSession(userId, { taskId: null, isFlowtime: true }, at(0))).session;

  it("starts without planned lengths", async () => {
    const { id } = await startFlowtime(userA);
    expect(await row(id)).toMatchObject({
      mode: "flowtime",
      plannedWorkMinutes: null,
      plannedBreakMinutes: null,
      plannedLongBreakMinutes: null,
      lastActiveAt: at(0),
    });
  });

  it("is never complete by itself", async () => {
    const { id } = await startFlowtime(userA);
    expect(await completeFocusPhase(userA, id, at(200))).toMatchObject({ currentPhase: "work" });
  });

  it("stays active while something happens, and counts until the last of it", async () => {
    const { id } = await startFlowtime(userA);
    await recordFocusActivity(userA, id, at(5 * HOUR));
    expect(await getActiveFocusSession(userA, at(16 * HOUR))).not.toBeNull();
    expect(await getActiveFocusSession(userA, at(17 * HOUR))).toBeNull();
    expect(await row(id)).toMatchObject({ status: "abandoned", actualWorkSeconds: 5 * 60 * 60 });
  });

  it("doesn't count the night when a page that was left open is clicked the next day", async () => {
    const { id } = await startFlowtime(userA);
    await recordFocusActivity(userA, id, at(13 * HOUR));
    expect((await row(id)).lastActiveAt).toEqual(at(0));
  });

  it("notes no activity for a pause, a countdown or another student", async () => {
    const { id } = await startFlowtime(userA);
    await recordFocusActivity(userB, id, at(6));
    expect((await row(id)).lastActiveAt).toEqual(at(0));
    await pauseFocusSession(userA, id, at(10));
    await recordFocusActivity(userA, id, at(20));
    expect((await row(id)).lastActiveAt).toEqual(at(10));

    const countdown = await start(userB);
    await recordFocusActivity(userB, countdown, at(6));
    expect((await row(countdown)).lastActiveAt).toBeNull();
  });

  it("saves nothing when the page showed an older phase or didn't know of a pause", async () => {
    const id = await start(userA);
    const notes = { ...NO_NOTES, stoppingPointNote: "typed" };
    const first = { isPaused: false, phaseStartedAt: at(0) };
    await pauseFocusSession(userA, id, at(2));
    const paused = await row(id);
    expect(await endFocusSession(userA, id, notes, at(20), null, first)).toBe("changed");
    expect(await row(id)).toEqual(paused);

    await resumeFocusSession(userA, id, at(12));
    expect(await endFocusSession(userA, id, notes, at(20), null, first)).toBe("changed");
    const now = { isPaused: false, phaseStartedAt: at(10) };
    expect(await endFocusSession(userA, id, notes, at(20), null, now)).toBe(true);
    expect(await row(id)).toMatchObject({ status: "completed", actualWorkSeconds: 10 * 60 });
  });

  it("is abandoned after 12 hours whatever the page showed", async () => {
    const id = await start(userA);
    const seen = { isPaused: true, phaseStartedAt: at(3) };
    expect(await endFocusSession(userA, id, NO_NOTES, at(14 * HOUR), null, seen)).toBe(true);
    expect((await row(id)).status).toBe("abandoned");
  });

  it("ends when the student left", async () => {
    const { id } = await startFlowtime(userA);
    const notes = { stoppingPointNote: null, nextActionNote: null, scratchpadMd: "" };
    await endFocusSession(userA, id, notes, at(120), at(48));
    expect(await row(id)).toMatchObject({ endedAt: at(48), actualWorkSeconds: 48 * 60 });
  });

  describe("with a second tab that is old", () => {
    const notes = { stoppingPointNote: "typed", nextActionNote: null, scratchpadMd: "" };

    it("isn't cut at a time from before the phase that runs now", async () => {
      const { id } = await startFlowtime(userA);
      await finishFocusPhase(userA, id, at(0), at(30));
      await finishFocusPhase(userA, id, at(30), at(40));
      const before = await row(id);
      expect(await endFocusSession(userA, id, notes, at(60), at(10))).toBe("changed");
      expect(await row(id)).toEqual(before);

      expect(await endFocusSession(userA, id, notes, at(60))).toBe(true);
      expect(await row(id)).toMatchObject({ actualWorkSeconds: 50 * 60, stoppingPointNote: "typed" });
    });

    it("isn't cut before the last activity in the same phase", async () => {
      const { id } = await startFlowtime(userA);
      await recordFocusActivity(userA, id, at(50));
      expect(await endFocusSession(userA, id, notes, at(60), at(10))).toBe("changed");
      // The report of an activity arrives a moment after it.
      expect(await endFocusSession(userA, id, notes, at(60), at(49.5))).toBe(true);
    });

    it("is still abandoned after 12 hours, with the notes", async () => {
      const { id } = await startFlowtime(userA);
      await recordFocusActivity(userA, id, at(50));
      expect(await endFocusSession(userA, id, notes, at(14 * HOUR), at(10))).toBe(true);
      expect(await row(id)).toMatchObject({ status: "abandoned", stoppingPointNote: "typed" });
    });
  });
});
