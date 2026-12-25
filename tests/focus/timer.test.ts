import { describe, expect, it } from "vitest";

import { getPhaseTiming } from "@/lib/focus/timer";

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
