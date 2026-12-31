import { describe, expect, it } from "vitest";

import type { CalendarTask } from "@/db/queries/calendar";
import type { DayItem } from "@/lib/calendar/agenda";
import { mostImportant } from "@/lib/calendar/most-important";

type Item = DayItem<CalendarTask>;
const task = (key: string, status: CalendarTask["status"] = "todo") =>
  ({ kind: "task", key, task: { status } }) as Item;
const event = (key: string) => ({ kind: "event", key }) as Item;
const reminder = (key: string) => ({ kind: "reminder", key }) as Item;

/** The two that show. Keys that start with "over" or "late" are that. */
const shown = (...items: Item[]) =>
  mostImportant(items, 2, {
    isOver: ({ key }) => key.startsWith("over"),
    isLate: ({ key }) => key.startsWith("late"),
  }).map(({ key }) => key);

describe("the most important items of a day", () => {
  it("shows a deadline at the end of the day instead of what is over", () => {
    expect(shown(event("over 9 AM"), event("over 1 PM"), task("11:59 PM"))).toEqual(["over 9 AM", "11:59 PM"]);
    expect(shown(event("over 9 AM"), event("6 PM"), task("11:59 PM"))).toEqual(["6 PM", "11:59 PM"]);
  });

  it("shows a late task before finished ones and other open ones", () => {
    expect(shown(task("done", "done"), task("8 PM"), task("9 PM"), task("late"))).toEqual(["8 PM", "late"]);
  });

  it("does not hide an exam behind homework", () => {
    expect(shown(event("exam"), task("homework 1"), task("homework 2"))).toEqual(["exam", "homework 1"]);
  });

  it("gives reminders only the room that is left", () => {
    expect(shown(reminder("daily"), event("over"), task("done", "done"))).toEqual(["over", "done"]);
    expect(shown(reminder("daily"), reminder("weekly"), task("essay"))).toEqual(["daily", "essay"]);
  });
});
