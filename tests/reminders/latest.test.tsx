// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { RemindersPanel } from "@/app/(app)/(home)/reminders-panel";
import { CalendarScreen } from "@/app/(app)/calendar/calendar-screen";
import { ReminderScreen } from "@/app/(app)/reminders/reminder-screen";
import type { Reminder } from "@/db/queries/own-reminders";
import { monthGrid } from "@/lib/calendar/month";
import { NO_REPEAT } from "@/lib/calendar/repeat";
import { forgetReminders, shareReminders, type LoadedReminders } from "@/lib/reminders/latest";
import { placeReminders } from "@/lib/reminders/place";

// Nothing is pressed here. They only must not reach for a server.
vi.mock("@/app/(app)/reminders/actions", () => ({}));
vi.mock("@/app/(app)/calendar/actions", () => ({}));
vi.mock("@/app/(app)/tasks/actions", () => ({}));
vi.mock("@/app/(app)/tasks/plan-actions", () => ({}));
vi.mock("@/components/shell/app-page", () => ({
  AppPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push() {} }),
  useSearchParams: () => new URLSearchParams(),
}));

const TODAY = "2027-01-14";
const nine = new Date(`${TODAY}T09:00Z`);
const daily: Reminder = {
  id: "r",
  title: "Take a break",
  startsAt: new Date("2027-01-04T09:00Z"),
  timezone: "UTC",
  isAllDay: false,
  rrule: "FREQ=DAILY",
  rruleUntilAt: null,
  repeat: { ...NO_REPEAT, kind: "daily" },
  byEmail: false,
  due: null,
  // All that a page knows that was loaded a week ago.
  upcoming: [],
  version: "",
};
const loaded: LoadedReminders = { reminders: [daily], loadedAt: new Date("2027-01-06T12:00Z") };
const place = { loaded, today: TODAY, timeZone: "UTC" };
const month = monthGrid(TODAY);

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  act(forgetReminders);
  vi.useRealTimers();
});

it.each([
  ["Home", <RemindersPanel key="home" {...place} max={5} />],
  ["Reminders", <ReminderScreen key="reminders" {...place} />],
  [
    "Calendar",
    <CalendarScreen
      key="calendar"
      {...place}
      days={month.days}
      reminderEntries={placeReminders([daily], month, "UTC")}
      events={[]}
      entries={[]}
      tasks={[]}
      tags={[]}
      calendars={[]}
      isCut={false}
      pastDueCount={0}
      upcoming={[]}
    />,
  ],
])("%s shows as due what an open tab has loaded again since", (_, page) => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T10:00Z`) });
  render(page);
  expect(screen.queryByRole("button", { name: "Done: Take a break" })).toBeNull();
  act(() => shareReminders({ reminders: [{ ...daily, due: nine }], loadedAt: new Date() }));
  expect(screen.getByRole("button", { name: "Done: Take a break" })).toBeTruthy();
});
