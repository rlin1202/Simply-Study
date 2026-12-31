import { expect, it } from "vitest";

import type { CalendarTask } from "@/db/queries/calendar";
import { buildWeek } from "@/lib/focus/week";

// 9 PM on March 9 in New York, but already March 10 in UTC.
const NOW = new Date("2027-03-10T02:00:00Z");

const task = (title: string, due: Partial<CalendarTask>): CalendarTask =>
  ({ id: title, title, dueDate: null, dueAt: null, ...due }) as CalendarTask;

it("shows no heading without tasks", () => {
  expect(buildWeek([], NOW, "America/New_York")).toEqual([]);
});

it("groups the tasks by the student's own days", () => {
  const week = buildWeek(
    [
      task("Books", { dueDate: "2027-03-08" }),
      task("Essay", { dueDate: "2027-03-09" }),
      task("Lab report", { dueDate: "2027-03-12" }),
      task("Quiz", { dueAt: new Date("2027-03-11T14:00:00Z") }),
    ],
    NOW,
    "America/New_York",
  );
  expect(week).toEqual([
    {
      label: "Past due",
      tasks: [{ id: "Books", title: "Books", when: "Mar 8", isPastDue: true }],
    },
    {
      label: "Today",
      tasks: [{ id: "Essay", title: "Essay", when: "Due today", isPastDue: false }],
    },
    {
      label: "Thu, Mar 11",
      tasks: [{ id: "Quiz", title: "Quiz", when: "Due 9:00 AM", isPastDue: false }],
    },
    {
      label: "Fri, Mar 12",
      tasks: [{ id: "Lab report", title: "Lab report", when: "", isPastDue: false }],
    },
  ]);
});
