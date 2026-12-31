import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  createTag,
  deleteTag,
  listTags,
  listTagsWithTaskCounts,
  updateTag,
} from "@/db/queries/tags";
import {
  archiveTask,
  createTask,
  deleteTask,
  getTaskDetails,
  listArchivedTasks,
  listBoardTasks,
  moveTask,
  setStepCompleted,
  unarchiveTask,
  updateTask,
  type TaskInput,
  type TaskStatus,
} from "@/db/queries/tasks";
import { tasks } from "@/db/schema";

import { testUserFactory } from "../users";

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
});

const input = (title: string, extra: Partial<TaskInput> = {}): TaskInput => ({
  title,
  descriptionMd: "",
  priority: "none",
  dueDate: null,
  dueAt: null,
  tagIds: [],
  checklist: [],
  ...extra,
});

/** Creates tasks so that the board shows them in the given order. */
async function createInOrder(userId: string, ...titles: string[]) {
  const ids: Record<string, string> = {};
  for (const title of titles.toReversed()) ids[title] = await createTask(userId, input(title));
  return ids;
}

async function column(userId: string, status: TaskStatus) {
  const board = await listBoardTasks(userId);
  return board.filter((task) => task.status === status).map((task) => task.title);
}

const row = async (id: string) => (await db.select().from(tasks).where(eq(tasks.id, id)))[0];

describe("creating and editing", () => {
  it("puts a new task at the top of To-Do", async () => {
    await createTask(userA, input("first"));
    await createTask(userA, input("second"));

    expect(await column(userA, "todo")).toEqual(["second", "first"]);
  });

  it("saves every field and counts the checklist", async () => {
    const tag = await createTag(userA, { name: "Math", colorToken: "info" });
    const saved = input("Essay", {
      descriptionMd: "**Draft** first",
      priority: "high",
      dueDate: "2027-01-15",
      tagIds: [tag!.id],
      checklist: [
        { title: "Outline", isCompleted: true },
        { title: "Write", isCompleted: false },
      ],
    });
    const id = await createTask(userA, saved);

    expect(await getTaskDetails(userA, id)).toEqual({
      id,
      status: "todo",
      version: expect.any(String),
      ...saved,
      checklist: saved.checklist.map((step) => ({ id: expect.any(String), ...step })),
    });
    expect(await listBoardTasks(userA)).toMatchObject([
      { id, tags: [tag], checklistDone: 1, checklistTotal: 2, dueDate: "2027-01-15" },
    ]);
  });

  it("replaces tags and checklist on update, and leaves other tasks alone", async () => {
    const tag = await createTag(userA, { name: "Math", colorToken: "info" });
    const old = input("Old", {
      tagIds: [tag!.id],
      checklist: [{ title: "Step", isCompleted: false }],
    });
    const edited = await createTask(userA, old);
    const other = await createTask(userA, { ...old, title: "Other" });

    const dueAt = new Date("2027-02-01T15:00:00Z");
    expect(await updateTask(userA, edited, input("New", { dueAt }))).toBe("saved");

    expect(await getTaskDetails(userA, edited)).toMatchObject({
      title: "New",
      dueAt,
      tagIds: [],
      checklist: [],
    });
    expect(await getTaskDetails(userA, other)).toMatchObject({ ...old, title: "Other" });
  });

  it("ticks a step only in its own task", async () => {
    const checklist = [{ title: "Step", isCompleted: false }];
    const id = await createTask(userA, input("Essay", { checklist }));
    const other = await createTask(userA, input("Quiz", { checklist }));
    const [step] = (await getTaskDetails(userA, id))!.checklist;
    expect(await setStepCompleted(userA, other, step.id, true)).toBe(false);
    expect((await getTaskDetails(userA, id))!.checklist).toEqual([step]);
  });

  it("refuses a second tag with the same name in another letter case", async () => {
    expect(await createTag(userA, { name: "Math", colorToken: "info" })).not.toBeNull();
    expect(await createTag(userA, { name: "MATH", colorToken: "info" })).toBeNull();
    expect(await createTag(userB, { name: "Math", colorToken: "info" })).not.toBeNull();
  });
});

describe("moving", () => {
  it("places a task below its anchor, in the same column or another", async () => {
    const { a, b, c } = await createInOrder(userA, "a", "b", "c");

    await moveTask(userA, a, { status: "todo", afterId: b });
    expect(await column(userA, "todo")).toEqual(["b", "a", "c"]);

    await moveTask(userA, c, { status: "todo", afterId: null });
    expect(await column(userA, "todo")).toEqual(["c", "b", "a"]);

    await moveTask(userA, b, { status: "in_progress", afterId: null });
    await moveTask(userA, a, { status: "in_progress", afterId: b });
    expect(await column(userA, "todo")).toEqual(["c"]);
    expect(await column(userA, "in_progress")).toEqual(["b", "a"]);
  });

  it("writes only the row that moved", async () => {
    const { a, b, c } = await createInOrder(userA, "a", "b", "c");
    const before = [await row(b), await row(c)];

    await moveTask(userA, a, { status: "todo", afterId: b });

    expect([await row(b), await row(c)]).toEqual(before);
  });

  it("sets the completion time once and clears it when the task is reopened", async () => {
    const { a, b } = await createInOrder(userA, "a", "b");
    await moveTask(userA, a, { status: "done", afterId: null });
    await moveTask(userA, b, { status: "done", afterId: null });
    const { completedAt } = await row(a);
    expect(completedAt).toBeInstanceOf(Date);

    await moveTask(userA, a, { status: "done", afterId: null });
    expect((await row(a)).completedAt).toEqual(completedAt);

    await moveTask(userA, a, { status: "todo", afterId: null });
    expect((await row(a)).completedAt).toBeNull();
  });

  it("undoes a move only while the task is still where it went", async () => {
    const { a, b } = await createInOrder(userA, "a", "b");
    await moveTask(userA, a, { status: "done", afterId: null });
    await moveTask(userA, b, { status: "done", afterId: null });
    // Another tab moves one of them on.
    await moveTask(userA, a, { status: "in_progress", afterId: null });

    expect(await moveTask(userA, a, { status: "todo", afterId: null, from: "done" })).toBe(false);
    expect(await column(userA, "in_progress")).toEqual(["a"]);
    expect(await moveTask(userA, b, { status: "todo", afterId: null, from: "done" })).toBe(true);
    expect(await column(userA, "todo")).toEqual(["b"]);
  });

  it("refuses an anchor that has left the column", async () => {
    const { a, b } = await createInOrder(userA, "a", "b");
    await moveTask(userA, b, { status: "done", afterId: null });

    expect(await moveTask(userA, a, { status: "todo", afterId: b })).toBe(false);
    expect(await column(userA, "todo")).toEqual(["a"]);
  });

  it("gives 8 tasks moved to the same place at once 8 different keys", async () => {
    const titles = Array.from({ length: 8 }, (_, i) => `task ${i}`);
    const ids = Object.values(await createInOrder(userA, ...titles));

    const moved = await Promise.all(
      ids.map((id) => moveTask(userA, id, { status: "in_progress", afterId: null })),
    );

    expect(moved).toEqual(Array(8).fill(true));
    const keys = (await db.select().from(tasks).where(eq(tasks.userId, userA))).map(
      (task) => task.position,
    );
    expect(new Set(keys).size).toBe(8);
  });

  it("never reuses the key of an archived task", async () => {
    const { a, b, c } = await createInOrder(userA, "a", "b", "c");
    await archiveTask(userA, b);
    await moveTask(userA, c, { status: "todo", afterId: a });

    await unarchiveTask(userA, b);

    expect(await column(userA, "todo")).toEqual(["a", "c", "b"]);
    expect((await row(b)).position).not.toBe((await row(c)).position);
  });
});

describe("archiving", () => {
  it("moves a task from the board to the archive and back", async () => {
    const { a } = await createInOrder(userA, "a", "b");
    await archiveTask(userA, a);
    expect(await column(userA, "todo")).toEqual(["b"]);
    expect(await listArchivedTasks(userA)).toEqual([{ id: a, title: "a", status: "todo" }]);

    await unarchiveTask(userA, a);
    expect(await column(userA, "todo")).toEqual(["a", "b"]);
    expect(await listArchivedTasks(userA)).toEqual([]);
  });

  it("refuses what an old tab still offers for a task that has left or come back", async () => {
    const { a, b } = await createInOrder(userA, "a", "b");
    expect(await unarchiveTask(userA, a)).toBe(false);
    await archiveTask(userA, a);
    const archived = await row(a);

    expect(await archiveTask(userA, a)).toBe(false);
    expect(await moveTask(userA, a, { status: "done", afterId: null })).toBe(false);
    expect(await moveTask(userA, b, { status: "todo", afterId: a })).toBe(false);
    expect(await row(a)).toEqual(archived);
  });

  it("does not show User B what User A archived", async () => {
    await archiveTask(userA, await createTask(userA, input("Private")));

    expect(await listArchivedTasks(userA)).toHaveLength(1);
    expect(await listArchivedTasks(userB)).toEqual([]);
  });
});

describe("tenant isolation", () => {
  it("shows User B none of User A's tasks or tags", async () => {
    const id = await createTask(userA, input("Private"));
    await createTag(userA, { name: "Private", colorToken: "info" });

    expect(await listBoardTasks(userB)).toEqual([]);
    expect(await listTags(userB)).toEqual([]);
    expect(await listTagsWithTaskCounts(userB)).toEqual([]);
    expect(await getTaskDetails(userB, id)).toBeNull();
  });

  it("lets User B change none of User A's rows", async () => {
    const tag = await createTag(userA, { name: "Math", colorToken: "info" });
    const id = await createTask(
      userA,
      input("Private", { tagIds: [tag!.id], checklist: [{ title: "Step", isCompleted: false }] }),
    );
    const before = [await row(id), await getTaskDetails(userA, id)];

    expect(await updateTask(userB, id, input("Changed"))).toBe("missing");
    expect(await moveTask(userB, id, { status: "done", afterId: null })).toBe(false);
    expect(await archiveTask(userB, id)).toBe(false);
    expect(await deleteTask(userB, id)).toBe(false);
    expect(await deleteTag(userB, tag!.id)).toBe(false);
    expect(await updateTag(userB, tag!.id, { name: "Changed", colorToken: "danger" })).toBe(
      "not-found",
    );

    expect([await row(id), await getTaskDetails(userA, id)]).toEqual(before);
    expect(await listTags(userA)).toEqual([tag]);

    // Only an archived task can be restored, so the check above can't cover this one.
    await archiveTask(userA, id);
    expect(await unarchiveTask(userB, id)).toBe(false);
    expect((await row(id)).archivedAt).not.toBeNull();
  });

  it("does not let User B use User A's tag or anchor", async () => {
    const tag = await createTag(userA, { name: "Math", colorToken: "info" });
    const anchor = await createTask(userA, input("Anchor"));

    const id = await createTask(userB, input("Mine", { tagIds: [tag!.id] }));

    expect((await getTaskDetails(userB, id))?.tagIds).toEqual([]);
    expect(await moveTask(userB, id, { status: "todo", afterId: anchor })).toBe(false);
  });
});

describe("changing tags", () => {
  const math = { name: "Math", colorToken: "info" };

  it("shows a new name and color on every task, and counts the tasks", async () => {
    const tag = await createTag(userA, math);
    const unused = await createTag(userA, { name: "art", colorToken: "neutral" });
    await createTask(userA, input("One", { tagIds: [tag!.id] }));
    const second = await createTask(userA, input("Two", { tagIds: [tag!.id] }));
    await archiveTask(userA, second);

    const changed = { name: "Calculus", colorToken: "danger" };
    expect(await updateTag(userA, tag!.id, changed)).toBe("saved");

    expect(await listTagsWithTaskCounts(userA)).toEqual([
      { ...unused, taskCount: 0 },
      { id: tag!.id, ...changed, taskCount: 2 },
    ]);
    expect((await listBoardTasks(userA))[0].tags).toEqual([{ id: tag!.id, ...changed }]);
  });

  it("refuses a name that another tag has in any case, but allows a new case of its own", async () => {
    const tag = await createTag(userA, math);
    await createTag(userA, { name: "Art", colorToken: "neutral" });
    await createTag(userB, { name: "Physics", colorToken: "neutral" });

    expect(await updateTag(userA, tag!.id, { ...math, name: "ART" })).toBe("name-taken");
    expect(await updateTag(userA, tag!.id, { ...math, name: "MATH" })).toBe("saved");
    // Another user's tags do not matter.
    expect(await updateTag(userA, tag!.id, { ...math, name: "Physics" })).toBe("saved");
  });

  it("gives a name to only one of two tags that ask at once", async () => {
    const ids = [
      (await createTag(userA, math))!.id,
      (await createTag(userA, { ...math, name: "Art" }))!.id,
    ];

    const outcomes = await Promise.all(
      ids.map((id) => updateTag(userA, id, { ...math, name: "Shared" })),
    );

    expect(outcomes.toSorted()).toEqual(["name-taken", "saved"]);
  });

  it("deletes a tag without its tasks", async () => {
    const tag = await createTag(userA, math);
    const id = await createTask(userA, input("Essay", { tagIds: [tag!.id] }));

    expect(await deleteTag(userA, tag!.id)).toBe(true);

    expect(await listTags(userA)).toEqual([]);
    expect(await getTaskDetails(userA, id)).toMatchObject({ title: "Essay", tagIds: [] });
  });
});
