// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { MoodCalendar, TYPING_PAUSE_MS } from "@/components/journal/mood-calendar";
import type { JournalListItem } from "@/db/queries/journal";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const entry = (entryNumber: number, entryDate: string): JournalListItem => ({
  id: String(entryNumber), entryNumber, entryDate, entryType: "freeform", moodLevel: null, wordCount: 1, excerpt: "Text",
});
const field = () => screen.getByLabelText("Find a date");
const status = () => screen.getByRole("status").textContent;
/** One key, and the date that the field then holds. */
function press(date: string) {
  fireEvent.keyDown(field(), { key: "1" });
  fireEvent.change(field(), { target: { value: date } });
}

beforeEach(() => {
  vi.useFakeTimers();
  render(<MoodCalendar entries={[entry(2, "2026-11-12"), entry(1, "2026-10-31")]} />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("looks up a typed date after a pause, and not the dates on the way to it", () => {
  press("2026-11-01");
  act(() => vi.advanceTimersByTime(TYPING_PAUSE_MS - 1));
  expect(status()).toBe("");
  press("2026-11-12");
  act(() => vi.advanceTimersByTime(TYPING_PAUSE_MS - 1));
  expect(status()).toBe("");
  act(() => vi.advanceTimersByTime(1));
  expect(status()).toBe("1 entry on Nov 12, 2026");

  // The old result never stands beside the next date.
  press("2026-11-01");
  expect(status()).toBe("");
});

it("looks up a picked date at once, and a typed one on Enter or when the field is left", () => {
  fireEvent.change(field(), { target: { value: "2026-10-31" } });
  expect(status()).toBe("1 entry on Oct 31, 2026");
  press("2026-11-12");
  fireEvent.keyDown(field(), { key: "Enter" });
  expect(status()).toBe("1 entry on Nov 12, 2026");
  press("2026-10-31");
  fireEvent.blur(field());
  expect(status()).toBe("1 entry on Oct 31, 2026");
});
