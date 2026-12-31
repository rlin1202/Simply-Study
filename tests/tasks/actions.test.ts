import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  archiveTaskAction,
  changeDueAction,
  changeDuesAction,
  createTagAction,
  createTaskAction,
  deleteTaskAction,
  loadTaskAction,
  moveTaskAction,
  tickStepAction,
  unarchiveTaskAction,
  updateTaskAction,
} from "@/app/(app)/tasks/actions";
import { db } from "@/db";
import { listTags } from "@/db/queries/tags";
import { listBoardTasks } from "@/db/queries/tasks";
import { tasks } from "@/db/schema";
import type { TaskFormValues } from "@/lib/tasks/input";

import { collide } from "../db/race";
import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => ({
  requireUserId: async () => {
    if (!session.userId) throw new Error("redirect to /login");
    return session.userId;
  },
  getUserId: async () => session.userId,
}));
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
});

/** What the form gets with the task and sends back. */
async function versionOf(id: string) {
  const task = await loadTaskAction(id);
  if (!task.ok) throw new Error(task.error);
  return task.data.version;
}

const form = (extra: object = {}): TaskFormValues => ({
  title: "Essay",
  descriptionMd: "",
  priority: "none",
  dueDate: null,
  dueAt: null,
  tagIds: [],
  checklist: [],
  ...extra,
});

async function createForA(extra: object = {}) {
  session.userId = userA;
  expect(await createTaskAction(form(extra))).toMatchObject({ ok: true });
  return (await listBoardTasks(userA))[0].id;
}

const noDue = { dueDate: null, dueAt: null };

describe("tenant isolation", () => {
  it("gives User B no way to read or change User A's task", async () => {
    const id = await createForA({ descriptionMd: "Private" });
    const before = await loadTaskAction(id);
    const version = await versionOf(id);
    const boardBefore = await listBoardTasks(userA);

    session.userId = userB;
    const attempts = [
      await loadTaskAction(id),
      await updateTaskAction(id, form({ title: "Changed" }), version),
      await moveTaskAction(id, { status: "done", afterId: null }),
      await changeDueAction(id, { from: noDue, to: { dueDate: "2027-01-15", dueAt: null } }),
      await archiveTaskAction(id),
      await unarchiveTaskAction(id),
      await deleteTaskAction(id),
    ];
    expect(attempts.map((result) => result.ok)).toEqual(Array(attempts.length).fill(false));

    session.userId = userA;
    expect(await loadTaskAction(id)).toEqual(before);
    expect(await listBoardTasks(userA)).toEqual(boardBefore);
  });

  it("creates User B's tasks and tags for User B, whatever the arguments claim", async () => {
    session.userId = userB;
    await createTaskAction({ ...form(), userId: userA });
    await createTagAction({ name: "Math", colorToken: "info", userId: userA });

    expect(await listBoardTasks(userA)).toEqual([]);
    expect(await listTags(userA)).toEqual([]);
    expect(await listBoardTasks(userB)).toHaveLength(1);
    expect(await listTags(userB)).toHaveLength(1);
  });

  it("does nothing for a signed-out visitor", async () => {
    session.userId = null;
    await expect(loadTaskAction("anything")).rejects.toThrow("/login");
  });
});

describe("saving from a form that is out of date", () => {
  it("answers a signed-out student instead of leaving the page with their text", async () => {
    const id = await createForA();
    const version = await versionOf(id);
    const before = await listBoardTasks(userA);

    session.userId = null;
    const signedOut = { ok: false, error: expect.stringContaining("signed out") };
    expect(await createTaskAction(form())).toEqual(signedOut);
    expect(await updateTaskAction(id, form({ title: "Changed" }), version)).toEqual(signedOut);
    expect(await createTagAction({ name: "Math", colorToken: "info" })).toEqual(signedOut);

    expect(await listBoardTasks(userA)).toEqual(before);
  });

  it.each([
    ["the description", { descriptionMd: "From tab A" }],
    ["the checklist", { checklist: [{ title: "From tab A", isCompleted: false }] }],
  ])("does not undo a change to %s from another tab", async (_, change) => {
    const id = await createForA();
    const version = await versionOf(id);
    expect(await updateTaskAction(id, form(change), version)).toMatchObject({ ok: true });

    const late = await updateTaskAction(id, form({ title: "From tab B" }), version);
    expect(late).toEqual({ ok: false, error: expect.stringContaining("changed in another tab") });
    expect(await updateTaskAction(id, form(), undefined)).toMatchObject({ ok: false });
    expect(await loadTaskAction(id)).toMatchObject({ data: { title: "Essay", ...change } });
  });

  it("lets only one of two saves at once win", async () => {
    const id = await createForA();
    const version = await versionOf(id);
    const results = await collide(
      (tx) => tx.select().from(tasks).where(eq(tasks.id, id)).for("update"),
      () => Promise.all(["A", "B"].map((title) => updateTaskAction(id, form({ title }), version))),
      2,
    );
    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
  });

  it("refuses the Undo of a move that another tab has followed up", async () => {
    const id = await createForA();
    await moveTaskAction(id, { status: "in_progress", afterId: null });
    const undo = { status: "todo", afterId: null, from: "done" };
    expect(await moveTaskAction(id, undo)).toMatchObject({ ok: false });
    expect(await moveTaskAction(id, { ...undo, from: "in_progress" })).toMatchObject({ ok: true });
  });

  it("still saves after the card was moved", async () => {
    const id = await createForA();
    const version = await versionOf(id);
    await moveTaskAction(id, { status: "done", afterId: null });
    expect(await updateTaskAction(id, form({ title: "New" }), version)).toMatchObject({ ok: true });
  });
});

describe("ticking a step", () => {
  const steps = [
    { title: "Read", isCompleted: false },
    { title: "Write", isCompleted: false },
  ];
  async function load(id: string) {
    session.userId = userA;
    const task = await loadTaskAction(id);
    if (!task.ok) throw new Error(task.error);
    return task.data;
  }
  const ticks = async (id: string) => (await load(id)).checklist.map((step) => step.isCompleted);

  it("saves that step alone, and the other way round", async () => {
    const id = await createForA({ checklist: steps });
    const [, write] = (await load(id)).checklist;

    expect(await tickStepAction(id, { stepId: write.id, isCompleted: true })).toMatchObject({ ok: true });
    expect(await ticks(id)).toEqual([false, true]);
    expect(await listBoardTasks(userA)).toMatchObject([{ checklistDone: 1, checklistTotal: 2 }]);

    expect(await tickStepAction(id, { stepId: write.id, isCompleted: false })).toMatchObject({ ok: true });
    expect(await ticks(id)).toEqual([false, false]);
  });

  it("gives User B no way to tick User A's step, not even through a task of their own", async () => {
    const id = await createForA({ checklist: steps });
    const [read] = (await load(id)).checklist;
    session.userId = userB;
    await createTaskAction(form({ checklist: steps }));
    const [own] = await listBoardTasks(userB);

    for (const taskId of [id, own.id]) {
      expect(await tickStepAction(taskId, { stepId: read.id, isCompleted: true })).toMatchObject({ ok: false });
    }
    expect(await ticks(id)).toEqual([false, false]);
  });

  it("is refused after the form has replaced the checklist, and makes an open form out of date", async () => {
    const id = await createForA({ checklist: steps });
    const before = await load(id);
    await updateTaskAction(id, form({ checklist: steps }), before.version);
    // The same content is the same version, although every step has a new id.
    const after = await load(id);
    expect(after.version).toBe(before.version);

    const late = await tickStepAction(id, { stepId: before.checklist[0].id, isCompleted: true });
    expect(late).toEqual({ ok: false, error: expect.stringContaining("changed in another tab") });

    await tickStepAction(id, { stepId: after.checklist[0].id, isCompleted: true });
    expect(await updateTaskAction(id, form({ checklist: steps }), after.version)).toMatchObject({ ok: false });
    expect(await ticks(id)).toEqual([true, false]);
  });

  it("waits for a save of the form, which would otherwise overwrite it without a word", async () => {
    const id = await createForA({ checklist: steps });
    const [read] = (await load(id)).checklist;
    let tick!: ReturnType<typeof tickStepAction>;
    await db.transaction(async (tx) => {
      await tx.select().from(tasks).where(eq(tasks.id, id)).for("update");
      tick = tickStepAction(id, { stepId: read.id, isCompleted: true });
      const first = await Promise.race([tick, new Promise((done) => setTimeout(done, 200, "waiting"))]);
      expect(first).toBe("waiting");
    });
    expect(await tick).toMatchObject({ ok: true });
  });

  it("refuses arguments of the wrong shape without failing", async () => {
    const id = await createForA({ checklist: steps });
    for (const tick of [null, {}, { stepId: "x", isCompleted: true }, { stepId: id, isCompleted: "yes" }]) {
      expect(await tickStepAction(id, tick)).toMatchObject({ ok: false });
    }
    expect(await ticks(id)).toEqual([false, false]);
  });
});

describe("a new date", () => {
  const dueAt = "2027-01-15T14:00:00.000Z";
  const next = { dueDate: "2027-01-20", dueAt: null };
  const due = async () => {
    const [{ dueDate, dueAt }] = await listBoardTasks(userA);
    return { dueDate, dueAt: dueAt?.toISOString() ?? null };
  };

  it("replaces the deadline, and the other way round it is undone", async () => {
    const id = await createForA({ dueAt });
    const old = { dueDate: null, dueAt };
    expect(await changeDueAction(id, { from: old, to: next })).toMatchObject({ ok: true });
    expect(await due()).toEqual(next);
    expect(await changeDueAction(id, { from: next, to: old })).toMatchObject({ ok: true });
    expect(await due()).toEqual(old);
  });

  it("is refused when the deadline is no longer the one that was shown", async () => {
    const id = await createForA({ dueDate: "2027-01-18" });
    for (const from of [noDue, next, { dueDate: null, dueAt }]) {
      expect(await changeDueAction(id, { from, to: next })).toMatchObject({ ok: false });
    }
    expect(await due()).toEqual({ dueDate: "2027-01-18", dueAt: null });
  });

  it("is refused for a task that was finished in another tab", async () => {
    const id = await createForA({ dueDate: "2027-01-18" });
    await moveTaskAction(id, { status: "done", afterId: null });
    const from = { dueDate: "2027-01-18", dueAt: null };
    expect(await changeDueAction(id, { from, to: next })).toMatchObject({ ok: false });
    expect(await due()).toEqual(from);
  });

  it("leaves an archived task alone", async () => {
    const id = await createForA({ dueDate: "2027-01-18" });
    await archiveTaskAction(id);
    const from = { dueDate: "2027-01-18", dueAt: null };
    expect(await changeDueAction(id, { from, to: next })).toMatchObject({ ok: false });
    await unarchiveTaskAction(id);
    expect(await due()).toEqual(from);
  });

  it("refuses arguments of the wrong shape without failing", async () => {
    const id = await createForA();
    for (const change of [null, { from: noDue }, { from: noDue, to: { dueDate: "2027-02-30", dueAt: null } }, { from: noDue, to: { ...next, dueAt } }]) {
      expect(await changeDueAction(id, change)).toMatchObject({ ok: false });
    }
    expect(await due()).toEqual(noDue);
  });
});

describe("checking arguments", () => {
  it.each([
    ["an empty title", { title: "   " }],
    ["a long title", { title: "x".repeat(201) }],
    ["a NUL character", { descriptionMd: "a\0b" }],
    ["an unknown priority", { priority: "urgent" }],
    ["a day that does not exist", { dueDate: "2027-02-30" }],
    ["a time without a timezone", { dueAt: "2027-02-01T10:00:00" }],
    ["the year 0", { dueAt: "0000-06-01T00:00:00Z" }],
    ["both kinds of due date", { dueDate: "2027-02-01", dueAt: "2027-02-01T10:00:00Z" }],
    ["a tag id that is not an id", { tagIds: ["1; DROP TABLE tasks"] }],
    ["an empty checklist step", { checklist: [{ title: "", isCompleted: false }] }],
  ])("refuses %s", async (_, extra) => {
    expect(await createTaskAction(form(extra))).toMatchObject({ ok: false });
    expect(await listBoardTasks(userA)).toEqual([]);
  });

  it("refuses arguments of the wrong shape without failing", async () => {
    expect(await createTaskAction(null)).toMatchObject({ ok: false });
    expect(await updateTaskAction("not-an-id", form(), "")).toMatchObject({ ok: false });
    expect(await moveTaskAction(await createForA(), { status: "gone" })).toMatchObject({
      ok: false,
    });
  });

  it.each(["#ff000", "#ff00000", "ff0000", "#gg0000", "red", "url(//evil.test)", "", null])(
    "refuses the tag color %j",
    async (colorToken) => {
      expect(await createTagAction({ name: "Math", colorToken })).toMatchObject({ ok: false });
      expect(await listTags(userA)).toEqual([]);
    },
  );

  it("saves a tag's own color in one spelling", async () => {
    const tag = await createTagAction({ name: "Math", colorToken: "#7C3AED" });
    expect(tag).toMatchObject({ ok: true, data: { colorToken: "#7c3aed" } });
    expect(await listTags(userA)).toMatchObject([{ colorToken: "#7c3aed" }]);
  });

  it("accepts a complete form", async () => {
    const tag = await createTagAction({ name: " Math ", colorToken: "info" });
    if (!tag.ok) throw new Error(tag.error);
    const id = await createForA({
      title: "  Essay  ",
      dueAt: "2027-02-01T10:00:00-05:00",
      tagIds: [tag.data.id, tag.data.id],
    });

    expect(await loadTaskAction(id)).toMatchObject({
      ok: true,
      data: { title: "Essay", dueAt: new Date("2027-02-01T15:00:00Z"), tagIds: [tag.data.id] },
    });
  });

  it("explains a duplicate tag", async () => {
    await createTagAction({ name: "Math", colorToken: "info" });
    expect(await createTagAction({ name: "math", colorToken: "info" })).toEqual({
      ok: false,
      error: "You already have a tag with this name.",
    });
  });

  it("refuses a tag that looks the same, because its accent is stored in another way", async () => {
    expect(await createTagAction({ name: "Cafe\u0301", colorToken: "info" })).toMatchObject({ data: { name: "Caf\u00e9" } });
    expect(await createTagAction({ name: "Caf\u00e9", colorToken: "info" })).toMatchObject({ ok: false });
    expect(await listTags(userA)).toHaveLength(1);
  });
});

describe("moving several late tasks at once", () => {
  const next = { dueDate: "2027-01-20", dueAt: null };
  const moving = { dueDate: "2027-01-10", dueAt: null };
  const dates = async (userId = userA) =>
    Object.fromEntries((await listBoardTasks(userId)).map(({ title, dueDate }) => [title, dueDate]));
  async function twoLate() {
    const first = await createForA({ title: "Essay", ...moving });
    const second = await createForA({ title: "Quiz", ...moving });
    return [first, second].map((taskId) => ({ taskId, from: moving, to: next }));
  }

  it("moves all of them, and back again", async () => {
    const changes = await twoLate();
    expect(await changeDuesAction(changes)).toMatchObject({ ok: true });
    expect(await dates()).toEqual({ Essay: "2027-01-20", Quiz: "2027-01-20" });
    const back = changes.map(({ taskId, from, to }) => ({ taskId, from: to, to: from }));
    expect(await changeDuesAction(back)).toMatchObject({ ok: true });
    expect(await dates()).toEqual({ Essay: "2027-01-10", Quiz: "2027-01-10" });
  });

  it("moves none when one was finished in another tab", async () => {
    const changes = await twoLate();
    await moveTaskAction(changes[1].taskId, { status: "done", afterId: null });
    expect(await changeDuesAction(changes)).toMatchObject({ ok: false });
    expect(await dates()).toEqual({ Essay: "2027-01-10", Quiz: "2027-01-10" });
  });

  it("gives User B no way to move User A's tasks, also not among their own", async () => {
    const changes = await twoLate();
    session.userId = userB;
    await createTaskAction(form({ title: "Mine", ...moving }));
    const [mine] = await listBoardTasks(userB);
    const all = [{ taskId: mine.id, from: moving, to: next }, ...changes];
    expect(await changeDuesAction(all)).toMatchObject({ ok: false });
    expect(await dates()).toEqual({ Essay: "2027-01-10", Quiz: "2027-01-10" });
    expect(await dates(userB)).toEqual({ Mine: "2027-01-10" });
  });

  it("doesn't get stuck when two tabs move them in another order", async () => {
    const changes = await twoLate();
    const results = await Promise.all([
      changeDuesAction(changes),
      changeDuesAction(changes.toReversed()),
    ]);
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await dates()).toEqual({ Essay: "2027-01-20", Quiz: "2027-01-20" });
  });

  it.each([[null], [[]], [[{ taskId: "x", from: moving, to: next }]]])("refuses %j", async (changes) => {
    expect(await changeDuesAction(changes)).toMatchObject({ ok: false });
  });

  it("refuses a visitor who is signed out", async () => {
    session.userId = null;
    await expect(changeDuesAction([])).rejects.toThrow("/login");
  });
});
