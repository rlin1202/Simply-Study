import { describe, expect, it } from "vitest";

import { dayAfterKey, groupByDay, timeLabel, type DatedTask } from "@/lib/calendar/agenda";
import { monthGrid, placeEvents, type MonthEvent } from "@/lib/calendar/month";

import { parseEvent } from "../ics/helpers";

const MARCH = monthGrid("2025-03-14");
const ZONE = "America/New_York";

const place = (...events: string[][]) =>
  placeEvents(
    events.map((lines, i): MonthEvent => ({ ...parseEvent(...lines), id: `event ${i}`, replacedKeys: [] })),
    MARCH,
    ZONE,
  );
const label = (day: string, ...lines: string[]) => timeLabel(place(lines)[0], day, ZONE);

describe("the items of a day", () => {
  it("lists whole days first and then goes by time, with tasks and events together", () => {
    const entries = place(
      ["DTSTART:20250314T150000Z"],
      ["DTSTART:20250314"],
      // Began the day before, so it is already going on when the day starts.
      ["DTSTART:20250314T010000Z", "DTEND:20250314T200000Z"],
    );
    const tasks: DatedTask[] = [
      { id: "day", dueDate: "2025-03-14", dueAt: null },
      { id: "noon", dueDate: null, dueAt: new Date("2025-03-14T16:00:00Z") },
      { id: "late", dueDate: null, dueAt: new Date("2025-03-15T03:59:00Z") },
    ];
    const remind = (id: string, isAllDay: boolean) => {
      const time = new Date("2025-03-14T15:00:00Z");
      return { key: id, reminderId: id, time, day: "2025-03-14", isAllDay };
    };
    const reminders = [remind("reminder", false), remind("reminder without a time", true)];
    const items = groupByDay(entries, tasks, MARCH, ZONE, reminders).get("2025-03-14")!;
    const idOf = (item: (typeof items)[number]) =>
      item.kind === "task" ? item.task.id : item.kind === "event" ? item.entry.eventId : item.key;
    expect(items.map(idOf)).toEqual([
      "day",
      "event 1",
      "event 2",
      "reminder without a time",
      "event 0",
      "reminder",
      "noon",
      "late",
    ]);
  });

  it("shows a long event on each day it covers, but only inside the grid", () => {
    const entries = place(["DTSTART:20250403", "DTEND:20250410"]);
    const days = groupByDay(entries, [], MARCH, ZONE);
    expect([...days.keys()]).toEqual(["2025-04-03", "2025-04-04", "2025-04-05"]);
  });
});

describe("the time of an event", () => {
  it("shows a range, one moment, or the whole day", () => {
    expect(label("2025-03-14", "DTSTART:20250314T130000Z", "DTEND:20250314T141500Z")).toBe(
      "9:00 AM to 10:15 AM",
    );
    expect(label("2025-03-14", "DTSTART:20250315T035900Z")).toBe("11:59 PM");
    expect(label("2025-03-14", "DTSTART:20250314")).toBe("All day");
  });

  it("depends on the day for an event that crosses midnight", () => {
    const trip = ["DTSTART:20250314T130000Z", "DTEND:20250316T160000Z"];
    expect(["2025-03-14", "2025-03-15", "2025-03-16"].map((day) => label(day, ...trip))).toEqual([
      "From 9:00 AM",
      "All day",
      "Until 12:00 PM",
    ]);
  });
});

describe("moving with the keyboard", () => {
  // March 14, 2025 is a Friday.
  it.each([
    ["ArrowLeft", "2025-03-13"],
    ["ArrowRight", "2025-03-15"],
    ["ArrowUp", "2025-03-07"],
    ["ArrowDown", "2025-03-21"],
    ["Home", "2025-03-09"],
    ["End", "2025-03-15"],
    ["PageUp", "2025-02-14"],
    ["PageDown", "2025-04-14"],
  ])("%s goes to %s", (key, day) => expect(dayAfterKey("2025-03-14", key)).toBe(day));

  it("ignores other keys", () => expect(dayAfterKey("2025-03-14", "Tab")).toBeNull());
});
