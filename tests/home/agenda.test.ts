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
  occurrence: "",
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
  it("lists the most recently late task first, with the year when it is another one", () => {
    const { pastDue, upcoming } = build([
      task("Yesterday", { dueDate: "2026-01-01" }),
      task("Books", { dueDate: "2025-12-23" }),
      // Late before "Yesterday", which had until the end of the day.
      task("Yesterday noon", { dueAt: new Date("2026-01-01T17:00:00Z") }),
      task("Yesterday evening", { dueAt: new Date("2026-01-01T23:00:00Z") }),
      task("Quiz", { dueAt: new Date("2026-01-02T14:59:00Z") }),
      task("Lab", { dueAt: new Date("2025-12-31T15:00:00Z") }),
    ]);
    expect(words(pastDue)).toEqual([
      "Quiz: 9:59 AM",
      "Yesterday: Jan 1",
      "Yesterday evening: Jan 1",
      "Yesterday noon: Jan 1",
      "Lab: Dec 31, 2025",
      "Books: Dec 23, 2025",
    ]);
    expect(upcoming).toEqual([]);
  });

  it("does not call a task late on its day, or at its exact time", () => {
    const { pastDue, upcoming } = build([
      task("Reading", { dueDate: TODAY }),
      task("Quiz", { dueAt: NOW }),
    ]);
    expect(pastDue).toEqual([]);
    expect(words(upcoming[0].items)).toEqual(["Reading: Due today", "Quiz: Due 10:00 AM"]);
  });

  it("mixes today's tasks and events by time", () => {
    const { upcoming } = build(
      [task("Forum", { dueAt: new Date("2026-01-03T04:59:00Z") })],
      [
        event("Holiday"),
        event("Study group", {
          startsAt: new Date("2026-01-02T19:00:00Z"),
          endsAt: new Date("2026-01-02T20:30:00Z"),
        }),
      ],
    );
    expect(words(upcoming[0].items)).toEqual([
      "Holiday: All day",
      "Study group: 2:00 PM to 3:30 PM",
      "Forum: Due 11:59 PM",
    ]);
  });

  it("lists only days with something on them, from today to seven days ahead", () => {
    const { day, upcoming } = build(
      [
        task("Tomorrow", { dueDate: "2026-01-03" }),
        task("Last", { dueDate: "2026-01-09" }),
        task("Too late", { dueDate: "2026-01-10" }),
      ],
      [event("Trip", { firstDay: "2026-01-03", lastDay: "2026-01-04" })],
    );
    expect(day).toBe(TODAY);
    expect(upcoming.map(({ day, items }) => [day, ...words(items)])).toEqual([
      ["2026-01-03", "Tomorrow: Due", "Trip: Until Jan 4"],
      ["2026-01-09", "Last: Due"],
    ]);
  });
});
