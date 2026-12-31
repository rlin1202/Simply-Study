import { describe, expect, it } from "vitest";

import type { CalendarTask } from "@/db/queries/calendar";
import type { EventEntry } from "@/lib/calendar/month";
import { buildUpcoming, isOver, upcomingRange } from "@/lib/calendar/upcoming";

// 10:00 AM on Friday, January 2, 2026 in New York.
const NOW = new Date("2026-01-02T15:00:00Z");

const task = (title: string, due: Partial<CalendarTask>): CalendarTask => ({
  id: title,
  title,
  status: "todo",
  dueDate: null,
  dueAt: null,
  ...due,
});
const allDay = (id: string, firstDay: string, lastDay = firstDay): EventEntry => ({
  eventId: id,
  key: `${id}/${firstDay}`,
  occurrence: "",
  firstDay,
  lastDay,
  startsAt: null,
  endsAt: null,
});
const timed = (id: string, days: [string, string], start: string, end: string): EventEntry => ({
  ...allDay(id, ...days),
  startsAt: new Date(start),
  endsAt: new Date(end),
});
/** Each day as one line, such as "2026-01-05: Essay (Due)". */
const build = (tasks: CalendarTask[], entries: EventEntry[] = []) =>
  buildUpcoming({
    tasks,
    entries,
    titles: new Map(entries.map(({ eventId }) => [eventId, eventId])),
    now: NOW,
    timeZone: "America/New_York",
  }).map(({ day, items }) => `${day}: ${items.map(({ title, when }) => `${title} (${when})`).join(", ")}`);

describe("an event is over", () => {
  const today = "2026-01-02";
  const days: [string, string] = [today, today];
  const over = (entry: EventEntry) => isOver(entry, NOW, today);

  it("once it has ended, and not while it goes on", () => {
    expect(over(timed("Ended", days, "2026-01-02T14:00:00Z", "2026-01-02T15:00:00Z"))).toBe(true);
    expect(over(timed("Going on", days, "2026-01-02T14:00:00Z", "2026-01-02T15:01:00Z"))).toBe(false);
  });

  it("right after its moment when it has no length", () => {
    expect(over(timed("Quiz", days, "2026-01-02T14:59:00Z", "2026-01-02T14:59:00Z"))).toBe(true);
    expect(over(timed("Quiz", days, "2026-01-02T15:00:00Z", "2026-01-02T15:00:00Z"))).toBe(false);
  });

  it("after its last day when it lasts whole days", () => {
    expect(over(allDay("Break", "2025-12-20", "2026-01-01"))).toBe(true);
    expect(over(allDay("Break", "2025-12-20", today))).toBe(false);
  });
});

describe("the upcoming days", () => {
  it("cover today and the 30 days after it", () => {
    expect(upcomingRange("2026-01-02")).toEqual({ from: "2026-01-02", to: "2026-02-01" });
  });

  it("are only those with something on them, in order", () => {
    expect(
      build(
        [
          task("Essay", { dueDate: "2026-01-20" }),
          task("Reading", { dueDate: "2026-01-05" }),
          // 11:59 PM on January 5 in New York is already January 6 in UTC.
          task("Quiz", { dueAt: new Date("2026-01-06T04:59:00Z") }),
        ],
        [allDay("Lecture", "2026-01-09")],
      ),
    ).toEqual([
      "2026-01-05: Reading (Due), Quiz (Due 11:59 PM)",
      "2026-01-09: Lecture (All day)",
      "2026-01-20: Essay (Due)",
    ]);
    expect(build([])).toEqual([]);
  });

  it("leave out finished tasks and what is over today", () => {
    const today: [string, string] = ["2026-01-02", "2026-01-02"];
    expect(
      build(
        [
          task("Finished", { dueDate: "2026-01-05", status: "done" }),
          task("Missed", { dueAt: new Date("2026-01-02T14:00:00Z") }),
          task("Tonight", { dueAt: new Date("2026-01-03T01:00:00Z") }),
        ],
        [
          timed("Over", today, "2026-01-02T13:00:00Z", "2026-01-02T15:00:00Z"),
          timed("Going on", today, "2026-01-02T14:30:00Z", "2026-01-02T15:30:00Z"),
          timed("This moment", today, "2026-01-02T15:00:00Z", "2026-01-02T15:00:00Z"),
        ],
      ),
    ).toEqual([
      "2026-01-02: Going on (9:30 AM to 10:30 AM), This moment (10:00 AM), Tonight (Due 8:00 PM)",
    ]);
  });

  it("list an event over several days once, with its last day", () => {
    expect(
      build(
        [],
        [
          allDay("Break", "2025-12-20", "2026-01-11"),
          allDay("Conference", "2026-01-14", "2026-01-16"),
          timed("Trip", ["2026-01-20", "2026-01-22"], "2026-01-20T14:00:00Z", "2026-01-22T20:00:00Z"),
        ],
      ),
    ).toEqual([
      "2026-01-02: Break (Until Jan 11)",
      "2026-01-14: Conference (Until Jan 16)",
      "2026-01-20: Trip (From 9:00 AM until Jan 22)",
    ]);
  });
});

it("shows reminders with their time, or as a whole day", () => {
  const remind = (id: string, isAllDay: boolean) => ({
    key: id,
    reminderId: id,
    time: new Date("2026-01-03T14:00:00Z"),
    day: "2026-01-03",
    isAllDay,
  });
  const [{ items }] = buildUpcoming({
    tasks: [],
    entries: [],
    reminders: [remind("Call", false), remind("Milk", true)],
    titles: new Map([["Call", "Call home"], ["Milk", "Buy milk"]]),
    now: NOW,
    timeZone: "America/New_York",
  });
  expect(items.map(({ kind, title, when }) => [kind, title, when])).toEqual([
    ["reminder", "Buy milk", "All day"],
    ["reminder", "Call home", "9:00 AM"],
  ]);
});
