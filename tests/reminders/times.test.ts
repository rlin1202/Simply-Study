import { describe, expect, it, vi } from "vitest";

import { NO_REPEAT, toRule, type Repeat } from "@/lib/calendar/repeat";
import * as rules from "@/lib/calendar/repeat-rule";
import { dueAt, nextAt, repeatText, timeText } from "@/lib/reminders/display";
import { ReminderClock, type ReminderTimes } from "@/lib/reminders/times";

// Only to count the calls.
vi.mock("@/lib/calendar/repeat-rule", { spy: true });

const NEW_YORK = "America/New_York";

function times(start: string, repeat: Partial<Repeat> = {}, timezone = NEW_YORK): ReminderTimes {
  const startsAt = new Date(start);
  const timing = { isAllDay: false, startDate: null, endDate: null, startsAt, endsAt: startsAt, timezone } as const;
  const rule = toRule({ ...NO_REPEAT, ...repeat }, timing);
  if (!rule.ok) throw new Error(rule.error);
  return { startsAt, timezone, rrule: rule.rrule, rruleUntilAt: rule.rruleUntilAt };
}
const latest = (at: ReminderTimes, now: string) =>
  new ReminderClock().latest(at, new Date(now))?.toISOString() ?? null;
const upcoming = (at: ReminderTimes, now: string, count = 3) =>
  new ReminderClock().upcoming(at, new Date(now), count).map((time) => time.toISOString());

describe("once", () => {
  const once = times("2027-01-04T14:00Z");
  it("comes at its time and never again", () => {
    expect([latest(once, "2027-01-04T13:59Z"), upcoming(once, "2027-01-04T13:59Z")]).toEqual([
      null,
      ["2027-01-04T14:00:00.000Z"],
    ]);
    expect([latest(once, "2027-01-04T14:00Z"), upcoming(once, "2027-01-04T14:00Z")]).toEqual([
      "2027-01-04T14:00:00.000Z",
      [],
    ]);
    expect(latest(once, "2031-01-01T00:00Z")).toBe("2027-01-04T14:00:00.000Z");
  });
});

describe("repeating", () => {
  it("stays at 9 AM when the clocks change, years after the start", () => {
    const daily = times("2020-01-01T14:00Z", { kind: "daily" });
    // The clocks go forward on March 14, 2027.
    expect(upcoming(daily, "2027-03-13T14:00Z", 2)).toEqual([
      "2027-03-14T13:00:00.000Z",
      "2027-03-15T13:00:00.000Z",
    ]);
    expect(latest(daily, "2027-03-14T12:59Z")).toBe("2027-03-13T14:00:00.000Z");
  });

  it("comes on the chosen weekdays, every other week", () => {
    const classes = times("2027-01-04T14:00Z", { kind: "biweekly", days: ["MO", "WE"] });
    expect(upcoming(classes, "2027-01-01T00:00Z", 4)).toEqual([
      "2027-01-04T14:00:00.000Z",
      "2027-01-06T14:00:00.000Z",
      "2027-01-18T14:00:00.000Z",
      "2027-01-20T14:00:00.000Z",
    ]);
  });

  it("finds the next 31st at a time that the clocks skip in March", () => {
    // In Berlin 2:30 AM doesn't exist on March 31, 2030, and April has no 31st.
    const monthly = times("2030-01-31T01:30Z", { kind: "monthly" }, "Europe/Berlin");
    expect(upcoming(monthly, "2030-02-01T00:00Z", 1)).toEqual(["2030-05-31T00:30:00.000Z"]);
    expect(latest(monthly, "2030-05-30T00:00Z")).toBe("2030-01-31T01:30:00.000Z");
  });

  it("ends with its last day, which stays the latest time", () => {
    const week = times("2027-01-04T14:00Z", { kind: "daily", until: "2027-01-06" });
    expect(upcoming(week, "2027-01-05T14:00Z")).toEqual(["2027-01-06T14:00:00.000Z"]);
    expect(upcoming(week, "2027-01-06T14:00Z")).toEqual([]);
    expect(latest(week, "2029-01-01T00:00Z")).toBe("2027-01-06T14:00:00.000Z");
  });
});

it("looks through a season only when a reminder comes that rarely", () => {
  const compile = vi.mocked(rules.compileRule).mockClear();
  const daily = times("2027-01-04T14:00Z", { kind: "daily" });
  expect(upcoming(daily, "2027-02-01T00:00Z", 7)).toHaveLength(7);
  expect(compile).toHaveBeenCalledTimes(1);
});

describe("on the page", () => {
  const [nine, ten, eleven] = ["09:00", "10:00", "11:00"].map((time) => new Date(`2027-01-04T${time}Z`));
  it("becomes due while the page stays open", () => {
    const reminder = { due: null, upcoming: [nine, ten, eleven] };
    expect([dueAt(reminder, null), nextAt(reminder, null)]).toEqual([null, nine]);
    expect(dueAt(reminder, nine.getTime() - 1)).toBeNull();
    expect([dueAt(reminder, ten.getTime()), nextAt(reminder, ten.getTime())]).toEqual([ten, eleven]);
    expect(dueAt({ due: nine, upcoming: [ten] }, nine.getTime())).toEqual(nine);
  });

  const timed = { isAllDay: false, timezone: NEW_YORK };
  it("says when and how often", () => {
    expect(timeText(timed, nine, "2027-01-04", NEW_YORK)).toBe("Today, 4:00 AM");
    expect(timeText(timed, nine, "2026-12-30", NEW_YORK)).toBe("Mon, Jan 4, 2027, 4:00 AM");
    const text = (repeat: Partial<Repeat>, viewer = NEW_YORK) =>
      repeatText({ repeat: { ...NO_REPEAT, ...repeat }, startsAt: nine, timezone: NEW_YORK }, viewer);
    expect(text({})).toBeNull();
    expect(text({ kind: "weekly", days: ["WE", "FR"] })).toBe("Every week on Mon, Wed, and Fri");
    expect(text({ kind: "monthly", until: "2027-03-03" })).toBe("Every month on day 4 until Mar 3, 2027");
    expect(text({ kind: "daily" }, "Asia/Tokyo")).toBe("Every day (New York time)");
  });

  it("shows no time for a reminder with only a day, and keeps its day after a move", () => {
    const onlyDay = { isAllDay: true, timezone: NEW_YORK };
    const nineInNewYork = new Date("2027-01-04T14:00Z");
    expect(timeText(onlyDay, nineInNewYork, "2027-01-04", NEW_YORK)).toBe("Today");
    // It is January 5 in Auckland by then.
    expect(timeText(onlyDay, nineInNewYork, "2027-01-02", "Pacific/Auckland")).toBe("Mon, Jan 4");
  });
});
