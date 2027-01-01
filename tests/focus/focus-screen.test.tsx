// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/focus/actions";
import { FocusScreen } from "@/app/(app)/focus/focus-screen";
import { APP_UPDATED } from "@/lib/action-error";
import { alertPhaseEnd } from "@/lib/focus/phase-alert";
import type { ActiveFocusSession } from "@/db/queries/focus";

const LENGTHS = { plannedWorkMinutes: 25, plannedBreakMinutes: 5, plannedLongBreakMinutes: null };

vi.mock("@/app/(app)/focus/actions", () => ({
  startSession: vi.fn(),
  resumeSession: vi.fn(),
  endSession: vi.fn(),
  completePhase: vi.fn(),
  finishPhase: vi.fn(),
  linkTask: vi.fn(),
  createFocusNote: vi.fn(),
  saveScratchpad: vi.fn(),
  reportActivity: vi.fn(async () => new Date()),
}));

vi.mock("@/lib/focus/phase-alert", () => ({ alertPhaseEnd: vi.fn() }));

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => router,
}));

const MINUTE = 60_000;
const START = new Date("2027-03-10T12:00:00Z");

const session: ActiveFocusSession = {
  id: "session",
  taskId: null,
  status: "running",
  currentPhase: "work",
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

/** Next.js shows and hides a page this way when the student goes to another one and back. */
const page = (mode: "visible" | "hidden") => (
  <Activity mode={mode}>
    <FocusScreen
      lengths={LENGTHS}
      timeZone="Asia/Tokyo"
      initialSession={null}
      initialNote={null}
      loadedAt={0}
      taskOptions={[]}
      noteOptions={[]}
      time="evening"
      week={[]}
    />
  </Activity>
);

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.mocked(alertPhaseEnd).mockReset();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  // No layout either, so the timer never scrolls away. The browser tests cover that.
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  // By default the server can't be reached, and a running session goes on without it.
  vi.mocked(actions.resumeSession).mockReset().mockRejectedValue(new Error("offline"));
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(actions.completePhase).mockReset().mockImplementation(async () => ({
    ...session,
    currentPhase: "break",
    phaseStartedAt: new Date(),
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("asks before it moves on when the phase ended on another page", async () => {
  vi.mocked(actions.startSession).mockResolvedValue({ session, started: true });
  const { rerender } = render(page("visible"));
  fireEvent.click(screen.getByRole("button", { name: "Start focusing" }));
  await pass(0);
  expect(screen.queryByText("Resume or end?")).toBeNull();

  rerender(page("hidden"));
  await pass(26 * MINUTE);
  rerender(page("visible"));
  await pass(1_000);
  expect(screen.getByText("Resume or end?")).toBeDefined();
  expect(actions.completePhase).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Resume" }));
  await pass(0);
  expect(actions.completePhase).toHaveBeenCalledTimes(1);
});

it("alerts once at the end of a phase, also while the server can't be reached", async () => {
  vi.mocked(actions.startSession).mockResolvedValue({ session, started: true });
  vi.mocked(actions.completePhase).mockReset().mockRejectedValue(new Error("offline"));
  render(page("visible"));
  fireEvent.click(screen.getByRole("button", { name: "Start focusing" }));
  await pass(25 * MINUTE - 1_000);
  expect(alertPhaseEnd).not.toHaveBeenCalled();
  await pass(10_000);
  expect(vi.mocked(actions.completePhase).mock.calls.length).toBeGreaterThan(1);
  expect(alertPhaseEnd).toHaveBeenCalledExactlyOnceWith(session, null, expect.any(Date));
});

it("takes over the phase that another tab is in when its own countdown ends", async () => {
  vi.mocked(actions.startSession).mockResolvedValue({ session, started: true });
  // The other tab finished early and skipped the break, so both are in a work phase.
  const newer = { ...session, phaseStartedAt: new Date(START.getTime() + 10 * MINUTE), completedWorkPhases: 1 };
  vi.mocked(actions.completePhase).mockReset().mockResolvedValue(newer);
  render(page("visible"));
  fireEvent.click(screen.getByRole("button", { name: "Start focusing" }));
  await pass(25 * MINUTE + 1_000);
  expect(screen.getByRole("timer").textContent).toBe("09:59");
  expect(actions.completePhase).toHaveBeenCalledTimes(1);
});

describe("ending while the tab asks the server for the next phase", () => {
  /** Presses "End session" when the countdown is over, and lets the server answer after that. */
  async function endDuring(next: () => ActiveFocusSession) {
    const answer = Promise.withResolvers<ActiveFocusSession>();
    vi.mocked(actions.startSession).mockResolvedValue({ session, started: true });
    vi.mocked(actions.completePhase).mockReset().mockReturnValue(answer.promise);
    vi.mocked(actions.saveScratchpad).mockResolvedValue("saved");
    vi.mocked(actions.endSession).mockReset().mockResolvedValue({ ended: true, notes: { stoppingPointNote: null, nextActionNote: null } });
    render(page("visible"));
    fireEvent.click(screen.getByRole("button", { name: "Start focusing" }));
    await pass(0);
    fireEvent.change(screen.getByRole("textbox", { name: "Scratchpad" }), { target: { value: "mean = 4.2" } });
    fireEvent.click(screen.getByRole("button", { name: "End session" }));
    // Running every tick of 25 minutes with the dialog open would take longer than the test may.
    vi.setSystemTime(START.getTime() + 25 * MINUTE);
    await pass(1_000);
    fireEvent.submit(screen.getByLabelText("Where I stopped"));
    await pass(0);
    expect(actions.endSession).not.toHaveBeenCalled();
    answer.resolve(next());
    await pass(0);
    return vi.mocked(actions.endSession).mock.lastCall![1];
  }

  it("waits for its own move to the break, and sends what was typed in the scratchpad", async () => {
    const phaseStartedAt = new Date(START.getTime() + 25 * MINUTE + 1_000);
    const sent = await endDuring(() => ({ ...session, currentPhase: "break", phaseStartedAt, actualWorkSeconds: 25 * 60 }));
    expect(sent).toMatchObject({ scratchpad: "mean = 4.2", seen: { isPaused: false, phaseStartedAt } });
  });

  it("names the phase it showed if the answer brings a pause from another tab", async () => {
    const pausedAt = new Date(START.getTime() + MINUTE);
    const sent = await endDuring(() => ({ ...session, status: "paused", pausedAt }));
    expect(sent).toMatchObject({ seen: { isPaused: false, phaseStartedAt: START } });
  });
});

it("does not alert for a phase that ended while the student was on another page", async () => {
  vi.mocked(actions.startSession).mockResolvedValue({ session, started: true });
  const { rerender } = render(page("visible"));
  fireEvent.click(screen.getByRole("button", { name: "Start focusing" }));
  await pass(0);
  rerender(page("hidden"));
  await pass(26 * MINUTE);
  rerender(page("visible"));
  await pass(1_000);
  expect(alertPhaseEnd).not.toHaveBeenCalled();
});

it("also asks when the session started after the student had left", async () => {
  let answer: (result: Awaited<ReturnType<typeof actions.startSession>>) => void = () => {};
  vi.mocked(actions.startSession).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const { rerender } = render(page("visible"));
  fireEvent.click(screen.getByRole("button", { name: "Start focusing" }));
  rerender(page("hidden"));
  answer({ session, started: true });
  await pass(26 * MINUTE);

  rerender(page("visible"));
  await pass(1_000);
  expect(screen.getByText("Resume or end?")).toBeDefined();
  expect(actions.completePhase).not.toHaveBeenCalled();
});

it("does not resume a session that has ended in another tab", async () => {
  vi.mocked(actions.startSession).mockResolvedValue({ session, started: true });
  const { rerender } = render(page("visible"));
  fireEvent.click(screen.getByRole("button", { name: "Start focusing" }));
  await pass(0);
  rerender(page("hidden"));
  rerender(page("visible"));

  vi.mocked(actions.resumeSession).mockResolvedValue(null);
  fireEvent.click(screen.getByRole("button", { name: "Resume" }));
  await pass(0);
  expect(screen.getByRole("alert").textContent).toContain("no longer active");
  expect(screen.getByRole("button", { name: "Start focusing" })).toBeDefined();
});

it("asks for a reload instead of retrying forever after the app was updated", async () => {
  vi.mocked(actions.startSession).mockResolvedValue({ session, started: true });
  vi.mocked(actions.completePhase).mockReset().mockRejectedValue(new UnrecognizedActionError("gone"));
  render(page("visible"));
  fireEvent.click(screen.getByRole("button", { name: "Start focusing" }));
  await pass(26 * MINUTE);

  expect(screen.getByRole("alert").textContent).toBe(APP_UPDATED);
  expect(actions.completePhase).toHaveBeenCalledTimes(1);
});

describe("focus mode", () => {
  const week = [
    { label: "Today", tasks: [{ id: "t1", title: "Essay", when: "Due today", isPastDue: false }] },
  ];
  const show = (initialSession: ActiveFocusSession) =>
    render(
      <FocusScreen
        lengths={LENGTHS}
        timeZone="UTC"
        initialSession={initialSession}
        initialNote={null}
        loadedAt={0}
        taskOptions={[{ id: "t1", title: "Essay" }]}
        noteOptions={[{ id: "n1", title: "Chapter 4" }]}
        time="evening"
        week={week}
      />,
    );
  const essay = () => screen.queryByRole("button", { name: /^Essay/ });
  const weekButton = () => screen.getByRole("button", { name: "This week", expanded: false });

  it("keeps the notes for a signed-out student who ends the session", async () => {
    vi.mocked(actions.endSession).mockResolvedValue(null);
    show(session);
    fireEvent.click(screen.getByRole("button", { name: "End session" }));
    const stopped = screen.getByLabelText<HTMLTextAreaElement>("Where I stopped");
    fireEvent.change(stopped, { target: { value: "Question 4" } });
    fireEvent.submit(stopped);
    await pass(0);

    expect(screen.getByRole("alert").textContent).toContain("signed out");
    expect(stopped.value).toBe("Question 4");
  });

  it("says how much work is saved before the session ends", () => {
    show({ ...session, actualWorkSeconds: 25 * 60, phaseStartedAt: new Date(START.getTime() - 7 * MINUTE) });
    fireEvent.click(screen.getByRole("button", { name: "End session" }));
    expect(screen.getByText("32 min of work will be saved, with the 7 min of this phase.")).toBeDefined();
  });

  describe("finishing early", () => {
    const finish = () => screen.getByRole("button", { name: "Finish early" });
    const showRunning = async () => {
      vi.mocked(actions.resumeSession).mockResolvedValue(session);
      show(session);
      expect(screen.queryByRole("button", { name: "Finish early" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Resume" }));
      await pass(0);
    };

    it("starts the break, names the phase it saw and ignores the rest of a double-click", async () => {
      vi.mocked(actions.finishPhase).mockReset().mockResolvedValue({
        ...session,
        currentPhase: "break",
        phaseStartedAt: START,
      });
      await showRunning();
      fireEvent.click(finish(), { detail: 1 });
      await pass(0);
      expect(actions.finishPhase).toHaveBeenCalledWith("session", START);
      expect(screen.getByRole("heading", { name: "Break" })).toBeDefined();

      fireEvent.click(screen.getByRole("button", { name: "Back to work" }), { detail: 2 });
      await pass(0);
      expect(actions.finishPhase).toHaveBeenCalledTimes(1);
    });

    it("takes a held or doubled Enter as one press", async () => {
      vi.mocked(actions.finishPhase).mockReset().mockResolvedValue({ ...session, currentPhase: "break" });
      await showRunning();
      expect(fireEvent.keyDown(finish(), { key: "Enter" })).toBe(true);
      // The browser presses the button for each of these, unless they are refused.
      expect(fireEvent.keyDown(finish(), { key: "Enter", repeat: true })).toBe(false);
      fireEvent.click(finish());
      await pass(0);
      fireEvent.click(screen.getByRole("button", { name: "Back to work" }));
      await pass(0);
      expect(actions.finishPhase).toHaveBeenCalledTimes(1);
    });

    it("keeps the phase and says so when the server can't be reached", async () => {
      vi.mocked(actions.finishPhase).mockReset().mockRejectedValue(new Error("offline"));
      await showRunning();
      fireEvent.click(finish());
      await pass(0);
      expect(screen.getByRole("alert").textContent).toContain("didn't reach the server");
      expect(screen.getByRole("heading", { name: "Work" })).toBeDefined();
      expect(finish()).toBeDefined();
    });
  });

  it("shows no task when the linked one was deleted", () => {
    show({ ...session, taskId: "deleted" });
    expect(screen.getByRole("combobox", { name: "Task" }).textContent).toBe("No task");
  });

  it("keeps the week behind a button during work, and links the task that is chosen", async () => {
    vi.mocked(actions.linkTask).mockResolvedValue(true);
    show(session);
    expect(essay()).toBeNull();

    fireEvent.click(weekButton());
    fireEvent.click(essay()!);
    await pass(0);
    expect(actions.linkTask).toHaveBeenCalledWith("session", "t1");
    expect(essay()!.getAttribute("aria-pressed")).toBe("true");
  });

  it("brings the week back for the break without changing what is on screen", async () => {
    show({ ...session, phaseStartedAt: new Date(START.getTime() - 24 * MINUTE) });
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    fireEvent.click(screen.getByRole("button", { name: "Scratchpad" }));
    await pass(MINUTE + 1_000);
    expect(screen.getByRole("heading", { name: "Break" })).toBeDefined();
    expect(essay()).not.toBeNull();
    expect(screen.getByRole("button", { name: "Scratchpad" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("does not switch to the week in a later break", async () => {
    const at = (currentPhase: "work" | "break", minutesAgo: number) => ({
      ...session,
      currentPhase,
      phaseStartedAt: new Date(Date.now() - minutesAgo * MINUTE),
    });
    vi.mocked(actions.completePhase)
      .mockImplementationOnce(async () => at("work", 24))
      .mockImplementationOnce(async () => at("break", 0));
    show(at("break", 4));
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    fireEvent.click(screen.getByRole("button", { name: "This week" }));
    await pass(MINUTE + 1_000);
    expect(screen.getByRole("heading", { name: "Work" })).toBeDefined();
    await pass(MINUTE + 1_000);
    expect(screen.getByRole("heading", { name: "Break" })).toBeDefined();
    expect(screen.getByRole("button", { name: "This week" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("opens the chosen note, and opens it again after a reload", async () => {
    vi.useRealTimers();
    const note = { id: "n1", version: 3, draft: { title: "Chapter 4", bodyMd: "Hash tables" } };
    const fetchNote = vi.fn(async () => Response.json(note));
    vi.stubGlobal("fetch", fetchNote);
    Element.prototype.hasPointerCapture = () => false;
    const user = userEvent.setup();
    show(session);
    await user.click(screen.getByRole("combobox", { name: "Note" }));
    await user.click(screen.getByRole("option", { name: "Chapter 4" }));
    expect((await screen.findByLabelText("Text")).textContent).toBe("Hash tables");

    cleanup();
    show(session);
    expect(await screen.findByLabelText("Text")).toBeDefined();
    cleanup();
    show({ ...session, id: "another session" });
    expect(screen.queryByLabelText("Text")).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe("flowtime", () => {
  const flowtime = {
    ...session,
    plannedWorkMinutes: null,
    plannedBreakMinutes: null,
    lastActiveAt: START,
  };
  /** Like a laptop that slept: running every tick of an hour would take longer than the test may. */
  async function jump(ms: number) {
    vi.setSystemTime(Date.now() + ms - 1_000);
    await pass(1_000);
  }
  async function begin() {
    vi.mocked(actions.endSession).mockReset().mockResolvedValue({ ended: true, notes: { stoppingPointNote: null, nextActionNote: null } });
    vi.mocked(actions.startSession).mockResolvedValue({ session: flowtime, started: true });
    const { rerender } = render(page("visible"));
    fireEvent.click(screen.getByRole("button", { name: "Flowtime" }));
    fireEvent.click(screen.getByRole("button", { name: "Start focusing" }));
    await pass(0);
    return rerender;
  }
  /** fireEvent.click sends no pointerdown, which a real press always does first. */
  function press(name: string) {
    const button = screen.getAllByRole("button", { name }).at(-1)!;
    fireEvent.pointerDown(button);
    fireEvent.click(button);
  }

  it("counts up, and the phase never ends by itself", async () => {
    await begin();
    await jump(42 * MINUTE + 10_000);
    expect(screen.getByRole("timer", { name: "Time so far" }).textContent).toBe("42:10");
    expect(screen.getByText("A break of about 8 min would fit.")).toBeDefined();
    expect(actions.completePhase).not.toHaveBeenCalled();
    expect(alertPhaseEnd).not.toHaveBeenCalled();
  });

  it("asks how long the student worked after a long silence", async () => {
    await begin();
    await jump(14 * MINUTE);
    fireEvent.keyDown(document.body, { key: "a" });
    await jump(60 * MINUTE);
    press("End session");
    const left = screen.getByRole("radio", { name: /^Until 9:14 PM.*Saves 14 min/ });
    expect(left).toHaveProperty("checked", true);
    expect(screen.getByRole("radio", { name: /^Until now.*Saves 1 h 14 min/ })).toBeDefined();

    press("End session");
    await pass(0);
    expect(actions.endSession).toHaveBeenCalledWith("session", {
      stoppingPoint: "",
      nextAction: "",
      scratchpad: null,
      until: new Date(START.getTime() + 14 * MINUTE),
      seen: { isPaused: false, phaseStartedAt: START },
    });
  });

  it("saves the whole time if the student says so", async () => {
    await begin();
    await jump(60 * MINUTE);
    press("End session");
    fireEvent.click(screen.getByRole("radio", { name: /^Until now/ }));
    press("End session");
    await pass(0);
    expect(vi.mocked(actions.endSession).mock.lastCall![1]).toMatchObject({ until: null });
  });

  it("doesn't ask someone who has been at work", async () => {
    await begin();
    for (let minute = 0; minute < 40; minute += 10) {
      await jump(10 * MINUTE);
      fireEvent.wheel(document.body);
    }
    press("End session");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText(/40 min of work will be saved/)).toBeDefined();
    expect(actions.reportActivity).toHaveBeenCalledWith("session");
  });

  it("still knows when the student was last at work after going to another page and back", async () => {
    const rerender = await begin();
    for (let minute = 0; minute < 60; minute += 10) {
      await jump(10 * MINUTE);
      fireEvent.wheel(document.body);
    }
    rerender(page("hidden"));
    await jump(2 * MINUTE);
    rerender(page("visible"));
    press("End session");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText(/62 min of work will be saved/)).toBeDefined();
  });

  it("shows the newer session and keeps the notes when another tab went on with it", async () => {
    await begin();
    await jump(60 * MINUTE);
    press("End session");
    fireEvent.change(screen.getByLabelText("Where I stopped"), { target: { value: "Question 4" } });
    const phaseStartedAt = new Date(START.getTime() + 40 * MINUTE);
    vi.mocked(actions.endSession).mockResolvedValueOnce({
      ended: false,
      notes: { stoppingPointNote: null, nextActionNote: null },
      changed: { ...flowtime, phaseStartedAt, lastActiveAt: phaseStartedAt, actualWorkSeconds: 30 * 60 },
    });
    press("End session");
    await pass(0);

    expect(screen.getByRole("alert").textContent).toContain("Nothing was saved yet");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Where I stopped").value).toBe("Question 4");
    expect(screen.getByRole("radio", { name: /Saves 30 min/ })).toHaveProperty("checked", true);
    fireEvent.click(screen.getByRole("radio", { name: /^Until now.*Saves 50 min/ }));
    press("End session");
    await pass(0);
    expect(actions.endSession).toHaveBeenLastCalledWith("session", {
      stoppingPoint: "Question 4",
      nextAction: "",
      scratchpad: null,
      until: null,
      seen: { isPaused: false, phaseStartedAt },
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("doesn't take a long note at the end for work, and still asks after Keep going", async () => {
    await begin();
    await jump(60 * MINUTE);
    vi.mocked(actions.reportActivity).mockClear();
    press("End session");
    const write = async () => {
      for (let minute = 0; minute < 20; minute += 4) {
        await jump(4 * MINUTE);
        fireEvent.keyDown(screen.getByLabelText("Where I stopped"), { key: "a" });
      }
    };
    await write();
    press("Keep going");
    press("End session");
    expect(screen.getByRole("radio", { name: /^Until (?!now).*Saves 0 min/ })).toHaveProperty("checked", true);
    await write();
    expect(actions.reportActivity).not.toHaveBeenCalled();
    press("End session");
    await pass(0);
    expect(vi.mocked(actions.endSession).mock.lastCall![1]).toMatchObject({ until: START });
  });

  it("asks someone who went away with the dialog open", async () => {
    await begin();
    await jump(10 * MINUTE);
    press("End session");
    expect(screen.queryByRole("radio")).toBeNull();
    await jump(60 * MINUTE);
    press("End session");
    await pass(0);
    expect(actions.endSession).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("You were away for a while");
    expect(screen.getByRole("radio", { name: /^Until (?!now).*Saves 10 min/ })).toHaveProperty("checked", true);
    press("End session");
    await pass(0);
    expect(actions.endSession).toHaveBeenCalledOnce();
  });

  it("says that the server can't be reached, loses nothing typed, and stops saying it", async () => {
    await begin();
    fireEvent.click(screen.getByRole("button", { name: "End session" }));
    fireEvent.change(screen.getByLabelText("Where I stopped"), { target: { value: "Question 4" } });
    press("Keep going");

    vi.mocked(actions.reportActivity).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await jump(6 * MINUTE);
    fireEvent.keyDown(document.body, { key: "a" });
    await pass(0);
    expect(screen.getByRole("alert").textContent).toContain("can't reach the server");
    expect(screen.getByRole("timer").textContent).toBe("06:00");

    vi.mocked(actions.reportActivity).mockResolvedValueOnce("signed-out");
    await jump(MINUTE);
    fireEvent.keyDown(document.body, { key: "a" });
    await pass(0);
    expect(screen.getByRole("alert").textContent).toContain("You're signed out");

    await jump(MINUTE);
    fireEvent.keyDown(document.body, { key: "a" });
    await pass(0);
    expect(screen.queryByRole("alert")).toBeNull();
    press("End session");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Where I stopped").value).toBe("Question 4");
  });

  it("still asks after eleven hours away from a session that is older than twelve", async () => {
    await begin();
    for (let minute = 0; minute < 120; minute += 10) {
      await jump(10 * MINUTE);
      fireEvent.wheel(document.body);
      await pass(0);
    }
    await jump(11 * 60 * MINUTE);
    press("End session");
    expect(screen.getByRole("radio", { name: /^Until (?!now).*Saves 2 h/ })).toHaveProperty("checked", true);
    expect(screen.getByRole("radio", { name: /^Until now.*Saves 13 h/ })).toBeDefined();
  });
});

describe("the start page", () => {
  const start = (loadedAt: number, stoppingPointNote: string | null) => (
    <FocusScreen
      lengths={LENGTHS}
      timeZone="UTC"
      initialSession={null}
      initialNote={stoppingPointNote === null ? null : { stoppingPointNote, nextActionNote: null }}
      loadedAt={loadedAt}
      taskOptions={[]}
      noteOptions={[]}
      time="evening"
      week={[]}
    />
  );

  it("says why there is no room for another session", async () => {
    vi.mocked(actions.startSession).mockResolvedValue({ refusal: "You have reached the limit." });
    render(start(1, null));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Start focusing" })));
    expect(screen.getByRole("alert").textContent).toBe("You have reached the limit.");
  });

  it("drops the last note once its session was deleted from the history", () => {
    const { rerender } = render(start(1, "Page 4"));
    rerender(start(2, null));
    expect(screen.queryByText("Page 4")).toBeNull();
  });
});
