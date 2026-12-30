import { describe, expect, it } from "vitest";

import { listOccurrences, type Series } from "@/lib/calendar/occurrences";
import {
  findOccurrence,
  movedDays,
  movedKey,
  NO_REPEAT,
  toRepeat,
  toRule,
  type Repeat,
} from "@/lib/calendar/repeat";
import { TimeZones } from "@/lib/ics/time";
import type { EventTiming } from "@/lib/ics/types";

const timed = (startsAt: string, endsAt: string): EventTiming => ({
  isAllDay: false,
  startDate: null,
  endDate: null,
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
  timezone: "America/New_York",
});
const allDay = (startDate: string, endDate: string): EventTiming => ({
  isAllDay: true,
  startDate,
  endDate,
  startsAt: null,
  endsAt: null,
  timezone: null,
});
/** Monday, March 1, 2027, 9:00 to 10:00 in New York. */
const MONDAY = timed("2027-03-01T14:00:00Z", "2027-03-01T15:00:00Z");
const repeat = (kind: Repeat["kind"], extra: Partial<Repeat> = {}): Repeat => ({ ...NO_REPEAT, kind, ...extra });

function seriesOf(choice: Repeat, timing: EventTiming): Series {
  const rule = toRule(choice, timing);
  if (!rule.ok || !rule.rrule) throw new Error("No rule");
  return { ...timing, rrule: rule.rrule, rruleUntilAt: rule.rruleUntilAt, exdates: [] };
}
const datesOf = (choice: Repeat, timing: EventTiming, from: string, to: string) =>
  listOccurrences(seriesOf(choice, timing), new Set(), { from, to }, new TimeZones())
    .map(({ key }) => key.slice(0, 10))
    .filter((day) => day >= from && day <= to);

describe("the rule of a repeating event", () => {
  it("repeats on the chosen weekdays and on the one it starts on", () => {
    expect(datesOf(repeat("weekly", { days: ["TH"] }), MONDAY, "2027-03-01", "2027-03-12")).toEqual([
      "2027-03-01",
      "2027-03-04",
      "2027-03-08",
      "2027-03-11",
    ]);
  });

  it("counts two weeks from Sunday", () => {
    // It starts on a Thursday. The Sunday after it is already in the week that is skipped.
    const thursday = allDay("2027-03-04", "2027-03-05");
    expect(datesOf(repeat("biweekly", { days: ["SU"] }), thursday, "2027-03-01", "2027-03-31")).toEqual([
      "2027-03-04",
      "2027-03-14",
      "2027-03-18",
      "2027-03-28",
    ]);
  });

  it("leaves out months that don't have the day", () => {
    const last = allDay("2027-01-31", "2027-02-01");
    expect(datesOf(repeat("monthly"), last, "2027-01-01", "2027-05-31")).toEqual([
      "2027-01-31",
      "2027-03-31",
      "2027-05-31",
    ]);
  });

  it("includes the last day, on the clock of the event, also late in the evening", () => {
    // 11 PM in New York is already the next day in UTC.
    const late = timed("2027-03-02T04:00:00Z", "2027-03-02T05:00:00Z");
    const series = seriesOf(repeat("daily", { until: "2027-03-03" }), late);
    const found = listOccurrences(series, new Set(), { from: "2027-03-01", to: "2027-03-10" }, new TimeZones());
    expect(found.map(({ key }) => key)).toEqual([
      "2027-03-02T04:00:00.000Z",
      "2027-03-03T04:00:00.000Z",
      "2027-03-04T04:00:00.000Z",
    ]);
  });

  it.each([
    NO_REPEAT,
    repeat("daily"),
    repeat("daily", { until: "2027-06-01" }),
    repeat("weekly", { days: ["MO", "WE"] }),
    repeat("biweekly", { days: ["MO"], until: "2027-06-01" }),
    repeat("monthly"),
  ])("shows %o again as it was chosen", (choice) => {
    const rule = toRule(choice, MONDAY);
    expect(rule.ok && toRepeat(rule.rrule)).toEqual(choice);
  });

  it("refuses an end before the start, and an event longer than a month", () => {
    expect(toRule(repeat("daily", { until: "2027-02-28" }), MONDAY)).toMatchObject({ ok: false, field: "until" });
    expect(toRule(repeat("daily", { until: "2027-03-01" }), MONDAY)).toMatchObject({ ok: true });
    expect(toRule(repeat("monthly"), allDay("2027-01-01", "2027-02-02"))).toMatchObject({ ok: false, field: "end" });
  });
});

describe("findOccurrence", () => {
  const series = seriesOf(repeat("weekly", { days: ["MO"] }), MONDAY);

  it("finds a date, also after the clocks changed", () => {
    expect(findOccurrence(series, "2027-03-15T13:00:00.000Z")?.timing.endsAt).toEqual(
      new Date("2027-03-15T14:00:00Z"),
    );
  });

  it.each(["2027-03-15T14:00:00.000Z", "2027-03-16T13:00:00.000Z", "2027-02-22T14:00:00.000Z", "2027-03-15", "x"])(
    "finds nothing for %s",
    (key) => expect(findOccurrence(series, key)).toBeNull(),
  );
});

describe("movedDays", () => {
  it("replaces the old weekday, unless the new one was already chosen", () => {
    expect(movedDays(["MO", "WE"], "2027-03-01", "2027-03-02")).toEqual(["WE", "TU"]);
    expect(movedDays(["MO", "WE"], "2027-03-01", "2027-03-03")).toEqual(["MO", "WE"]);
    expect(movedDays(["MO"], "2027-03-01", "2027-03-08")).toEqual(["MO"]);
  });
});

describe("a night with a clock change", () => {
  // 10 PM to 6 AM. The clocks go forward on March 14, 2027, so the first night has only 7 hours.
  const night = timed("2027-03-14T03:00:00Z", "2027-03-14T10:00:00Z");
  const ends = (endsOnClock: boolean) =>
    listOccurrences({ ...seriesOf(repeat("daily"), night), endsOnClock }, new Set(), { from: "2027-03-13", to: "2027-03-15" }, new TimeZones())
      .slice(0, 2)
      .map(({ timing }) => timing.endsAt?.toISOString());

  it("ends at the typed time on every date of an own event, and keeps the length of a file's", () => {
    expect(ends(true)).toEqual(["2027-03-14T10:00:00.000Z", "2027-03-15T10:00:00.000Z"]);
    expect(ends(false)).toEqual(["2027-03-14T10:00:00.000Z", "2027-03-15T09:00:00.000Z"]);
  });
});

describe("the key of a date after the series moved", () => {
  const before = seriesOf(repeat("weekly"), MONDAY);
  const later = timed("2027-03-01T16:00:00Z", "2027-03-01T17:00:00Z");

  it("is the one on the same day, also after the clocks changed", () => {
    expect(movedKey(before, seriesOf(repeat("weekly"), later), "2027-03-15T13:00:00.000Z")).toBe("2027-03-15T15:00:00.000Z");
  });

  it("is nothing when that day has no date anymore, or never had one", () => {
    const tuesday = timed("2027-03-02T14:00:00Z", "2027-03-02T15:00:00Z");
    expect(movedKey(before, seriesOf(repeat("weekly"), tuesday), "2027-03-15T13:00:00.000Z")).toBeNull();
    expect(movedKey(before, before, "2027-03-16T13:00:00.000Z")).toBeNull();
  });
});
