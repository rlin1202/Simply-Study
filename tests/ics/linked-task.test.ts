import { describe, expect, it } from "vitest";

import { dueFromEvent, movedTaskDue } from "@/lib/ics/linked-task";

import { parseEvent } from "./helpers";

const monday = parseEvent("DTSTART:20250310T120000Z");
const tuesday = parseEvent("DTSTART:20250311T120000Z");
const allDay = parseEvent("DTSTART:20250312");

describe("the due date of a task made from an event", () => {
  it("uses the start, as a date or an instant", () => {
    expect(dueFromEvent(allDay)).toEqual({ dueDate: "2025-03-12", dueAt: null });
    expect(dueFromEvent(monday)).toEqual({ dueDate: null, dueAt: new Date("2025-03-10T12:00:00Z") });
  });

  it("moves an untouched task with its event, also between timed and all-day", () => {
    // A new Date object, as the database would return.
    const task = { dueDate: null, dueAt: new Date("2025-03-10T12:00:00Z") };
    expect(movedTaskDue(task, monday, tuesday)).toEqual(dueFromEvent(tuesday));
    expect(movedTaskDue(task, monday, allDay)).toEqual(dueFromEvent(allDay));
    expect(movedTaskDue(dueFromEvent(allDay), allDay, monday)).toEqual(dueFromEvent(monday));
  });

  it.each([
    ["another time", { dueDate: null, dueAt: new Date("2025-03-10T09:00:00Z") }],
    ["the same day without a time", { dueDate: "2025-03-10", dueAt: null }],
    ["no date", { dueDate: null, dueAt: null }],
  ])("leaves a task alone if the user gave it %s", (_, task) => {
    expect(movedTaskDue(task, monday, tuesday)).toBeNull();
  });

  it("does nothing if only other details of the event changed", () => {
    expect(movedTaskDue(dueFromEvent(monday), monday, { ...monday })).toBeNull();
  });
});
