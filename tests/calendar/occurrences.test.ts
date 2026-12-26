import { describe, expect, it } from "vitest";

import { listOccurrences, type Series } from "@/lib/calendar/occurrences";
import { TimeZones } from "@/lib/ics/time";

import { parseEvent } from "../ics/helpers";

function list(lines: string[], from: string, to: string, replaced: string[] = []) {
  const event = parseEvent(...lines);
  if (!event.rrule) throw new Error("The event does not repeat");
  return listOccurrences(event as Series, new Set(replaced), { from, to }, new TimeZones());
}
const keys = (...args: Parameters<typeof list>) => list(...args).map(({ key }) => key);

const CLASS = [
  "DTSTART;TZID=America/New_York:20250106T090000",
  "DTEND;TZID=America/New_York:20250106T101500",
];

describe("timed series", () => {
  it("keeps the clock time when daylight saving time begins", () => {
    const occurrences = list([...CLASS, "RRULE:FREQ=WEEKLY"], "2025-03-02", "2025-03-14");
    expect(occurrences.map(({ timing }) => timing.startsAt?.toISOString())).toEqual([
      "2025-03-03T14:00:00.000Z",
      "2025-03-10T13:00:00.000Z",
    ]);
    expect(occurrences[1].timing).toMatchObject({
      isAllDay: false,
      endsAt: new Date("2025-03-10T14:15:00Z"),
      timezone: "America/New_York",
    });
  });

  it("ends a day later at the same clock time, also when daylight saving time begins", () => {
    // On March 9, 2025, New York clocks jump from 2:00 to 3:00.
    const start = "DTSTART;TZID=America/New_York:20250301T120000";
    const ends = (...lines: string[]) =>
      list([start, ...lines, "RRULE:FREQ=WEEKLY;COUNT=3"], "2025-03-01", "2025-03-31").map(
        ({ timing }) => timing.endsAt?.toISOString(),
      );
    expect(ends("DURATION:P1D")).toEqual([
      "2025-03-02T17:00:00.000Z",
      "2025-03-09T16:00:00.000Z",
      "2025-03-16T16:00:00.000Z",
    ]);
    // Hours are exact, whatever the clock says, and so is the time between DTSTART and DTEND.
    const exactDay = [
      "2025-03-02T17:00:00.000Z",
      "2025-03-09T17:00:00.000Z",
      "2025-03-16T16:00:00.000Z",
    ];
    expect(ends("DURATION:PT24H")).toEqual(exactDay);
    expect(ends("DTEND;TZID=America/New_York:20250302T120000")).toEqual(exactDay);
    expect(ends("DURATION:P1DT2H")).toEqual([
      "2025-03-02T19:00:00.000Z",
      "2025-03-09T18:00:00.000Z",
      "2025-03-16T18:00:00.000Z",
    ]);
  });

  it("keeps the written time when the clock skips the start", () => {
    // On March 9, 2025, New York clocks jump from 2:00 to 3:00.
    const lines = [
      "DTSTART;TZID=America/New_York:20250309T023045",
      "RRULE:FREQ=DAILY;COUNT=4",
      "EXDATE;TZID=America/New_York:20250311T023045",
    ];
    expect(keys(lines, "2025-03-01", "2025-03-31")).toEqual([
      "2025-03-09T07:30:45.000Z",
      "2025-03-10T06:30:45.000Z",
      "2025-03-12T06:30:45.000Z",
    ]);
  });

  it("keeps the written weekday when the clock skips a whole day", () => {
    // Samoa crossed the date line and had no December 30, 2011, which was a Friday.
    const start = "DTSTART;TZID=Pacific/Apia:20111230T090000";
    expect(keys([start, "RRULE:FREQ=WEEKLY;COUNT=3"], "2011-12-25", "2012-01-31")).toEqual([
      "2011-12-30T19:00:00.000Z",
      "2012-01-05T19:00:00.000Z",
      "2012-01-12T19:00:00.000Z",
    ]);
    // It has no end, so every occurrence ends when it starts.
    for (const { timing } of list([start, "RRULE:FREQ=WEEKLY;COUNT=3"], "2011-12-25", "2012-01-31")) {
      expect(timing.endsAt).toEqual(timing.startsAt);
    }
    const daily = keys([start, "RRULE:FREQ=DAILY"], "2011-12-25", "2012-01-02");
    expect(new Set(daily).size).toBe(daily.length);
  });

  it("starts with the first occurrence and stops at UNTIL", () => {
    const rule = "RRULE:FREQ=DAILY;UNTIL=20250108T140000Z";
    expect(keys([...CLASS, rule], "2024-12-29", "2025-02-08")).toEqual([
      "2025-01-06T14:00:00.000Z",
      "2025-01-07T14:00:00.000Z",
      "2025-01-08T14:00:00.000Z",
    ]);
    expect(keys([...CLASS, "RRULE:FREQ=DAILY;COUNT=3"], "2024-12-29", "2025-02-08")).toHaveLength(3);
  });

  it("includes the start even if the rule doesn't match it", () => {
    expect(keys([...CLASS, "RRULE:FREQ=WEEKLY;BYDAY=TU"], "2025-01-05", "2025-01-11")).toEqual([
      "2025-01-06T14:00:00.000Z",
      "2025-01-07T14:00:00.000Z",
    ]);
  });

  it("leaves out excluded and replaced occurrences", () => {
    const lines = [...CLASS, "RRULE:FREQ=WEEKLY", "EXDATE:20250113T140000Z"];
    expect(keys(lines, "2025-01-05", "2025-01-28", ["2025-01-20T14:00:00.000Z"])).toEqual([
      "2025-01-06T14:00:00.000Z",
      "2025-01-27T14:00:00.000Z",
    ]);
  });

  it("finds an occurrence that began before the range and is still going", () => {
    const trip = ["DTSTART:20250101T120000Z", "DURATION:P3D", "RRULE:FREQ=MONTHLY"];
    expect(keys(trip, "2025-03-04", "2025-03-10")).toEqual(["2025-03-01T12:00:00.000Z"]);
  });

  it("leaves out a date on which the clock skips the time, and doesn't count it", () => {
    // On March 9, New York clocks jump from 2:00 to 3:00.
    const early = ["DTSTART;TZID=America/New_York:20250308T023000", "RRULE:FREQ=DAILY;COUNT=3"];
    expect(keys(early, "2025-03-01", "2025-03-31")).toEqual([
      "2025-03-08T07:30:00.000Z",
      "2025-03-10T06:30:00.000Z",
      "2025-03-11T06:30:00.000Z",
    ]);
  });

  it("finds an event whose date is two days ahead of the viewer's", () => {
    // 0:30 on January 3 in Kiritimati is 22:30 on January 1 at UTC-12.
    const early = ["DTSTART;TZID=Pacific/Kiritimati:20250103T003000", "RRULE:FREQ=DAILY"];
    expect(keys(early, "2025-01-01", "2025-01-01")).toContain("2025-01-02T10:30:00.000Z");
  });

  it("covers the viewer's whole range when their day differs from the event's", () => {
    // 23:30 UTC on March 1 is already March 2 in Tokyo.
    const late = ["DTSTART:20250101T233000Z", "RRULE:FREQ=MONTHLY"];
    expect(keys(late, "2025-03-02", "2025-03-08")).toEqual(["2025-03-01T23:30:00.000Z"]);
  });
});

describe("all-day series", () => {
  it("moves the start and the exclusive end together", () => {
    const lines = ["DTSTART:20250103", "DTEND:20250105", "RRULE:FREQ=WEEKLY;COUNT=3"];
    expect(list(lines, "2025-01-11", "2025-01-31").map(({ timing }) => timing)).toMatchObject([
      { isAllDay: true, startDate: "2025-01-10", endDate: "2025-01-12" },
      { isAllDay: true, startDate: "2025-01-17", endDate: "2025-01-19" },
    ]);
    // January 12 is the exclusive end, so nothing is left on it.
    expect(keys(lines, "2025-01-12", "2025-01-12")).toEqual([]);
  });

  it("leaves out excluded dates", () => {
    const lines = ["DTSTART:20250103", "RRULE:FREQ=DAILY;UNTIL=20250106", "EXDATE;VALUE=DATE:20250104"];
    expect(keys(lines, "2025-01-01", "2025-01-31")).toEqual(["2025-01-03", "2025-01-05", "2025-01-06"]);
  });
});

it("costs the same for an old series as for a new one", () => {
  const old = ["DTSTART:19000101T090000Z", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1"];
  const startedAt = performance.now();
  for (let i = 0; i < 200; i++) list(old, "2199-10-01", "2199-11-11");
  // Going through three centuries of days 200 times would take far longer.
  expect(performance.now() - startedAt).toBeLessThan(2_000);
});

it("shows a month with a thousand daily series quickly", () => {
  const event = parseEvent("DTSTART;TZID=America/New_York:20250101T090000", "RRULE:FREQ=DAILY");
  const zones = new TimeZones();
  const startedAt = performance.now();
  for (let i = 0; i < 1_000; i++) {
    listOccurrences(event as Series, new Set(), { from: "2027-01-01", to: "2027-02-11" }, zones);
  }
  // Asking Intl for every conversion takes about ten times as long.
  expect(performance.now() - startedAt).toBeLessThan(500);
});
