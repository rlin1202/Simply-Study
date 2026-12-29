import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dueToForm, formatDeadline, formToDue, isOverdue } from "@/lib/tasks/deadline";

// The device is on the other side of the date line, and nothing may depend on it.
beforeEach(() => vi.stubEnv("TZ", "Pacific/Auckland"));
afterEach(() => vi.unstubAllEnvs());

// West of UTC, where reading "2027-01-15" as UTC midnight would give the day before.
const zone = "America/New_York";
const at = (text: string) => new Date(text).getTime();
const day = (dueDate: string, status: "todo" | "done" = "todo") => ({ dueDate, dueAt: null, status });
const time = (dueAt: string) => ({ dueDate: null, dueAt: new Date(dueAt), status: "todo" as const });

describe("isOverdue", () => {
  it("gives a day-only deadline until midnight where the student is", () => {
    expect(isOverdue(day("2027-01-15"), at("2027-01-15T23:59:00-05:00"), zone)).toBe(false);
    expect(isOverdue(day("2027-01-15"), at("2027-01-16T00:00:00-05:00"), zone)).toBe(true);
  });

  it("makes a timed deadline late right after it", () => {
    expect(isOverdue(time("2027-01-15T15:00:00Z"), at("2027-01-15T15:00:00Z"), zone)).toBe(false);
    expect(isOverdue(time("2027-01-15T15:00:00Z"), at("2027-01-15T15:01:00Z"), zone)).toBe(true);
  });

  it("is never true for a completed task or one without a deadline", () => {
    expect(isOverdue(day("2020-01-01", "done"), at("2027-01-01T00:00:00Z"), zone)).toBe(false);
    expect(isOverdue({ dueDate: null, dueAt: null, status: "todo" }, Date.now(), zone)).toBe(false);
  });
});

describe("formatDeadline", () => {
  const now = at("2027-01-01T12:00:00Z");

  it("shows the student's own day and time", () => {
    expect(formatDeadline(day("2027-01-15"), now, zone)).toBe("Jan 15");
    expect(formatDeadline(day("2028-01-15"), now, zone)).toBe("Jan 15, 2028");
    expect(formatDeadline(time("2027-01-16T04:59:00Z"), now, zone)).toBe("Jan 15, 11:59 PM");
  });
});

describe("another timezone", () => {
  const dueAt = "2027-01-15T15:00:00Z";
  const now = at("2027-01-15T15:30:00Z");

  it("shows the same moment on that zone's clock", () => {
    expect(formatDeadline(time(dueAt), now, "Asia/Tokyo")).toBe("Jan 16, 12:00 AM");
    expect(dueToForm(time(dueAt), "Asia/Tokyo")).toEqual({ day: "2027-01-16", time: "12:00 AM" });
  });

  it("keeps a day-only deadline on its day, which ends when it ends there", () => {
    expect(formatDeadline(day("2027-01-15"), now, "Asia/Tokyo")).toBe("Jan 15");
    expect(isOverdue(day("2027-01-15"), now, "Asia/Tokyo")).toBe(true);
    expect(isOverdue(day("2027-01-15"), now, zone)).toBe(false);
  });
});

describe("the form's due date", () => {
  it("keeps a day a day and turns a time into one moment", () => {
    expect(formToDue({ day: "2027-01-15", time: "" }, null, zone)).toEqual({
      dueDate: "2027-01-15",
      dueAt: null,
    });
    expect(formToDue({ day: "2027-07-15", time: "9:30 AM" }, null, zone)).toEqual({
      dueDate: null,
      dueAt: "2027-07-15T13:30:00.000Z",
    });
    expect(formToDue({ day: null, time: "" }, null, zone)).toEqual({ dueDate: null, dueAt: null });
  });

  it("shows a saved deadline as it was entered", () => {
    const form = { day: "2027-07-15", time: "9:30 AM" };
    const { dueAt } = formToDue(form, null, zone);
    expect(dueToForm({ dueDate: null, dueAt: new Date(dueAt!) }, zone)).toEqual(form);
  });

  it("moves a time that the clock skips an hour ahead", () => {
    const { dueAt } = formToDue({ day: "2027-03-14", time: "2:30 AM" }, null, zone);
    expect(dueToForm({ dueDate: null, dueAt: new Date(dueAt!) }, zone).time).toBe("3:30 AM");
  });

  it("does not shift a deadline that the student left alone", () => {
    // 1:30 AM happens twice on this day. This is the second one, with seconds.
    const saved = { dueDate: null, dueAt: new Date("2026-11-01T06:30:15.000Z") };
    const form = dueToForm(saved, zone);

    expect(formToDue(form, saved, zone).dueAt).toBe("2026-11-01T06:30:15.000Z");
    // The same time in other words is not a change either.
    expect(formToDue({ ...form, time: "1:30am" }, saved, zone).dueAt).toBe("2026-11-01T06:30:15.000Z");
    expect(formToDue({ ...form, time: "9:00 am" }, saved, zone).dueAt).toBe("2026-11-01T14:00:00.000Z");
    expect(formToDue({ day: null, time: "" }, saved, zone)).toEqual({ dueDate: null, dueAt: null });
  });
});
