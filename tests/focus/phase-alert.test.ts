// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { playChime, canChime } from "@/lib/focus/chime";
import { changeAlertSettings } from "@/lib/focus/alert-settings";
import { mayNotify, notify } from "@/lib/focus/notification";
import { alertPhaseEnd, TOO_LATE_MS } from "@/lib/focus/phase-alert";

import { minutes } from "./helpers";

vi.mock("@/lib/focus/chime", () => ({ playChime: vi.fn(), canChime: vi.fn() }));
vi.mock("@/lib/focus/notification", () => ({ notify: vi.fn(), mayNotify: vi.fn() }));

const START = new Date("2027-03-10T12:00:00Z");
const session = {
  id: "session",
  taskId: null,
  status: "running" as const,
  currentPhase: "work" as const,
  phaseStartedAt: START,
  pausedAt: null,
  plannedWorkMinutes: 25,
  plannedBreakMinutes: 5,
  plannedLongBreakMinutes: null,
  completedWorkPhases: 0,
  lastActiveAt: null,
  actualWorkSeconds: 0,
  actualBreakSeconds: 0,
  scratchpadMd: "",
};
const end = new Date(START.getTime() + minutes(25));
const late = (ms: number) => new Date(end.getTime() + ms);

/** Like the browser's: a lock that is taken is refused, until its work is done. */
function fakeLocks() {
  const taken = new Set<string>();
  return {
    request: async (name: string, _: object, work: (lock: object | null) => Promise<void>) => {
      if (taken.has(name)) return work(null);
      taken.add(name);
      await work({}).finally(() => taken.delete(name));
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(playChime).mockReset().mockResolvedValue();
  vi.mocked(notify).mockReset().mockResolvedValue();
  vi.mocked(canChime).mockReturnValue(true);
  vi.mocked(mayNotify).mockReturnValue(true);
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  Object.defineProperty(navigator, "locks", { value: fakeLocks(), configurable: true });
  changeAlertSettings({ chime: true, notification: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("alertPhaseEnd", () => {
  it("plays the sound of the phase that starts, and shows a silent notification", () => {
    alertPhaseEnd(session, "Essay", end);
    expect(playChime).toHaveBeenCalledExactlyOnceWith("break");
    expect(notify).toHaveBeenCalledExactlyOnceWith(
      { title: "Time for a break", body: "You worked 25 minutes on Essay." },
      true,
    );
  });

  it("follows the settings", () => {
    changeAlertSettings({ chime: false });
    alertPhaseEnd(session, null, end);
    expect(playChime).not.toHaveBeenCalled();
    // The device's own sound is the only one then.
    expect(notify).toHaveBeenCalledExactlyOnceWith(expect.anything(), false);

    changeAlertSettings({ chime: true, notification: false });
    alertPhaseEnd({ ...session, id: "other" }, null, end);
    expect(playChime).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("shows no notification to someone who is looking at the page", () => {
    vi.mocked(document.hasFocus).mockReturnValue(true);
    alertPhaseEnd(session, null, end);
    expect(notify).not.toHaveBeenCalled();
    expect(playChime).toHaveBeenCalledTimes(1);
  });

  it("alerts once in two tabs, also when the second one is a minute late", async () => {
    alertPhaseEnd(session, null, end);
    await vi.advanceTimersByTimeAsync(minutes(1));
    alertPhaseEnd(session, null, late(minutes(1)));
    expect(playChime).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);

    // The next phase is a new one.
    alertPhaseEnd({ ...session, currentPhase: "break", phaseStartedAt: end }, null, late(minutes(5)));
    expect(playChime).toHaveBeenLastCalledWith("work");
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("leaves the sound to another tab if this one can't make any", () => {
    vi.mocked(canChime).mockReturnValueOnce(false);
    alertPhaseEnd(session, null, end);
    expect(playChime).not.toHaveBeenCalled();
    alertPhaseEnd(session, null, end);
    expect(playChime).toHaveBeenCalledTimes(1);
  });

  it("stays silent when a laptop wakes up long after the end", () => {
    alertPhaseEnd(session, null, late(TOO_LATE_MS + 1));
    expect(playChime).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    alertPhaseEnd(session, null, late(TOO_LATE_MS));
    expect(playChime).toHaveBeenCalledTimes(1);
  });

  it("goes on when the browser refuses both, and without locks", async () => {
    vi.mocked(playChime).mockRejectedValue(new Error("no sound"));
    vi.mocked(notify).mockRejectedValue(new Error("blocked"));
    // Vitest fails on a promise that nobody catches.
    alertPhaseEnd(session, null, end);
    Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
    alertPhaseEnd(session, null, end);
    await vi.advanceTimersByTimeAsync(0);
    expect(playChime).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledTimes(2);
  });
});
