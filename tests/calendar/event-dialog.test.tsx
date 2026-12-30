// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/calendar/actions";
import { EventDialog } from "@/app/(app)/calendar/event-dialog";

// The actions have their own tests against the database. Here only the form is under test.
vi.mock("@/app/(app)/calendar/actions", () => ({
  createEventAction: vi.fn(),
  loadEventAction: vi.fn(),
  updateEventAction: vi.fn(),
}));

const onSaved = vi.fn();
const onClose = vi.fn();
function show(eventId: string | null = null) {
  render(
    <EventDialog eventId={eventId} day="2027-01-20" timeZone="America/New_York" onClose={onClose} onSaved={onSaved} returnFocus={() => {}} />,
  );
  return userEvent.setup();
}
const field = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
});
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it("saves what was typed, with the end moved along with the start", async () => {
  vi.mocked(actions.createEventAction).mockResolvedValue({ ok: true, data: undefined });
  const user = show();
  await user.type(field("Title"), "Lab");
  expect(field("Start time").value).toBe("9:00 AM");
  await user.clear(field("Start time"));
  await user.type(field("Start time"), "13:30");
  await user.tab();
  expect(field("End time").value).toBe("2:30 PM");
  await user.click(screen.getByRole("button", { name: "Add event" }));

  await waitFor(() => expect(onSaved).toHaveBeenCalledWith("2027-01-20"));
  expect(actions.createEventAction).toHaveBeenCalledWith(
    expect.objectContaining({
      title: "Lab",
      isAllDay: false,
      startTime: "13:30",
      endDay: "2027-01-20",
      endTime: "14:30",
      timeZone: "America/New_York",
    }),
  );
});

it("keeps the form and says so when the server can't be reached", async () => {
  vi.mocked(actions.createEventAction).mockRejectedValue(new Error("Failed to fetch"));
  const user = show();
  await user.type(field("Title"), "Lab");
  await user.type(screen.getByRole("textbox", { name: "Description" }), "Bring goggles");
  await user.click(screen.getByRole("button", { name: "Add event" }));

  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
  expect(field("Title").value).toBe("Lab");
  expect(field("Description").value).toBe("Bring goggles");
  expect(onSaved).not.toHaveBeenCalled();
});

it("points at a time it can't read, without asking the server", async () => {
  const user = show();
  await user.type(field("Title"), "Lab");
  await user.clear(field("End time"));
  await user.click(screen.getByRole("button", { name: "Add event" }));

  expect(field("End time").getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(field("End time"));
  expect(actions.createEventAction).not.toHaveBeenCalled();
});

it("says when the event can't be loaded", async () => {
  vi.mocked(actions.loadEventAction).mockRejectedValue(new Error("Failed to fetch"));
  show("an-id");
  expect((await screen.findByRole("alert")).textContent).toContain("couldn't load");
});

it("asks before it throws away what was typed", async () => {
  const user = show();
  await user.type(field("Title"), "Lab");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("alertdialog", { name: "Discard your changes?" })).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});
