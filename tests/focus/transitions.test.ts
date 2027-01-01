import { describe, expect, it } from "vitest";

import { getPhaseTiming } from "@/lib/focus/timer";
import {
  abandonIfStale,
  closeSession,
  completePhase,
  endSession,
  finishPhase,
  keepsPromise,
  pauseSession,
  resumeSession,
  type FocusSession,
} from "@/lib/focus/transitions";

import { at, minutes, newFlowtime, newSession } from "./helpers";

const HOUR = 60;

const pausedAt = (minute: number, extra: Partial<FocusSession> = {}) =>
  newSession({ status: "paused", pausedAt: at(minute), ...extra });

describe("pause and resume", () => {
  it("does not count paused time, over several pauses", () => {
    let session = newSession();
    session = { ...session, ...pauseSession(session, at(10)) };
    session = { ...session, ...resumeSession(session, at(40)) };
    expect(session).toMatchObject({ status: "running", pausedAt: null });
    expect(getPhaseTiming(session, at(40)).elapsedMs).toBe(minutes(10));

    session = { ...session, ...pauseSession(session, at(45)) };
    session = { ...session, ...resumeSession(session, at(105)) };
    expect(getPhaseTiming(session, at(107)).elapsedMs).toBe(minutes(17));
  });

  it("never moves the phase start back when the clock is behind", () => {
    expect(resumeSession(pausedAt(10), at(9)).phaseStartedAt).toEqual(at(0));
  });

  it("rejects pausing twice and resuming a running session", () => {
    expect(() => pauseSession(pausedAt(10), at(11))).toThrow(/Expected a running/);
    expect(() => resumeSession(newSession(), at(11))).toThrow(/Expected a paused/);
  });

  it("leaves the original session unchanged", () => {
    const session = pausedAt(10);
    resumeSession(session, at(40));
    expect(session).toEqual(pausedAt(10));
  });
});

describe("completePhase", () => {
  it("counts work, then the break, and goes back to work", () => {
    let session = newSession();
    session = { ...session, ...completePhase(session, at(25)) };
    expect(session).toMatchObject({
      status: "running",
      currentPhase: "break",
      phaseStartedAt: at(25),
      actualWorkSeconds: 25 * 60,
      actualBreakSeconds: 0,
    });

    session = { ...session, ...completePhase(session, at(30)) };
    expect(session).toMatchObject({
      currentPhase: "work",
      phaseStartedAt: at(30),
      actualWorkSeconds: 25 * 60,
      actualBreakSeconds: 5 * 60,
    });
  });

  it("counts only the planned length when called late, and starts the break then", () => {
    expect(completePhase(newSession(), at(3 * HOUR))).toMatchObject({
      actualWorkSeconds: 25 * 60,
      currentPhase: "break",
      phaseStartedAt: at(3 * HOUR),
    });
  });

  it("rejects a phase that is unfinished or paused", () => {
    expect(() => completePhase(newSession(), at(24, 59))).toThrow(/planned length/);
    expect(() => completePhase(pausedAt(26), at(30))).toThrow(/Expected a running/);
  });

  it("counts whole elapsed seconds when no length is planned", () => {
    const session = newSession({ plannedWorkMinutes: null });
    const now = new Date(at(40, 7).getTime() + 999);
    expect(completePhase(session, now).actualWorkSeconds).toBe(40 * 60 + 7);
  });
});

describe("finishPhase", () => {
  it("counts the work so far and starts the break now", () => {
    const session = newSession({ actualWorkSeconds: 1500 });
    expect(finishPhase(session, at(20))).toEqual({
      status: "running",
      pausedAt: null,
      currentPhase: "break",
      phaseStartedAt: at(20),
      completedWorkPhases: 1,
      actualWorkSeconds: 1500 + 20 * 60,
      actualBreakSeconds: 0,
    });
  });

  it("goes back to work from a short break", () => {
    const session = newSession({ currentPhase: "break", actualWorkSeconds: 1500 });
    expect(finishPhase(session, at(2))).toMatchObject({
      currentPhase: "work",
      actualWorkSeconds: 1500,
      actualBreakSeconds: 2 * 60,
    });
  });

  it("counts a paused phase until the pause, and runs the next one", () => {
    expect(finishPhase(pausedAt(10), at(60))).toMatchObject({
      status: "running",
      pausedAt: null,
      phaseStartedAt: at(60),
      actualWorkSeconds: 10 * 60,
    });
  });
});

describe("endSession", () => {
  it("keeps earlier phases and counts the one that was cut short", () => {
    const session = newSession({ actualWorkSeconds: 1500, actualBreakSeconds: 300 });
    expect(endSession(session, at(20))).toEqual({
      status: "completed",
      endedAt: at(20),
      currentPhase: null,
      phaseStartedAt: null,
      pausedAt: null,
      actualWorkSeconds: 1500 + 20 * 60,
      actualBreakSeconds: 300,
    });
  });

  it("counts a phase that reached its planned length", () => {
    expect(endSession(newSession(), at(60)).actualWorkSeconds).toBe(25 * 60);
  });

  it("ends a paused session, clears the pause and counts until it", () => {
    expect(endSession(pausedAt(10), at(60))).toMatchObject({
      status: "completed",
      pausedAt: null,
      actualWorkSeconds: 10 * 60,
    });
  });

  it("counts elapsed time when no length is planned", () => {
    const session = newSession({ plannedWorkMinutes: null });
    expect(endSession(session, at(50)).actualWorkSeconds).toBe(50 * 60);
  });

  it("rejects a session that has already ended", () => {
    expect(() => endSession(newSession({ status: "completed" }), at(1))).toThrow();
  });
});

describe("abandonIfStale", () => {
  it.each([
    { name: "running", session: newSession(), lastRan: 25, worked: 0 },
    { name: "paused", session: pausedAt(10), lastRan: 10, worked: 10 * 60 },
    {
      name: "flowtime",
      session: newSession({ plannedWorkMinutes: null }),
      lastRan: 0,
      worked: 0,
    },
  ])("abandons a $name session 12 hours after its timer last ran", ({ session, lastRan, worked }) => {
    const limit = lastRan + 12 * HOUR;
    expect(abandonIfStale(session, at(limit, -1))).toBeNull();
    expect(abandonIfStale(session, at(limit))).toEqual({
      status: "abandoned",
      endedAt: at(lastRan),
      currentPhase: null,
      phaseStartedAt: null,
      pausedAt: null,
      actualWorkSeconds: worked,
      actualBreakSeconds: 0,
    });
  });

  it("keeps completed phase time and drops a phase that was left running", () => {
    const session = newSession({ actualWorkSeconds: 3000, actualBreakSeconds: 300 });
    const saved = { ...session, ...abandonIfStale(session, at(13 * HOUR)) };
    expect(saved).toMatchObject({
      status: "abandoned",
      actualWorkSeconds: 3000,
      actualBreakSeconds: 300,
    });
  });

  it("gives a resumed session its full 12 hours, and ends it after the resume", () => {
    const paused = pausedAt(89, { plannedWorkMinutes: 90 });
    const resumed = { ...paused, ...resumeSession(paused, at(90)) };
    expect(abandonIfStale(resumed, at(90 + 12 * HOUR))).toBeNull();
    expect(abandonIfStale(resumed, at(91 + 12 * HOUR))).toMatchObject({ endedAt: at(91) });
  });
});

describe("closeSession", () => {
  it("completes a session until it is 12 hours old, and abandons it after that", () => {
    expect(closeSession(newSession(), at(20)).status).toBe("completed");
    expect(closeSession(newSession(), at(13 * HOUR)).status).toBe("abandoned");
  });
});

describe("flowtime", () => {
  it("counts both phases in full and notes each press as an activity", () => {
    let session = newFlowtime();
    session = { ...session, ...finishPhase(session, at(100)) };
    expect(session).toMatchObject({
      currentPhase: "break",
      actualWorkSeconds: 100 * 60,
      lastActiveAt: at(100),
    });
    session = { ...session, ...pauseSession(session, at(110)) };
    expect(session.lastActiveAt).toEqual(at(110));
    session = { ...session, ...resumeSession(session, at(140)) };
    expect(session.lastActiveAt).toEqual(at(140));
    expect(finishPhase(session, at(150))).toMatchObject({ actualBreakSeconds: 20 * 60 });
  });

  it("doesn't touch the column in a countdown", () => {
    expect(pauseSession(newSession(), at(1))).not.toHaveProperty("lastActiveAt");
    expect(finishPhase(newSession(), at(1))).not.toHaveProperty("lastActiveAt");
  });

  it("is abandoned 12 hours after the last activity, and counts until then", () => {
    const session = newFlowtime({ lastActiveAt: at(3 * HOUR), actualWorkSeconds: 60 });
    expect(abandonIfStale(session, at(15 * HOUR, -1))).toBeNull();
    expect(abandonIfStale(session, at(15 * HOUR))).toMatchObject({
      status: "abandoned",
      endedAt: at(3 * HOUR),
      actualWorkSeconds: 60 + 3 * 60 * 60,
    });
  });

  it("is abandoned 12 hours after a pause, and counts until the pause", () => {
    const session = newFlowtime({ status: "paused", pausedAt: at(50), lastActiveAt: at(50) });
    expect(abandonIfStale(session, at(50 + 12 * HOUR))).toMatchObject({ actualWorkSeconds: 50 * 60 });
  });

  it.each([
    { name: "the whole time", until: null, minute: 120 },
    { name: "until the student left", until: at(48), minute: 48 },
    { name: "not more than the whole time", until: at(500), minute: 120 },
    { name: "not less than nothing", until: at(-30), minute: 0 },
  ])("counts $name", ({ until, minute }) => {
    expect(closeSession(newFlowtime({ lastActiveAt: at(118) }), at(120), until)).toMatchObject({
      status: "completed",
      endedAt: at(minute),
      actualWorkSeconds: minute * 60,
    });
  });

  it("ignores the time of leaving for a countdown and a pause", () => {
    expect(closeSession(newSession(), at(20), at(5))).toMatchObject({ actualWorkSeconds: 20 * 60 });
    const paused = newFlowtime({ status: "paused", pausedAt: at(30) });
    expect(closeSession(paused, at(60), at(5))).toMatchObject({ actualWorkSeconds: 30 * 60 });
  });
});

describe("keepsPromise", () => {
  const work = newSession();
  const afterWork = { ...work, ...completePhase(work, at(25)) };
  const afterBreak = { ...afterWork, ...completePhase(afterWork, at(30)) };

  it.each([
    { name: "nothing happened", shown: work, current: work, minute: 25, keeps: true },
    { name: "the break started", shown: work, current: afterWork, minute: 26, keeps: true },
    { name: "the break ended just now", shown: afterWork, current: afterBreak, minute: 30.1, keeps: true },
    { name: "the break ended a while ago", shown: afterWork, current: afterBreak, minute: 40, keeps: false },
    { name: "there was a pause elsewhere", shown: work, current: pausedAt(1), minute: 25, keeps: false },
    { name: "the phase was finished early elsewhere", shown: work, current: { ...work, ...finishPhase(work, at(24)) }, minute: 25, keeps: false },
  ])("says $keeps if $name", ({ shown, current, minute, keeps }) => {
    expect(keepsPromise(shown, current, at(minute))).toBe(keeps);
  });
});
