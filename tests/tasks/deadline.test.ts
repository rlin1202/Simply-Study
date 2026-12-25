import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dueToForm, formatDeadline, formToDue, isOverdue } from "@/lib/tasks/deadline";

// West of UTC, where reading "2027-01-15" as UTC midnight would give the day before.
beforeEach(() => vi.stubEnv("TZ", "America/New_York"));
afterEach(() => vi.unstubAllEnvs());

const at = (text: string) => new Date(text).getTime();
const day = (dueDate: string, status: "todo" | "done" = "todo") => ({ dueDate, dueAt: null, status });
const time = (dueAt: string) => ({ dueDate: null, dueAt: new Date(dueAt), status: "todo" as const });

describe("isOverdue", () => {
  it("gives a day-only deadline until midnight where the student is", () => {
    expect(isOverdue(day("2027-01-15"), at("2027-01-15T23:59:00-05:00"))).toBe(false);
    expect(isOverdue(day("2027-01-15"), at("2027-01-16T00:00:00-05:00"))).toBe(true);
  });

  it("makes a timed deadline late right after it", () => {
    expect(isOverdue(time("2027-01-15T15:00:00Z"), at("2027-01-15T15:00:00Z"))).toBe(false);
    expect(isOverdue(time("2027-01-15T15:00:00Z"), at("2027-01-15T15:01:00Z"))).toBe(true);
  });

  it("is never true for a completed task or one without a deadline", () => {
    expect(isOverdue(day("2020-01-01", "done"), at("2027-01-01T00:00:00Z"))).toBe(false);
    expect(isOverdue({ dueDate: null, dueAt: null, status: "todo" }, Date.now())).toBe(false);
  });
});

describe("formatDeadline", () => {
  const now = at("2027-01-01T12:00:00Z");

  it("shows the student's own day and time", () => {
    expect(formatDeadline(day("2027-01-15"), now)).toBe("Jan 15");
    expect(formatDeadline(day("2028-01-15"), now)).toBe("Jan 15, 2028");
    expect(formatDeadline(time("2027-01-16T04:59:00Z"), now)).toMatch(/^Jan 15, 11:59\sPM$/);
  });
});

describe("the form's due date", () => {
  it("keeps a day a day and turns a time into one moment", () => {
    expect(formToDue({ day: "2027-01-15", time: "" })).toEqual({
      dueDate: "2027-01-15",
      dueAt: null,
    });
    expect(formToDue({ day: "2027-07-15", time: "09:30" })).toEqual({
      dueDate: null,
      dueAt: "2027-07-15T13:30:00.000Z",
    });
    expect(formToDue({ day: null, time: "" })).toEqual({ dueDate: null, dueAt: null });
  });

  it("shows a saved deadline as it was entered", () => {
    const form = { day: "2027-07-15", time: "09:30" };
    const { dueAt } = formToDue(form);
    expect(dueToForm({ dueDate: null, dueAt: new Date(dueAt!) })).toEqual(form);
  });

  it("does not shift a deadline that the student left alone", () => {
    // 1:30 AM happens twice on this day. This is the second one, with seconds.
    const saved = { dueDate: null, dueAt: new Date("2026-11-01T06:30:15.000Z") };
    const form = dueToForm(saved);

    expect(formToDue(form, saved).dueAt).toBe("2026-11-01T06:30:15.000Z");
    expect(formToDue({ ...form, time: "09:00" }, saved).dueAt).toBe("2026-11-01T14:00:00.000Z");
    expect(formToDue({ day: null, time: "" }, saved)).toEqual({ dueDate: null, dueAt: null });
  });
});
