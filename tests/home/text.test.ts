import { describe, expect, it } from "vitest";

import { describeSession } from "@/lib/home/focus";
import { greeting } from "@/lib/home/greeting";

import { at, newSession } from "../focus/helpers";

const detail = (extra: Parameters<typeof newSession>[0], now = at(10)) =>
  describeSession(newSession(extra), now, "UTC").detail;

describe("describeSession", () => {
  it("says when the running phase ends", () => {
    expect(describeSession(newSession(), at(10), "UTC")).toEqual({
      heading: "Focus session running",
      detail: "Work until 9:25 AM",
    });
    expect(detail({ currentPhase: "break" }, at(1))).toBe("Break until 9:05 AM");
  });

  it("says when a phase is over or has no planned length", () => {
    expect(detail({}, at(25))).toBe("Work time is over");
    expect(detail({ plannedWorkMinutes: null })).toBe("Work phase");
  });

  it("says how much is left of a paused session, whatever the time is now", () => {
    const paused = { status: "paused", pausedAt: at(24, 30) } as const;
    expect(describeSession(newSession(paused), at(300), "UTC")).toEqual({
      heading: "Focus session paused",
      detail: "Work, 1 minute left",
    });
    expect(detail({ status: "paused", pausedAt: at(10) }, at(300))).toBe("Work, 15 minutes left");
  });
});

describe("greeting", () => {
  it.each([
    ["2026-01-15T04:59:00Z", "evening"],
    ["2026-01-15T05:00:00Z", "morning"],
    ["2026-01-15T12:00:00Z", "afternoon"],
    ["2026-01-15T18:00:00Z", "evening"],
  ])("at %s says good %s", (now, part) => {
    expect(greeting("Ada", new Date(now), "UTC")).toBe(`Good ${part}, Ada`);
  });

  it("uses the user's clock, and works without a name", () => {
    expect(greeting("", new Date("2026-01-15T04:00:00Z"), "Asia/Tokyo")).toBe("Good afternoon");
  });
});
