// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/tasks/plan-actions";
import { PlanDialog } from "@/app/(app)/tasks/plan-dialog";
import type { PlannedWork } from "@/lib/calendar/planned";

// The actions have their own tests against the database. Here only the form is under test.
vi.mock("@/app/(app)/tasks/plan-actions", () => ({ savePlanAction: vi.fn(), deletePlanAction: vi.fn() }));

const mocked = vi.mocked(actions);
const ok = { ok: true, data: undefined } as const;
const saved: PlannedWork = {
  id: "plan-1",
  startsAt: new Date("2027-03-10T19:00:00Z"),
  endsAt: new Date("2027-03-10T20:30:00Z"),
};
const onSaved = vi.fn();
const onClose = vi.fn();

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(cleanup);

function show(planned: PlannedWork | null) {
  render(
    <PlanDialog
      target={{ taskId: "essay", title: "Essay", planned }}
      day="2027-03-12"
      timeZone="America/New_York"
      onClose={onClose}
      onSaved={onSaved}
      returnFocus={() => {}}
    />,
  );
  return userEvent.setup();
}
const time = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Start time" });

it("plans an hour for the task", async () => {
  const user = show(null);
  mocked.savePlanAction.mockResolvedValue(ok);
  await user.clear(time());
  await user.type(time(), "2:30pm");
  await user.click(screen.getByRole("button", { name: "Plan time" }));

  await waitFor(() => expect(onSaved).toHaveBeenCalledWith("2027-03-12"));
  expect(mocked.savePlanAction).toHaveBeenCalledWith(
    { taskId: "essay" },
    { day: "2027-03-12", time: "14:30", minutes: 60, timeZone: "America/New_York" },
  );
});

it("changes the time that was planned", async () => {
  const user = show(saved);
  mocked.savePlanAction.mockResolvedValue(ok);
  expect(time().value).toBe("2:00 PM");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith("2027-03-10"));
  expect(mocked.savePlanAction).toHaveBeenCalledWith(
    { plannedId: "plan-1" },
    { day: "2027-03-10", time: "14:00", minutes: 90, timeZone: "America/New_York" },
  );
});

it("removes it", async () => {
  const user = show(saved);
  mocked.deletePlanAction.mockResolvedValue(ok);
  await user.click(screen.getByRole("button", { name: "Remove" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(null));
  expect(mocked.deletePlanAction).toHaveBeenCalledWith("plan-1");
});

it("points at a time that can't be read, without asking the server", async () => {
  const user = show(null);
  await user.clear(time());
  await user.click(screen.getByRole("button", { name: "Plan time" }));
  expect(screen.getByRole("alert").textContent).toBe("Enter a time.");
  expect(document.activeElement).toBe(time());
  expect(mocked.savePlanAction).not.toHaveBeenCalled();
});

it("keeps what was typed when the server can't be reached", async () => {
  const user = show(null);
  mocked.savePlanAction.mockRejectedValue(new TypeError("Failed to fetch"));
  await user.clear(time());
  await user.type(time(), "4:45 PM");
  await user.click(screen.getByRole("button", { name: "Plan time" }));

  expect((await screen.findByRole("alert")).textContent).toMatch(/connection/);
  expect(time().value).toBe("4:45 PM");
  expect(onSaved).not.toHaveBeenCalled();
  // Closing asks first, because the time isn't saved.
  await user.keyboard("{Escape}");
  expect(await screen.findByText("Discard your changes?")).toBeDefined();
  expect(onClose).not.toHaveBeenCalled();
});

it("gives the focus back to the button when saving failed", async () => {
  const user = show(null);
  mocked.savePlanAction.mockResolvedValue({ ok: false, error: "Try again." });
  const button = screen.getByRole("button", { name: "Plan time" });
  button.focus();
  await user.keyboard("{Enter}");
  await screen.findByRole("alert");
  await waitFor(() => expect(document.activeElement).toBe(button));
});

it("tells the student about a failure after they left the page", async () => {
  const error = vi.spyOn(toast, "error");
  const user = show(null);
  const answer = Promise.withResolvers<{ ok: false; error: string }>();
  mocked.savePlanAction.mockReturnValue(answer.promise);
  await user.click(screen.getByRole("button", { name: "Plan time" }));
  cleanup();
  answer.resolve({ ok: false, error: "Try again." });
  await waitFor(() => expect(error).toHaveBeenCalledWith("Not saved: planned time for “Essay”. Try again."));
});
