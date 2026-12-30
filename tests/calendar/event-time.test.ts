import { describe, expect, it } from "vitest";

import { endDayFor, movedEnd, newEventWhen, toTiming, toWhen, type EventWhen } from "@/lib/calendar/event-time";

const NEW_YORK = "America/New_York";
const timed = (startDay: string, startTime: string, endDay: string, endTime: string): EventWhen => ({
  isAllDay: false,
  startDay,
  startTime,
  endDay,
  endTime,
});
const allDay = (startDay: string, endDay: string): EventWhen => ({
  isAllDay: true,
  startDay,
  startTime: "",
  endDay,
  endTime: "",
});

describe("toTiming", () => {
  it("reads times on the clock of the student's zone", () => {
    const result = toTiming(timed("2027-01-15", "14:00", "2027-01-15", "16:30"), NEW_YORK);
    expect(result).toMatchObject({
      ok: true,
      timing: {
        startsAt: new Date("2027-01-15T19:00:00Z"),
        endsAt: new Date("2027-01-15T21:30:00Z"),
        timezone: NEW_YORK,
        startDate: null,
      },
    });
  });

  it("saves the day after the last one for an all-day event", () => {
    expect(toTiming(allDay("2027-02-27", "2027-02-28"), NEW_YORK)).toMatchObject({
      ok: true,
      timing: { startDate: "2027-02-27", endDate: "2027-03-01", startsAt: null },
    });
  });

  it.each([
    timed("2027-01-15", "14:00", "2027-01-15", "13:59"),
    timed("2027-01-15", "14:00", "2027-01-14", "15:00"),
    allDay("2027-01-15", "2027-01-14"),
  ])("refuses an end before the start: %j", (when) => {
    expect(toTiming(when, NEW_YORK)).toMatchObject({ ok: false, field: "end" });
  });

  it("accepts an event that ends when it starts", () => {
    expect(toTiming(timed("2027-01-15", "14:00", "2027-01-15", "14:00"), NEW_YORK).ok).toBe(true);
  });

  it("refuses a time that the clock skips in spring", () => {
    expect(toTiming(timed("2027-03-14", "02:30", "2027-03-14", "04:00"), NEW_YORK)).toMatchObject({
      ok: false,
      field: "start",
    });
    expect(toTiming(timed("2027-03-14", "01:00", "2027-03-14", "02:30"), NEW_YORK)).toMatchObject({
      ok: false,
      field: "end",
    });
  });

  it("keeps the exact moment of a time that was left alone", () => {
    // The second 1:30 of the night when clocks go back. Read again, it would be the first one.
    const saved = {
      isAllDay: false,
      startDate: null,
      endDate: null,
      startsAt: new Date("2027-11-07T06:30:00Z"),
      endsAt: new Date("2027-11-07T08:00:00Z"),
      timezone: NEW_YORK,
    } as const;
    const when = toWhen(saved, NEW_YORK);
    expect(when).toEqual(timed("2027-11-07", "01:30", "2027-11-07", "03:00"));
    expect(toTiming(when, NEW_YORK, saved)).toMatchObject({ timing: { startsAt: saved.startsAt } });
    expect(toTiming(when, NEW_YORK)).toMatchObject({
      timing: { startsAt: new Date("2027-11-07T05:30:00Z") },
    });
  });
});

it("shows the last day of an all-day event, not the day after it", () => {
  const { timing } = toTiming(allDay("2027-01-15", "2027-01-16"), NEW_YORK) as { timing: Parameters<typeof toWhen>[0] };
  expect(toWhen(timing, NEW_YORK)).toEqual(allDay("2027-01-15", "2027-01-16"));
});

describe("a new event", () => {
  const now = new Date("2027-01-15T19:20:00Z"); // 2:20 PM in New York

  it("starts at the next full hour today, and at 9 on another day", () => {
    expect(newEventWhen("2027-01-15", now, NEW_YORK)).toEqual(timed("2027-01-15", "15:00", "2027-01-15", "16:00"));
    expect(newEventWhen("2027-01-20", now, NEW_YORK)).toEqual(timed("2027-01-20", "09:00", "2027-01-20", "10:00"));
  });

  it("stays on the chosen day late in the evening", () => {
    const late = new Date("2027-01-16T04:40:00Z"); // 11:40 PM
    expect(newEventWhen("2027-01-15", late, NEW_YORK)).toEqual(timed("2027-01-15", "23:00", "2027-01-16", "00:00"));
  });
});

it("moves the end with the start, also over midnight", () => {
  const end = { endDay: "2027-01-15", endTime: "16:30" };
  const from = { startDay: "2027-01-15", startTime: "15:00" };
  expect(movedEnd(from, { ...from, startTime: "23:00" }, end)).toEqual({ endDay: "2027-01-16", endTime: "00:30" });
  expect(movedEnd(from, { ...from, startDay: "2027-03-01" }, end)).toEqual({ endDay: "2027-03-01", endTime: "16:30" });
});

it("keeps an event until midnight on one day when it becomes all-day, and back", () => {
  const evening = timed("2027-01-15", "23:00", "2027-01-16", "00:00");
  expect(endDayFor({ ...evening, isAllDay: true })).toBe("2027-01-15");
  expect(endDayFor({ ...evening, endDay: "2027-01-15" })).toBe("2027-01-16");
  expect(endDayFor(timed("2027-01-15", "09:00", "2027-01-17", "10:00"))).toBe("2027-01-17");
});

it("gives an event over several days its last day back when it has times again", () => {
  const untilMidnight = timed("2027-01-15", "00:00", "2027-01-18", "00:00");
  const lastDay = endDayFor({ ...untilMidnight, isAllDay: true });
  expect(lastDay).toBe("2027-01-17");
  expect(endDayFor({ ...untilMidnight, endDay: lastDay })).toBe("2027-01-18");
  // One whole day: the start and the end show the same day and time, and neither is too early.
  expect(endDayFor(timed("2027-01-15", "00:00", "2027-01-15", "00:00"))).toBe("2027-01-16");
});
