// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/focus/actions";
import { FocusScreen } from "@/app/(app)/focus/focus-screen";
import type { ActiveFocusSession } from "@/db/queries/focus";

vi.mock("@/app/(app)/focus/actions", () => ({
  startSession: vi.fn(),
  completePhase: vi.fn(),
  saveScratchpad: vi.fn(),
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
  actualWorkSeconds: 0,
  actualBreakSeconds: 0,
  scratchpadMd: "",
};

/** Next.js shows and hides a page this way when the student goes to another one and back. */
const page = (mode: "visible" | "hidden") => (
  <Activity mode={mode}>
    <FocusScreen initialSession={null} initialNote={null} taskOptions={[]} />
  </Activity>
);

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ now: START });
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
