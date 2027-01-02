import { describe, expect, it } from "vitest";

import { formatLongDay, formatMonth, formatShortDay } from "@/lib/journal/day";
import { findByDay, groupByMonth, weeksOf } from "@/lib/journal/month";

it.each([
  // Starts on a Sunday and has 28 days, so it needs only four weeks.
  ["2026-02", 4, 0, 6],
  ["2028-02", 5, 2, 2],
  ["2026-12", 5, 2, 4],
  ["2027-01", 6, 5, 0],
])("lays out %s in %i weeks", (month, count, firstColumn, lastColumn) => {
  const weeks = weeksOf(month);
  expect(weeks).toHaveLength(count);
  expect(weeks.every((week) => week.length === 7)).toBe(true);
  expect(weeks[0].findIndex(Boolean)).toBe(firstColumn);
  expect(weeks.at(-1)!.findLastIndex(Boolean)).toBe(lastColumn);
  const days = weeks.flat().filter(Boolean);
  expect(days[0]).toBe(`${month}-01`);
  expect(new Set(days).size).toBe(days.length);
});

it("groups entries by month and keeps their order", () => {
  const days = ["2027-01-02", "2026-12-31", "2026-12-01", "2025-12-05"];
  const months = groupByMonth(days.map((entryDate) => ({ entryDate })));
  expect(months.map(({ month, entries }) => [month, entries.length])).toEqual([
    ["2027-01", 1],
    ["2026-12", 2],
    ["2025-12", 1],
  ]);
});

it("names days and months without shifting them to another timezone", () => {
  expect(formatLongDay("2027-01-01")).toBe("Friday, January 1");
  expect(formatShortDay("2026-12-31")).toBe("Thu, Dec 31");
  expect(formatMonth("2026-12-31")).toBe("December 2026");
  expect(formatMonth("2027-01")).toBe("January 2027");
});

describe("finding a day", () => {
  // Two entries on the 5th. Within a day the newest comes first.
  const days: [string, string[]][] = [
    ["2026-12-31", ["a"]],
    ["2027-01-05", ["c", "b"]],
    ["2027-03-01", ["e", "d"]],
  ];

  it.each([
    ["2026-12-31", ["a"]],
    ["2027-01-05", ["c", "b"]],
    ["2027-03-01", ["e", "d"]],
  ])("has the entries of %s", (day, entries) => {
    expect(findByDay(days, day)).toEqual({ entries });
  });

  it.each([
    ["2026-01-01", undefined, "a"],
    ["2027-01-04", "a", "b"],
    ["2027-01-06", "c", "d"],
    ["2030-01-01", "e", undefined],
  ])("has what was written just before and after %s", (day, before, after) => {
    expect(findByDay(days, day)).toEqual({ entries: [], before, after });
  });

  it("has nothing in an empty journal", () => {
    expect(findByDay([], "2027-01-01")).toEqual({ entries: [] });
  });
});
