import { describe, expect, it } from "vitest";

import type { Reminder } from "@/db/queries/own-reminders";
import { MAX_ENTRIES } from "@/lib/calendar/month";
import { NO_REPEAT } from "@/lib/calendar/repeat";
import { nextReminders, placeReminders } from "@/lib/reminders/place";

const NEW_YORK = "America/New_York";
const MARCH = { from: "2027-02-28", to: "2027-04-10" };
const nine = new Date("2027-03-08T14:00Z");
const reminder = (extra: Partial<Reminder> = {}): Reminder => ({
  id: "r",
  title: "Call home",
  startsAt: nine,
  timezone: NEW_YORK,
  isAllDay: false,
  rrule: null,
  rruleUntilAt: null,
  repeat: NO_REPEAT,
  byEmail: false,
  due: null,
  upcoming: [],
  version: "",
  ...extra,
});
const days = (extra: Partial<Reminder>, viewer = NEW_YORK, range = MARCH) =>
  placeReminders([reminder(extra)], range, viewer).map(({ day }) => day);

describe("in the calendar", () => {
  it("shows one time, or every time of a series, also across a change of the clocks", () => {
    expect(days({})).toEqual(["2027-03-08"]);
    expect(days({ rrule: "FREQ=WEEKLY;BYDAY=MO", rruleUntilAt: new Date("2027-03-22T14:00Z") })).toEqual([
      "2027-03-08",
      "2027-03-15",
      "2027-03-22",
    ]);
  });

  it("only shows the days that were asked for", () => {
    const daily = { rrule: "FREQ=DAILY", startsAt: new Date("2026-01-01T14:00Z") };
    expect(days(daily, NEW_YORK, { from: "2027-03-01", to: "2027-03-02" })).toEqual(["2027-03-01", "2027-03-02"]);
    expect(days({}, NEW_YORK, { from: "2027-03-09", to: "2027-03-20" })).toEqual([]);
  });

  it("puts a time on the clock of the viewer, and a day without one stays where it is", () => {
    expect(days({}, "Pacific/Auckland")).toEqual(["2027-03-09"]);
    expect(days({ isAllDay: true }, "Pacific/Auckland")).toEqual(["2027-03-08"]);
  });

  it("stops at a number that a page can hold", () => {
    const many = Array.from({ length: 200 }, (_, i) => reminder({ id: `${i}`, rrule: "FREQ=DAILY", startsAt: new Date("2026-01-01T14:00Z") }));
    expect(placeReminders(many, MARCH, NEW_YORK)).toHaveLength(MAX_ENTRIES);
  });
});

describe("what is coming up", () => {
  const next = (extra: Partial<Reminder>) =>
    nextReminders([reminder(extra)], new Date("2027-03-08T20:00Z"), NEW_YORK).map(({ day }) => day);
  const tomorrow = new Date("2027-03-09T14:00Z");
  const later = new Date("2027-03-10T14:00Z");

  it("lists a reminder once, at its next time", () => {
    expect(next({ upcoming: [tomorrow, later] })).toEqual(["2027-03-09"]);
    expect(next({ due: nine, upcoming: [tomorrow, later] })).toEqual(["2027-03-09"]);
    expect(next({ due: nine })).toEqual([]);
  });

  it("keeps one without a time for today until it is done", () => {
    expect(next({ isAllDay: true, due: nine, upcoming: [tomorrow] })).toEqual(["2027-03-08"]);
    expect(next({ isAllDay: true, upcoming: [tomorrow] })).toEqual(["2027-03-09"]);
    expect(next({ isAllDay: true, due: new Date("2027-03-07T14:00Z") })).toEqual([]);
  });
});
