import { describe, expect, it } from "vitest";

import type { BoardTask, TaskStatus } from "@/db/queries/tasks";
import { applyChange, dropAfter, neighbourMoves, newestFinished } from "@/lib/tasks/board";

const task = (id: string, status: TaskStatus = "todo"): BoardTask => ({
  id,
  title: id,
  status,
  priority: "none",
  dueDate: null,
  dueAt: null,
  completedAt: null,
  tags: [],
  checklistDone: 0,
  checklistTotal: 0,
  planned: null,
});

const board = [task("a"), task("x", "done"), task("b"), task("c"), task("y", "done")];
const column = (tasks: BoardTask[], status: TaskStatus) =>
  tasks.filter((item) => item.status === status).map((item) => item.id);

describe("applyChange", () => {
  it("moves within a column and between columns", () => {
    const down = applyChange(board, { type: "move", id: "a", to: { status: "todo", afterId: "b" } });
    expect(column(down, "todo")).toEqual(["b", "a", "c"]);

    const across = applyChange(board, { type: "move", id: "a", to: { status: "done", afterId: "x" } });
    expect(column(across, "todo")).toEqual(["b", "c"]);
    expect(column(across, "done")).toEqual(["x", "a", "y"]);

    const top = applyChange(board, { type: "move", id: "c", to: { status: "done", afterId: null } });
    expect(column(top, "done")).toEqual(["c", "x", "y"]);
  });

  it("removes a task and does not change the list it was given", () => {
    const before = structuredClone(board);
    expect(column(applyChange(board, { type: "remove", id: "b" }), "todo")).toEqual(["a", "c"]);
    expect(board).toEqual(before);
  });

  it("ignores a task that is gone", () => {
    expect(applyChange(board, { type: "remove", id: "gone" })).toBe(board);
  });
});

describe("neighbourMoves", () => {
  const todo = [task("a"), task("b"), task("c")];
  const after = (id: string, direction: "up" | "down") => {
    const to = neighbourMoves(todo, id)[direction];
    return to && column(applyChange(todo, { type: "move", id, to }), "todo");
  };

  it("moves one place up or down", () => {
    expect(after("b", "up")).toEqual(["b", "a", "c"]);
    expect(after("c", "up")).toEqual(["a", "c", "b"]);
    expect(after("a", "down")).toEqual(["b", "a", "c"]);
  });

  it("offers nothing past either end", () => {
    expect(after("a", "up")).toBeNull();
    expect(after("c", "down")).toBeNull();
  });
});

describe("dropAfter", () => {
  const cards = [
    { id: "a", top: 0, height: 100 },
    { id: "b", top: 110, height: 40 },
  ];

  it("switches sides at the middle of each card", () => {
    expect(dropAfter(cards, 49)).toBeNull();
    expect(dropAfter(cards, 51)).toBe("a");
    expect(dropAfter(cards, 129)).toBe("a");
    expect(dropAfter(cards, 131)).toBe("b");
  });

  it("uses the top of an empty column", () => {
    expect(dropAfter([], 300)).toBeNull();
  });
});

describe("newestFinished", () => {
  const finished = (id: string, day: number | null) => ({
    ...task(id, "done"),
    completedAt: day === null ? null : new Date(Date.UTC(2027, 0, day)),
  });
  const ids = (tasks: BoardTask[]) => tasks.map(({ id }) => id);

  it("keeps the ones finished last, in the order of the column", () => {
    const tasks = [finished("new", 9), finished("old", 1), finished("mid", 5), finished("older", 0)];
    expect(ids(newestFinished(tasks, 2))).toEqual(["new", "mid"]);
    expect(newestFinished(tasks, 4)).toBe(tasks);
  });

  it("shows a card that was just moved, before the server has answered", () => {
    const tasks = [finished("moved", null), finished("a", 1), finished("b", 2)];
    expect(ids(newestFinished(tasks, 2))).toEqual(["moved", "b"]);
  });

  it("shows no more than the limit when several have the same time", () => {
    const tasks = [finished("a", 1), finished("b", 2), finished("c", 1), finished("d", 1)];
    expect(ids(newestFinished(tasks, 3))).toEqual(["a", "b", "c"]);
  });
});
