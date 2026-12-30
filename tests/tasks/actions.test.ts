import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  archiveTaskAction,
  changeDueAction,
  createTagAction,
  createTaskAction,
  deleteTaskAction,
  loadTaskAction,
  moveTaskAction,
  unarchiveTaskAction,
  updateTaskAction,
} from "@/app/(app)/tasks/actions";
import { listTags } from "@/db/queries/tags";
import { listBoardTasks } from "@/db/queries/tasks";
import type { TaskFormValues } from "@/lib/tasks/input";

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
    const results = await Promise.all(
      ["A", "B"].map((title) => updateTaskAction(id, form({ title }), version)),
    );
    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
  });

  it("still saves after the card was moved", async () => {
    const id = await createForA();
    const version = await versionOf(id);
    await moveTaskAction(id, { status: "done", afterId: null });
    expect(await updateTaskAction(id, form({ title: "New" }), version)).toMatchObject({ ok: true });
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
});
