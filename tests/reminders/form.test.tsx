// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/reminders/actions";
import { ReminderForm } from "@/app/(app)/reminders/reminder-form";
import type { Reminder } from "@/db/queries/own-reminders";
import { NO_REPEAT } from "@/lib/calendar/repeat";

// The actions have their own tests against the database. Here only the form is under test.
vi.mock("@/app/(app)/reminders/actions", () => ({
  createReminderAction: vi.fn(),
  updateReminderAction: vi.fn(),
}));

const onSaved = vi.fn();
const NEW_YORK = "America/New_York";
function show(reminder: Reminder | null = null) {
  render(<ReminderForm reminder={reminder} timeZone={NEW_YORK} onDirty={() => {}} onSaved={onSaved} />);
  return userEvent.setup();
}
const field = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const setNow = (now: string) => vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
});
beforeEach(() => {
  vi.resetAllMocks();
  setNow("2027-01-20T20:10Z");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("starts at the next full hour and saves what was typed", async () => {
  vi.mocked(actions.createReminderAction).mockResolvedValue({ ok: true, data: undefined });
  const user = show();
  expect(field("Time").value).toBe("4:00 PM");
  await user.type(field("Remind me to"), "Call home");
  await user.clear(field("Time"));
  await user.type(field("Time"), "21:30");
  await press("Add reminder");
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(actions.createReminderAction).toHaveBeenCalledWith({
    title: "Call home",
    day: "2027-01-20",
    time: "21:30",
    repeat: NO_REPEAT,
    timeZone: NEW_YORK,
    byEmail: true,
  });
});

it("starts tomorrow when today has no full hour left", () => {
  setNow("2027-01-21T04:30Z");
  show();
  expect(field("Time").value).toBe("9:00 AM");
  expect(screen.getByRole("button", { name: /^Day/ }).textContent).toContain("Jan 21");
});

it("keeps the form and says so when the server can't be reached", async () => {
  vi.mocked(actions.createReminderAction).mockRejectedValue(new Error("Failed to fetch"));
  const user = show();
  await user.type(field("Remind me to"), "Call home");
  await press("Add reminder");
  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
  expect(field("Remind me to").value).toBe("Call home");
  expect(onSaved).not.toHaveBeenCalled();
});

it("points at the field that is wrong", async () => {
  vi.mocked(actions.createReminderAction).mockResolvedValue({ ok: false, field: "time", error: "This time is already over." });
  const user = show();
  await user.clear(field("Time"));
  await user.type(field("Time"), "later");
  await press("Add reminder");
  expect(actions.createReminderAction).not.toHaveBeenCalled();
  await user.clear(field("Time"));
  await user.type(field("Time"), "9 AM");
  await press("Add reminder");
  expect((await screen.findByRole("alert")).textContent).toBe("This time is already over.");
  await waitFor(() => expect(document.activeElement).toBe(field("Time")));
});

it("edits a reminder on the clock where it was added", async () => {
  vi.mocked(actions.updateReminderAction).mockResolvedValue({ ok: true, data: undefined });
  show({
    id: "an-id",
    title: "Call home",
    startsAt: new Date("2027-01-04T08:00Z"),
    timezone: "Europe/Berlin",
    repeat: { kind: "weekly", days: ["MO"], until: "" },
    byEmail: false,
    due: null,
    upcoming: [],
    version: "v1",
  });
  expect(field("Time").value).toBe("9:00 AM");
  expect(screen.getByText(/^Times are in Europe\/Berlin/)).toBeTruthy();
  await press("Save");
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(actions.updateReminderAction).toHaveBeenCalledWith(
    "an-id",
    expect.objectContaining({ day: "2027-01-04", time: "09:00", timeZone: "Europe/Berlin" }),
    "v1",
  );
});
