import { describe, expect, it } from "vitest";

import type { DatedTask, DayItem } from "@/lib/calendar/agenda";
import { hoursToShow, placeSideBySide, spanOn, weekOf } from "@/lib/calendar/day-layout";
import { TimeZones } from "@/lib/ics/time";

const NEW_YORK = "America/New_York";
const at = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const block = (id: string, start: string, end: string) => ({ id, start: at(start), end: at(end) });

/** Each block as "column/columns". */
const layout = (...blocks: ReturnType<typeof block>[]) =>
  Object.fromEntries(placeSideBySide(blocks).map((b) => [b.id, `${b.column}/${b.columns}`]));

describe("placeSideBySide", () => {
  it("gives a block the full width when nothing overlaps it, also right after another", () => {
    expect(layout(block("a", "09:00", "10:00"), block("b", "10:00", "11:00"))).toEqual({
      a: "0/1",
      b: "0/1",
    });
  });

  it("puts overlapping blocks side by side, in any order given", () => {
    expect(layout(block("b", "09:30", "10:30"), block("a", "09:00", "10:00"))).toEqual({
      a: "0/2",
      b: "1/2",
    });
  });

  it("uses a column again once it is free", () => {
    // Three blocks hang together, but at most two are on at once.
    expect(
      layout(block("a", "09:00", "10:00"), block("long", "09:30", "12:00"), block("b", "10:00", "11:00")),
    ).toEqual({ a: "0/2", long: "1/2", b: "0/2" });
  });

  it("keeps the width of one group away from the next", () => {
    expect(
      layout(
        block("a", "09:00", "10:00"),
        block("b", "09:00", "10:00"),
        block("c", "09:00", "10:00"),
        block("later", "13:00", "14:00"),
      ),
    ).toEqual({ a: "0/3", b: "1/3", c: "2/3", later: "0/1" });
  });

  it("never lets two blocks cover each other, and uses no more columns than needed", () => {
    // A fixed pattern of 200 blocks, so that a failure can be repeated.
    const blocks = Array.from({ length: 200 }, (_, i) => {
      const start = (i * 397) % 1_380;
      return { id: `${i}`, start, end: start + 30 + ((i * 53) % 30) };
    });
    const placed = placeSideBySide(blocks);
    expect(placed).toHaveLength(200);
    for (const a of placed) {
      for (const b of placed) {
        if (a === b || a.start >= b.end || b.start >= a.end) continue;
        expect(a.column).not.toBe(b.column);
        expect(a.columns).toBe(b.columns);
      }
      expect(a.column).toBeLessThan(a.columns);
    }
    const most = Math.max(
      ...placed.map((a) => placed.filter((b) => b.start <= a.start && b.end > a.start).length),
    );
    expect(Math.max(...placed.map(({ columns }) => columns))).toBe(most);
  });

  it("has nothing to place on an empty day", () => {
    expect(placeSideBySide([])).toEqual([]);
  });
});

describe("spanOn", () => {
  const zones = new TimeZones();
  const event = (startsAt: string | null, endsAt: string | null, firstDay: string, lastDay = firstDay) =>
    ({
      kind: "event",
      key: "e",
      entry: {
        eventId: "e",
        key: "e",
        firstDay,
        lastDay,
        startsAt: startsAt ? new Date(startsAt) : null,
        endsAt: endsAt ? new Date(endsAt) : null,
      },
    }) as DayItem<DatedTask>;
  const task = (dueAt: string | null) =>
    ({
      kind: "task",
      key: "t",
      task: { id: "t", title: "Essay", dueDate: dueAt ? null : "2025-03-14", dueAt: dueAt ? new Date(dueAt) : null },
    }) as DayItem<DatedTask>;
  const span = (item: DayItem<DatedTask>, day = "2025-03-14") => spanOn(item, day, NEW_YORK, zones);

  it("reads the time on the student's clock", () => {
    expect(span(event("2025-03-14T13:00:00Z", "2025-03-14T14:15:00Z", "2025-03-14"))).toEqual({
      start: at("09:00"),
      end: at("10:15"),
    });
  });

  it("has none for what belongs to the whole day", () => {
    expect(span(event(null, null, "2025-03-14"))).toBeNull();
    expect(span(task(null))).toBeNull();
  });

  it("splits an event over midnight between its days", () => {
    const night = event("2025-03-15T02:00:00Z", "2025-03-16T06:00:00Z", "2025-03-14", "2025-03-16");
    expect(span(night, "2025-03-14")).toEqual({ start: at("22:00"), end: at("24:00") });
    expect(span(night, "2025-03-15")).toBeNull();
    expect(span(night, "2025-03-16")).toEqual({ start: 0, end: at("02:00") });
  });

  it("ends at the bottom of the day when the event ends at midnight", () => {
    expect(span(event("2025-03-15T01:00:00Z", "2025-03-15T04:00:00Z", "2025-03-14"))).toEqual({
      start: at("21:00"),
      end: at("24:00"),
    });
  });

  it("keeps an event that ends seconds after midnight on the next day too", () => {
    // Files can have seconds. 00:00:30 is not the end of the day that the event also touches.
    const late = event("2025-03-15T03:00:00Z", "2025-03-15T04:00:30Z", "2025-03-14", "2025-03-15");
    expect(span(late, "2025-03-14")).toEqual({ start: at("23:00"), end: at("24:00") });
    expect(span(late, "2025-03-15")).toEqual({ start: 0, end: at("00:30") });
  });

  it("gives a deadline half an hour, which still fits a minute before midnight", () => {
    expect(span(task("2025-03-14T13:00:00Z"))).toEqual({ start: at("09:00"), end: at("09:30") });
    expect(span(task("2025-03-15T03:59:00Z"))).toEqual({ start: at("23:30"), end: at("24:00") });
  });

  it("doesn't turn an event without a length into a whole day at midnight", () => {
    expect(span(event("2025-03-14T04:00:00Z", "2025-03-14T04:00:00Z", "2025-03-14"))).toEqual({
      start: 0,
      end: at("00:30"),
    });
  });

  it("copes with an event that ends at an earlier time because clocks went back", () => {
    // 1:45 AM in summer time to 1:15 AM in winter time, half an hour later.
    expect(
      span(event("2025-11-02T05:45:00Z", "2025-11-02T06:15:00Z", "2025-11-02"), "2025-11-02"),
    ).toEqual({ start: at("01:45"), end: at("02:15") });
  });
});

describe("the days and hours of a week", () => {
  it("starts on Sunday, also over the end of a year", () => {
    const week = ["2024-12-29", "2024-12-30", "2024-12-31", "2025-01-01", "2025-01-02", "2025-01-03", "2025-01-04"];
    expect(weekOf("2024-12-29")).toEqual(week);
    expect(weekOf("2025-01-04")).toEqual(week);
  });

  it("shows 7 AM to 9 PM, and more only when something is outside of it", () => {
    expect(hoursToShow([])).toEqual({ first: 7, last: 21 });
    expect(hoursToShow([{ start: at("05:30"), end: at("06:00") }])).toEqual({ first: 5, last: 21 });
    expect(hoursToShow([{ start: at("21:15"), end: at("22:15") }])).toEqual({ first: 7, last: 23 });
  });
});
