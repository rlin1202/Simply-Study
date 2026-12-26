import { describe, expect, it } from "vitest";

import type { CalendarTask } from "@/db/queries/calendar";
import type { EventEntry } from "@/lib/calendar/month";
import { buildHomeAgenda, homeRange } from "@/lib/home/agenda";

// 10:00 AM on Friday, January 2, 2026 in New York.
const NOW = new Date("2026-01-02T15:00:00Z");
const TODAY = "2026-01-02";

const task = (title: string, due: Partial<CalendarTask>): CalendarTask => ({
  id: title,
  title,
  status: "todo",
  dueDate: null,
  dueAt: null,
  ...due,
});
const event = (id: string, extra: Partial<EventEntry> = {}): EventEntry => ({
  eventId: id,
  key: `${id}/`,
  firstDay: TODAY,
  lastDay: TODAY,
  startsAt: null,
  endsAt: null,
  ...extra,
});
const build = (tasks: CalendarTask[], entries: EventEntry[] = []) =>
  buildHomeAgenda({
    tasks,
    entries,
    titles: new Map(entries.map(({ eventId }) => [eventId, eventId])),
    now: NOW,
    timeZone: "America/New_York",
  });
const words = (rows: { title: string; when: string }[]) =>
  rows.map(({ title, when }) => `${title}: ${when}`);

describe("homeRange", () => {
  it("covers today and the seven days after it", () => {
    expect(homeRange("2026-12-28")).toEqual({ from: "2026-12-28", to: "2027-01-04" });
  });
});

describe("buildHomeAgenda", () => {
  it("lists past due tasks from the oldest, with the year when it is another one", () => {
    const { pastDue, today } = build([
      task("Yesterday", { dueDate: "2026-01-01" }),
      task("Books", { dueDate: "2025-12-23" }),
      task("Quiz", { dueAt: new Date("2026-01-02T14:59:00Z") }),
      task("Lab", { dueAt: new Date("2025-12-31T15:00:00Z") }),
    ]);
    expect(words(pastDue)).toEqual([
      "Books: Dec 23, 2025",
      "Lab: Dec 31, 2025",
      "Yesterday: Jan 1",
      "Quiz: 9:59 AM",
    ]);
    expect(pastDue.every((row) => row.isPastDue)).toBe(true);
    expect(today).toEqual([]);
  });

  it("does not call a task late on its day, or at its exact time", () => {
    const { pastDue, today } = build([
      task("Reading", { dueDate: TODAY }),
      task("Quiz", { dueAt: NOW }),
    ]);
    expect(pastDue).toEqual([]);
    expect(words(today)).toEqual(["Reading: Due today", "Quiz: Due 10:00 AM"]);
  });

  it("mixes today's tasks and events by time", () => {
    const { today } = build(
      [task("Forum", { dueAt: new Date("2026-01-03T04:59:00Z") })],
      [
        event("Holiday"),
        event("Study group", {
          startsAt: new Date("2026-01-02T19:00:00Z"),
          endsAt: new Date("2026-01-02T20:30:00Z"),
        }),
      ],
    );
    expect(words(today)).toEqual([
      "Holiday: All day",
      "Study group: 2:00 PM to 3:30 PM",
      "Forum: Due 11:59 PM",
    ]);
    expect(today.map((row) => row.href)).toEqual([
      "/calendar?date=2026-01-02",
      "/calendar?date=2026-01-02",
      "/tasks",
    ]);
  });

  it("lists each of the next seven days, also the empty ones", () => {
    const { day, today, upcoming } = build(
      [
        task("Tomorrow", { dueDate: "2026-01-03" }),
        task("Last", { dueDate: "2026-01-09" }),
        task("Too late", { dueDate: "2026-01-10" }),
      ],
      [event("Trip", { firstDay: "2026-01-03", lastDay: "2026-01-04" })],
    );
    expect(day).toBe(TODAY);
    expect(today).toEqual([]);
    expect(upcoming.map(({ day, rows }) => [day, ...words(rows)])).toEqual([
      ["2026-01-03", "Tomorrow: Due", "Trip: All day"],
      ["2026-01-04", "Trip: All day"],
      ["2026-01-05"],
      ["2026-01-06"],
      ["2026-01-07"],
      ["2026-01-08"],
      ["2026-01-09", "Last: Due"],
    ]);
  });
});
