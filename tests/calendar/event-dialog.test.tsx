// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/calendar/actions";
import type { OwnEvent } from "@/db/queries/own-events";
import { EventDialog, type EditedEvent } from "@/app/(app)/calendar/event-dialog";

// The actions have their own tests against the database. Here only the form is under test.
vi.mock("@/app/(app)/calendar/actions", () => ({
  createEventAction: vi.fn(),
  loadEventAction: vi.fn(),
  updateEventAction: vi.fn(),
}));

const onSaved = vi.fn();
const onClose = vi.fn();
function show(edited: Partial<EditedEvent> | null = null) {
  render(
    <EventDialog
      edited={edited && { itemKey: "k", eventId: "an-id", occurrence: "", firstDay: "2027-01-20", seriesId: null, ...edited }}
      day="2027-01-20" timeZone="America/New_York" onClose={onClose} onSaved={onSaved} returnFocus={() => {}} />,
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
  show({});
  expect((await screen.findByRole("alert")).textContent).toContain("couldn't load");
});

it("asks before it throws away what was typed", async () => {
  const user = show();
  await user.type(field("Title"), "Lab");
  await user.keyboard("{Escape}");
  expect(screen.getByRole("alertdialog", { name: "Discard your changes?" })).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});

const lecture: OwnEvent = {
  id: "series",
  title: "Lecture",
  description: null,
  url: null,
  timing: {
    isAllDay: false,
    startDate: null,
    endDate: null,
    startsAt: new Date("2027-01-04T17:00:00Z"),
    endsAt: new Date("2027-01-04T18:00:00Z"),
    timezone: "America/Los_Angeles",
  },
  repeat: { kind: "weekly", days: ["MO", "WE"], until: "2027-05-01" },
  changedDates: 2,
  version: "v1",
};
const inSeries = { eventId: "series", occurrence: "2027-01-20T17:00:00.000Z", seriesId: "series" };

it("sends how a new event repeats, always with the weekday it starts on", async () => {
  vi.mocked(actions.createEventAction).mockResolvedValue({ ok: true, data: undefined });
  const user = show();
  await user.type(field("Title"), "Lab");
  await user.click(screen.getByRole("combobox", { name: "Repeats" }));
  await user.click(screen.getByRole("option", { name: "Every two weeks" }));
  // January 20, 2027 is a Wednesday.
  const wednesday = screen.getByRole("button", { name: /, Wednesday/ });
  expect(wednesday.getAttribute("aria-pressed")).toBe("true");
  await user.click(wednesday);
  expect(wednesday.getAttribute("aria-pressed")).toBe("true");
  await user.click(screen.getByRole("button", { name: "Fr, Friday" }));
  await user.click(screen.getByRole("button", { name: "Add event" }));
  expect(actions.createEventAction).toHaveBeenCalledWith(
    expect.objectContaining({ repeat: { kind: "biweekly", days: ["FR"], until: "" } }),
  );
});

it("asks whether one date or the whole series is meant, and changes only that date", async () => {
  vi.mocked(actions.loadEventAction).mockResolvedValue({
    ok: true,
    data: { ...lecture, repeat: null, changedDates: 0 },
  });
  vi.mocked(actions.updateEventAction).mockResolvedValue({ ok: true, data: undefined });
  const user = show(inSeries);
  expect(actions.loadEventAction).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Only Wednesday, January 20" }));
  expect(actions.loadEventAction).toHaveBeenCalledWith("series", inSeries.occurrence);

  await screen.findByRole("textbox", { name: "Title" });
  expect(screen.queryByRole("combobox", { name: "Repeats" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(actions.updateEventAction).toHaveBeenCalledWith("series", expect.anything(), "v1", inSeries.occurrence);
});

it("edits the whole series on its own clock, and stays on the day that was open", async () => {
  vi.mocked(actions.loadEventAction).mockResolvedValue({ ok: true, data: lecture });
  vi.mocked(actions.updateEventAction).mockResolvedValue({ ok: true, data: undefined });
  const user = show(inSeries);
  await user.click(screen.getByRole("button", { name: "All dates" }));
  await screen.findByRole("textbox", { name: "Title" });
  // Noon in New York, where the student is now.
  expect(field("Start time").value).toBe("9:00 AM");
  expect(screen.getByText(/Times are in America\/Los Angeles/)).toBeDefined();
  expect(screen.getByText(/2 dates were changed/)).toBeDefined();
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(actions.updateEventAction).toHaveBeenCalledWith(
    "series",
    expect.objectContaining({ timeZone: "America/Los_Angeles", repeat: lecture.repeat }),
    "v1",
    null,
  );
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith("2027-01-20"));
});

it("goes to the day on which the student sees a date of a series in another timezone", async () => {
  // 11 PM in Los Angeles is the next day in New York.
  const late: OwnEvent["timing"] = { isAllDay: false, startDate: null, endDate: null, timezone: "America/Los_Angeles", startsAt: new Date("2027-01-05T07:00:00Z"), endsAt: new Date("2027-01-05T08:00:00Z") };
  vi.mocked(actions.loadEventAction).mockResolvedValue({
    ok: true,
    data: { ...lecture, timing: late, repeat: null, changedDates: 0 },
  });
  vi.mocked(actions.updateEventAction).mockResolvedValue({ ok: true, data: undefined });
  const user = show({ ...inSeries, firstDay: "2027-01-19" });
  // Not the day that is open, which can be the one after midnight.
  await user.click(screen.getByRole("button", { name: "Only Tuesday, January 19" }));
  await screen.findByRole("textbox", { name: "Title" });
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith("2027-01-05"));
});

it("tells the student about a failure after they left the page", async () => {
  const error = vi.spyOn(toast, "error");
  const answer = Promise.withResolvers<{ ok: false; error: string }>();
  vi.mocked(actions.createEventAction).mockReturnValue(answer.promise);
  const user = show();
  await user.type(field("Title"), "Lab");
  await user.click(screen.getByRole("button", { name: "Add event" }));
  cleanup();
  answer.resolve({ ok: false, error: "Try again." });
  await waitFor(() => expect(error).toHaveBeenCalledWith("Not saved: Lab. Try again."));
});
