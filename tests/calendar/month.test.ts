import { describe, expect, it } from "vitest";

import { addMonths, monthGrid, MAX_ENTRIES, placeEvents, type MonthEvent } from "@/lib/calendar/month";

import { parseEvent } from "../ics/helpers";

const MARCH = monthGrid("2025-03-14");

const event = (...lines: string[]): MonthEvent => {
  const parsed = parseEvent(...lines);
  return { ...parsed, id: parsed.icsUid, replacedKeys: [] };
};
const daysOf = (timeZone: string, ...lines: string[]) =>
  placeEvents([event(...lines)], MARCH, timeZone).map(({ firstDay, lastDay }) => [firstDay, lastDay]);

describe("the grid", () => {
  it("always has six weeks from Sunday to Saturday", () => {
    expect([MARCH.from, MARCH.to, MARCH.days.length]).toEqual(["2025-02-23", "2025-04-05", 42]);
    // February 2026 starts on a Sunday and has exactly four weeks.
    expect(monthGrid("2026-02-28")).toMatchObject({ from: "2026-02-01", to: "2026-03-14" });
  });

  it("moves by months without skipping short ones", () => {
    expect(addMonths("2025-01-31", 1)).toBe("2025-02-28");
    expect(addMonths("2024-03-31", -1)).toBe("2024-02-29");
    expect(addMonths("2025-12-15", 1)).toBe("2026-01-15");
    expect(addMonths("2025-01-15", -1)).toBe("2024-12-15");
  });
});

describe("placing events on days", () => {
  it("uses the viewer's time zone for timed events only", () => {
    // A Canvas deadline at 11:59 pm in New York is stored as 3:59 the next day in UTC.
    const deadline = "DTSTART:20250315T035900Z";
    expect(daysOf("America/New_York", deadline)).toEqual([["2025-03-14", "2025-03-14"]]);
    expect(daysOf("Asia/Tokyo", deadline)).toEqual([["2025-03-15", "2025-03-15"]]);
    expect(daysOf("Asia/Tokyo", "DTSTART:20250314")).toEqual([["2025-03-14", "2025-03-14"]]);
  });

  it("covers every day of a long event, but not a day it only touches at midnight", () => {
    expect(daysOf("UTC", "DTSTART:20250310", "DTEND:20250313")).toEqual([["2025-03-10", "2025-03-12"]]);
    expect(daysOf("UTC", "DTSTART:20250310T220000Z", "DTEND:20250311T000000Z")).toEqual([
      ["2025-03-10", "2025-03-10"],
    ]);
    expect(daysOf("UTC", "DTSTART:20250310T220000Z", "DTEND:20250311T010000Z")).toEqual([
      ["2025-03-10", "2025-03-11"],
    ]);
  });

  it("drops what is outside the grid in the viewer's time zone", () => {
    // Still February 22 in New York.
    expect(daysOf("America/New_York", "DTSTART:20250223T030000Z")).toEqual([]);
    expect(daysOf("America/New_York", "DTSTART:20250222T030000Z", "RRULE:FREQ=WEEKLY;COUNT=2")).toEqual([
      ["2025-02-28", "2025-02-28"],
    ]);
  });

  it("puts all-day events first, then sorts by time", () => {
    const events = [
      event("UID:noon", "DTSTART:20250310T120000Z"),
      event("UID:morning", "DTSTART:20250310T080000Z"),
      event("UID:all-day", "DTSTART:20250310"),
    ];
    const order = placeEvents(events, MARCH, "UTC").map(({ eventId }) => eventId);
    expect(order).toEqual(["all-day", "morning", "noon"]);
  });

  it("gives each date of a series its own key", () => {
    const entries = placeEvents([event("DTSTART:20250301", "RRULE:FREQ=WEEKLY")], MARCH, "UTC");
    expect(new Set(entries.map(({ key }) => key)).size).toBe(6);
    expect(new Set(entries.map(({ eventId }) => eventId)).size).toBe(1);
  });
});

it("stops at a number of dates that a page can still show", () => {
  const daily = event("DTSTART:20250301T090000Z", "RRULE:FREQ=DAILY");
  const entries = placeEvents(Array(200).fill(daily), MARCH, "UTC");
  expect(entries).toHaveLength(MAX_ENTRIES);
});
