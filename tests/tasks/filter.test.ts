import { describe, expect, it } from "vitest";

import {
  countChoices,
  matches,
  NO_FILTER,
  readFilter,
  writeFilter,
  type Filterable,
  type TaskFilter,
} from "@/lib/tasks/filter";

const NEW_YORK = "America/New_York";
const now = Date.parse("2027-01-15T19:00:00Z"); // January 15, 2 PM in New York

const task = (extra: Partial<Filterable> = {}): Filterable => ({
  status: "todo",
  priority: "none",
  dueDate: null,
  dueAt: null,
  tagIds: [],
  ...extra,
});
const shows = (extra: Partial<Filterable>, filter: Partial<TaskFilter>, at: number | null = now) =>
  matches(task(extra), { ...NO_FILTER, ...filter }, at, NEW_YORK);

describe("matches", () => {
  it("shows everything without a filter", () => {
    expect(shows({ priority: "low", dueDate: "2020-01-01" }, {})).toBe(true);
  });

  it("needs one of the tags and one of the priorities, and both when both are chosen", () => {
    const filter = { tagIds: ["math", "art"], priorities: ["high", "medium"] as const };
    const both = { tagIds: [...filter.tagIds], priorities: [...filter.priorities] };
    expect(shows({ tagIds: ["art", "gym"], priority: "medium" }, both)).toBe(true);
    expect(shows({ tagIds: ["gym"], priority: "medium" }, both)).toBe(false);
    expect(shows({ tagIds: ["art"], priority: "low" }, both)).toBe(false);
    expect(shows({ priority: "none" }, { priorities: ["none"] })).toBe(true);
  });

  it.each([
    ["late", { dueDate: "2027-01-14" }, true],
    ["late", { dueDate: "2027-01-15" }, false],
    ["late", { dueDate: "2027-01-14", status: "done" }, false],
    ["today", { dueDate: "2027-01-15" }, true],
    ["today", { dueDate: "2027-01-16" }, false],
    // Already January 16 in UTC, but still the 15th for the student.
    ["today", { dueAt: new Date("2027-01-16T04:59:00Z") }, true],
    ["today", { dueAt: new Date("2027-01-16T05:00:00Z") }, false],
    ["week", { dueDate: "2027-01-15" }, true],
    ["week", { dueDate: "2027-01-21" }, true],
    ["week", { dueDate: "2027-01-22" }, false],
    ["week", { dueDate: "2027-01-14" }, false],
    ["week", {}, false],
    ["none", {}, true],
    ["none", { dueAt: new Date(now) }, false],
  ] as const)("due %s: %j is %s", (due, extra, expected) => {
    expect(shows(extra, { due })).toBe(expected);
  });

  it("leaves the due date out until the browser's clock is known", () => {
    expect(shows({}, { due: "today" }, null)).toBe(true);
    expect(shows({}, { due: "today", priorities: ["high"] }, null)).toBe(false);
  });
});

describe("the address", () => {
  const tags = [{ id: "math" }, { id: "art" }];

  it("gives back the same filter, and keeps what else is in it", () => {
    const filter: TaskFilter = { tagIds: ["math", "art"], priorities: ["high", "none"], due: "week" };
    const params = new URLSearchParams("task=essay&tag=old&due=today");
    writeFilter(params, filter);
    expect(params.get("task")).toBe("essay");
    expect(readFilter(params, tags)).toEqual(filter);
    writeFilter(params, NO_FILTER);
    expect(params.toString()).toBe("task=essay");
  });

  it("ignores a deleted tag and anything it doesn't know", () => {
    const params = new URLSearchParams("tag=gone&priority=urgent&due=someday");
    expect(readFilter(params, tags)).toEqual(NO_FILTER);
    expect(countChoices(readFilter(params, tags))).toBe(0);
  });
});
