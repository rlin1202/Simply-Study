import { describe, expect, it } from "vitest";

import {
  announcement,
  breakHint,
  durationText,
  formatElapsed,
  formatRemaining,
  phaseEndText,
  tabTitle,
} from "@/lib/focus/display";
import type { FocusClock } from "@/lib/focus/timer";

import { minutes } from "./helpers";

describe("formatRemaining", () => {
  it.each([
    [minutes(90), "90:00"],
    [minutes(25) - 1, "25:00"],
    [minutes(5), "05:00"],
    [1, "00:01"],
    [0, "00:00"],
  ])("shows %i ms as %s", (ms, text) => {
    expect(formatRemaining(ms)).toBe(text);
  });
});

describe("announcement", () => {
  it("changes only at five minutes and one minute", () => {
    const started = { label: "Work phase started", remainingMs: minutes(25) };
    const spoken: string[] = [];
    for (let left = minutes(25); left >= 0; left -= 1000) {
      const text = announcement(started, left);
      if (text !== spoken.at(-1)) spoken.push(text);
    }
    expect(spoken).toEqual(["Work phase started", "5 minutes left", "1 minute left"]);
  });

  it("does not repeat a milestone that passed before the event", () => {
    const resumed = { label: "Timer resumed", remainingMs: minutes(3) };
    expect(announcement(resumed, minutes(3))).toBe("Timer resumed");
    expect(announcement(resumed, minutes(2))).toBe("Timer resumed");
    expect(announcement(resumed, minutes(1))).toBe("1 minute left");
  });
});

const clock: FocusClock = {
  status: "running",
  currentPhase: "work",
  phaseStartedAt: new Date("2027-03-10T12:00:00Z"),
  pausedAt: null,
  plannedWorkMinutes: 25,
  plannedBreakMinutes: 5,
  plannedLongBreakMinutes: null,
  completedWorkPhases: 0,
};
const after = (ms: number) => new Date(clock.phaseStartedAt!.getTime() + ms);

describe("tabTitle", () => {
  it.each([
    [clock, 0, "25 min left · Work"],
    [clock, 1_000, "25 min left · Work"],
    [clock, minutes(24) + 1, "1 min left · Work"],
    [clock, minutes(26), "0 min left · Work"],
    [{ ...clock, currentPhase: "break" as const }, minutes(1), "Break time · 4 min"],
    [{ ...clock, status: "paused" as const, pausedAt: after(0) }, minutes(3), "Paused · Work"],
  ])("case %#", (session, passed, text) => {
    expect(tabTitle(session, after(passed))).toBe(text);
  });
});

it("the title counts up in flowtime", () => {
  const flowtime = { ...clock, plannedWorkMinutes: null, plannedBreakMinutes: null };
  expect(tabTitle(flowtime, after(minutes(42) + 59_000))).toBe("42 min · Work");
  expect(tabTitle({ ...flowtime, currentPhase: "break" }, after(minutes(3)))).toBe(
    "Break time · 3 min so far",
  );
});

it.each([
  [59_999, "00:59"],
  [minutes(42) + 10_000, "42:10"],
  [minutes(60), "1:00:00"],
  [minutes(12 * 60 + 5), "12:05:00"],
])("formatElapsed shows %i ms as %s", (ms, text) => expect(formatElapsed(ms)).toBe(text));

it.each([
  [59, "0 min"],
  [48 * 60, "48 min"],
  [60 * 60, "1 h"],
  [123 * 60, "2 h 3 min"],
])("durationText writes %i seconds as %s", (seconds, text) => expect(durationText(seconds)).toBe(text));

it("breakHint grows with the work", () => {
  expect([1, 25, 26, 50, 51, 90, 91].map((worked) => breakHint(minutes(worked)))).toEqual([5, 5, 8, 8, 10, 10, 15]);
});

describe("phaseEndText", () => {
  it("names the time and the task", () => {
    expect(phaseEndText(clock, "Read chapter 4")).toEqual({
      title: "Time for a break",
      body: "You worked 25 minutes on Read chapter 4.",
    });
  });

  it("says when the long break comes", () => {
    const fourth = { ...clock, plannedLongBreakMinutes: 20, completedWorkPhases: 3 };
    expect(phaseEndText(fourth, null).title).toBe("Time for a long break");
    expect(phaseEndText({ ...fourth, completedWorkPhases: 2 }, null).title).toBe("Time for a break");
    expect(phaseEndText({ ...fourth, plannedLongBreakMinutes: null }, null).title).toBe("Time for a break");
  });

  it("works without a task and after a break", () => {
    expect(phaseEndText({ ...clock, plannedWorkMinutes: 50 }, null).body).toBe("You worked 50 minutes.");
    expect(phaseEndText({ ...clock, currentPhase: "break" }, null)).toEqual({
      title: "Your break is over",
      body: "The next work phase starts now.",
    });
  });

  it("cuts a long task title", () => {
    expect(phaseEndText(clock, "x".repeat(300)).body.length).toBeLessThan(130);
  });
});
