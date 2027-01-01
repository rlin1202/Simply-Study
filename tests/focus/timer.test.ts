import { describe, expect, it } from "vitest";

import { countedMs, getPhaseTiming, phaseOfRound } from "@/lib/focus/timer";

import { at, minutes, newSession } from "./helpers";

describe("getPhaseTiming", () => {
  it("splits the planned length into elapsed and remaining time", () => {
    expect(getPhaseTiming(newSession(), at(10))).toEqual({
      phase: "work",
      elapsedMs: minutes(10),
      plannedMs: minutes(25),
      remainingMs: minutes(15),
      isComplete: false,
    });
  });

  it("uses the break length during a break", () => {
    const session = newSession({ currentPhase: "break" });
    expect(getPhaseTiming(session, at(2))).toMatchObject({
      phase: "break",
      plannedMs: minutes(5),
      remainingMs: minutes(3),
    });
  });

  it("uses the long break after every fourth work phase, also after eight", () => {
    const lengthAfter = (completedWorkPhases: number, plannedLongBreakMinutes: number | null = 20) =>
      getPhaseTiming(
        newSession({ currentPhase: "break", completedWorkPhases, plannedLongBreakMinutes }),
        at(0),
      ).plannedMs! / minutes(1);
    expect([1, 2, 3, 4, 5, 7, 8].map((count) => lengthAfter(count))).toEqual([5, 5, 5, 20, 5, 5, 20]);
    expect(lengthAfter(4, null)).toBe(5);
    // The fifth work phase is as long as the others.
    const work = newSession({ completedWorkPhases: 4, plannedLongBreakMinutes: 20 });
    expect(getPhaseTiming(work, at(0)).plannedMs).toBe(minutes(25));
  });

  it.each([
    { name: "one second early", now: at(24, 59), remainingMs: 1000, isComplete: false },
    { name: "exactly on time", now: at(25), remainingMs: 0, isComplete: true },
    { name: "an hour late", now: at(85), remainingMs: 0, isComplete: true },
  ])("at the planned end, $name", ({ now, remainingMs, isComplete }) => {
    expect(getPhaseTiming(newSession(), now)).toMatchObject({ remainingMs, isComplete });
  });

  it("stands still while paused", () => {
    const session = newSession({ status: "paused", pausedAt: at(10) });
    expect(getPhaseTiming(session, at(300))).toEqual(getPhaseTiming(session, at(10)));
    expect(getPhaseTiming(session, at(300)).elapsedMs).toBe(minutes(10));
  });

  it("shows no elapsed time when the browser clock is behind the server", () => {
    expect(getPhaseTiming(newSession(), at(-1))).toMatchObject({
      elapsedMs: 0,
      remainingMs: minutes(25),
    });
  });

  it("counts up without an end when no length is planned", () => {
    const session = newSession({ plannedWorkMinutes: null });
    expect(getPhaseTiming(session, at(200))).toEqual({
      phase: "work",
      elapsedMs: minutes(200),
      plannedMs: null,
      remainingMs: null,
      isComplete: false,
    });
  });

  it.each(["completed", "abandoned"] as const)("rejects a session that is %s", (status) => {
    expect(() => getPhaseTiming(newSession({ status }), at(1))).toThrow(/no active phase/);
  });
});

describe("countedMs", () => {
  const counted = (now: Date, extra = {}) => countedMs(getPhaseTiming(newSession(extra), now));

  it.each([
    { name: "nothing at the start", now: at(0), expected: 0 },
    { name: "the time that passed in a phase that was cut short", now: at(20), expected: minutes(20) },
    { name: "the last second before the end", now: at(24, 59), expected: minutes(25) - 1000 },
    { name: "the planned length on time", now: at(25), expected: minutes(25) },
    { name: "no more than the planned length when late", now: at(300), expected: minutes(25) },
  ])("counts $name", ({ now, expected }) => {
    expect(counted(now)).toBe(expected);
  });

  it("uses the break's own length during a break", () => {
    expect(counted(at(3), { currentPhase: "break" })).toBe(minutes(3));
    expect(counted(at(20), { currentPhase: "break" })).toBe(minutes(5));
  });

  it("counts a paused phase until the pause", () => {
    expect(counted(at(300), { status: "paused", pausedAt: at(10) })).toBe(minutes(10));
  });

  it("counts all of a phase without a planned length", () => {
    expect(counted(at(200), { plannedWorkMinutes: null })).toBe(minutes(200));
  });
});

it("phaseOfRound counts a break to the work before it", () => {
  const of = (currentPhase: "work" | "break", completedWorkPhases: number) =>
    phaseOfRound({ currentPhase, completedWorkPhases });
  expect([of("work", 0), of("break", 1), of("work", 1)]).toEqual([1, 1, 2]);
  expect([of("work", 3), of("break", 4), of("work", 4)]).toEqual([4, 4, 1]);
});
