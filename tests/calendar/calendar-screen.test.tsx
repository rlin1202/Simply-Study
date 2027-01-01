// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/calendar/actions";
import { CalendarScreen } from "@/app/(app)/calendar/calendar-screen";
import type { CalendarEvent } from "@/app/(app)/calendar/day-agenda";
import * as reminderActions from "@/app/(app)/reminders/actions";
import * as taskActions from "@/app/(app)/tasks/actions";
import type { Reminder } from "@/db/queries/own-reminders";
import { monthGrid, type EventEntry } from "@/lib/calendar/month";
import { NO_REPEAT } from "@/lib/calendar/repeat";
import { placeReminders } from "@/lib/reminders/place";

// The actions have their own tests against the database. Here only the screen is under test.
vi.mock("@/app/(app)/calendar/actions", () => ({
  createTaskFromEventAction: vi.fn(),
  deleteEventAction: vi.fn(),
  setCalendarVisibleAction: vi.fn(),
  deleteCalendarAction: vi.fn(),
  editCalendarAction: vi.fn(),
}));
vi.mock("@/app/(app)/reminders/actions", () => ({
  createReminderAction: vi.fn(),
  deleteReminderAction: vi.fn(),
  finishReminderAction: vi.fn(),
  unfinishReminderAction: vi.fn(),
  updateReminderAction: vi.fn(),
}));
vi.mock("@/app/(app)/tasks/actions", () => ({ createTaskAction: vi.fn(), unarchiveTaskAction: vi.fn() }));
// The page frame has the navigation, which needs a running Next.js router.
vi.mock("@/components/shell/app-page", () => ({
  AppPage: ({ children, action }: { children: React.ReactNode; action: React.ReactNode }) => (
    <main>
      {action}
      {children}
    </main>
  ),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), search: "" }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(router.search),
}));

const ok = { ok: true, data: undefined } as const;
const event = (id: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  title: id,
  description: null,
  url: null,
  repeats: false,
  calendarName: "Canvas",
  colorToken: "info",
  seriesId: null,
  isOwn: false,
  linkedTask: null,
  ...extra,
});
const entry = (eventId: string, day = "2025-03-14"): EventEntry => ({
  eventId,
  key: `${eventId}/${day}`,
  occurrence: "",
  firstDay: day,
  lastDay: day,
  startsAt: null,
  endsAt: null,
});

const NO_REMINDERS = { reminders: [], loadedAt: new Date(0) };

function show(events: CalendarEvent[] = [], extra: Partial<React.ComponentProps<typeof CalendarScreen>> = {}) {
  render(
    <CalendarScreen
      days={monthGrid("2025-03-14").days}
      today="2025-03-10"
      timeZone="America/New_York"
      events={events}
      entries={events.map(({ id }) => entry(id))}
      tasks={[]}
      tags={[]}
      loaded={NO_REMINDERS}
      reminderEntries={[]}
      calendars={[]}
      isCut={false} pastDueCount={0}
      upcoming={[]}
      {...extra}
    />,
  );
  return userEvent.setup();
}
const day = (name: RegExp) => screen.getByRole("gridcell", { name });
const agenda = () => within(screen.getByRole("region", { name: "Friday, March 14" }));

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
beforeEach(() => {
  vi.resetAllMocks();
  router.search = "date=2025-03-14";
});
afterEach(cleanup);

describe("the month grid", () => {
  it("shows two items a day and counts the rest", () => {
    show([event("A"), event("B"), event("C"), event("D")]);
    const cell = day(/Friday, March 14, 4 items/);
    expect(within(cell).queryAllByText(/^[A-D]$/)).toHaveLength(2);
    expect(cell.textContent).toContain("+2 more");
  });

  it("shows what is still open before what is done", () => {
    const on14 = { dueDate: "2025-03-14", dueAt: null };
    show([], {
      tasks: [
        { id: "a", title: "Reading", status: "done", ...on14 },
        { id: "b", title: "Worksheet", status: "done", ...on14 },
        { id: "c", title: "Lab report", status: "todo", ...on14 },
      ],
    });
    const cell = day(/Friday, March 14, 3 items/);
    expect(within(cell).getByText("Lab report")).toBeDefined();
    expect(within(cell).queryByText("Worksheet")).toBeNull();
  });

  it("has one Tab stop, on the selected day", () => {
    show();
    const stops = screen.getAllByRole("gridcell").filter((cell) => cell.tabIndex === 0);
    expect(stops).toEqual([day(/March 14/)]);
    expect(day(/March 14/).getAttribute("aria-selected")).toBe("true");
    expect(day(/March 10/).getAttribute("aria-current")).toBe("date");
  });

  it("moves within the month without asking the server, and loads another month", async () => {
    const replace = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
    const user = show();
    day(/March 14/).focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(day(/March 15/));
    expect(replace).toHaveBeenLastCalledWith(null, "", "/calendar?date=2025-03-15");
    expect(router.push).not.toHaveBeenCalled();

    await user.keyboard("{PageDown}");
    expect(router.push).toHaveBeenLastCalledWith("/calendar?date=2025-04-15", { scroll: false });
    replace.mockRestore();
  });

  it("focuses the day in the new month, also when the address changes before the month is here", async () => {
    const screenOf = (month: string) => (
      <CalendarScreen days={monthGrid(month).days} today="2025-03-10" timeZone="America/New_York" events={[]} entries={[]} tasks={[]} tags={[]} loaded={NO_REMINDERS} reminderEntries={[]} calendars={[]} isCut={false} pastDueCount={0} upcoming={[]} />
    );
    const { rerender } = render(screenOf("2025-03-14"));
    day(/March 14/).focus();
    await userEvent.keyboard("{PageDown}");
    router.search = "date=2025-04-14";
    rerender(screenOf("2025-03-14"));
    rerender(screenOf("2025-04-14"));
    expect(document.activeElement).toBe(day(/April 14/));
  });

  it.each(["", "date=2025-13-99", "date=2024-01-01"])("falls back to today for ?%s", (search) => {
    router.search = search;
    show();
    expect(day(/March 10/).getAttribute("aria-selected")).toBe("true");
  });
});

describe("the agenda", () => {
  it("shows a task with its status and time", () => {
    show([], {
      tasks: [
        { id: "t", title: "Essay", status: "done", dueDate: null, dueAt: new Date("2025-03-15T03:59:00Z") },
      ],
    });
    expect(agenda().getByText("Due 11:59 PM")).toBeDefined();
    expect(agenda().getByText("Task · Complete")).toBeDefined();
    expect(agenda().getByRole("link", { name: "Open task: Essay" }).getAttribute("href")).toBe("/tasks?task=t");
  });

  it("says that an open task is past due, and that an event is over", () => {
    show([event("Lecture")], {
      tasks: [
        { id: "a", title: "Essay", status: "todo", dueDate: "2025-03-14", dueAt: null },
        { id: "b", title: "Quiz", status: "in_progress", dueDate: null, dueAt: new Date("2025-03-14T13:00:00Z") },
        { id: "c", title: "Books", status: "done", dueDate: "2025-03-14", dueAt: null },
      ],
    });
    const row = (title: string) => agenda().getByRole("heading", { name: title }).closest("li")?.textContent;
    expect(row("Essay")).toContain("Past due");
    expect(row("Quiz")).toContain("Past due · 9:00 AM");
    expect(row("Books")).not.toContain("Past due");
    expect(row("Lecture")).toContain("All day · Over");
    expect(row("Lecture")).not.toContain("Past due");
    expect(day(/Friday, March 14, 4 items, 2 past due/)).toBeDefined();
  });

  it("calls nothing past due or over before its time", () => {
    // The screen asks for the time itself, so these are far ahead of any clock.
    router.search = "date=2999-03-14";
    show([event("Lecture")], {
      days: monthGrid("2999-03-14").days,
      entries: [entry("Lecture", "2999-03-14")],
      tasks: [{ id: "a", title: "Essay", status: "todo", dueDate: "2999-03-14", dueAt: null }],
    });
    expect(screen.getByText("Due this day")).toBeDefined();
    expect(screen.queryByText(/Past due|Over/)).toBeNull();
    expect(day(/March 14, 2 items$/)).toBeDefined();
  });

  it("adds an event to the tasks, and says why if that fails", async () => {
    vi.mocked(actions.createTaskFromEventAction).mockResolvedValue({ ok: false, error: "It is gone." });
    const user = show([event("Essay")]);
    await user.click(agenda().getByRole("button", { name: "Add to tasks: Essay" }));
    expect(actions.createTaskFromEventAction).toHaveBeenCalledExactlyOnceWith("Essay");
    // In the list, because the top of the page can be out of sight.
    expect((await agenda().findByRole("alert")).textContent).toContain("It is gone.");
    expect(document.activeElement).toBe(agenda().getByRole("button", { name: "Add to tasks: Essay" }));
  });

  it("adds one date of a repeating event, and says that it is only that one", async () => {
    const success = vi.spyOn(toast, "success");
    vi.mocked(actions.createTaskFromEventAction).mockResolvedValue(ok);
    const user = show([event("Lecture", { repeats: true, seriesId: "Lecture" })], {
      entries: [{ ...entry("Lecture"), occurrence: "2025-03-14" }],
    });
    await user.click(agenda().getByRole("button", { name: "Add to tasks: Lecture" }));
    expect(actions.createTaskFromEventAction).toHaveBeenCalledExactlyOnceWith("Lecture", "2025-03-14");
    expect(success).toHaveBeenCalledExactlyOnceWith("This date was added to your tasks");
  });

  it("shows only the date that was pressed as busy, of two on one day", async () => {
    const answer = Promise.withResolvers<typeof ok>();
    vi.mocked(actions.createTaskFromEventAction).mockReturnValue(answer.promise);
    const date = (day: string) => ({ ...entry("Trip", day), lastDay: "2025-03-14", occurrence: day });
    const user = show([event("Trip", { repeats: true, seriesId: "Trip" })], { entries: [date("2025-03-13"), date("2025-03-14")] });
    const buttons = agenda().getAllByRole("button", { name: "Add to tasks: Trip" });
    await user.click(buttons[1]);
    expect(buttons.map((button) => button.getAttribute("aria-busy"))).toEqual(["false", "true"]);
    answer.resolve(ok);
    await waitFor(() => expect(buttons[1].getAttribute("aria-busy")).toBe("false"));
  });

  it("offers what fits the linked task", async () => {
    vi.mocked(taskActions.unarchiveTaskAction).mockResolvedValue(ok);
    const user = show([
      event("Lecture", { repeats: true, seriesId: "Lecture" }),
      event("Quiz", { linkedTask: { id: "quiz-task", isArchived: true } }),
      event("Lab", { linkedTask: { id: "lab-task", isArchived: false } }),
    ], {
      entries: [
        // A series has a task for each of its dates, so it comes with the date.
        { ...entry("Lecture"), occurrence: "2025-03-14", linkedTask: { id: "lecture-task", isArchived: false } },
        entry("Quiz"),
        entry("Lab"),
      ],
    });
    expect(agenda().getByRole("link", { name: "In your tasks: Lecture" }).getAttribute("href")).toContain("lecture-task");
    expect(screen.queryByRole("button", { name: /^Add to tasks/ })).toBeNull();
    expect(agenda().getByText("Repeats")).toBeDefined();
    expect(agenda().getByRole("link", { name: "In your tasks: Lab" })).toBeDefined();
    await user.click(agenda().getByRole("button", { name: "Restore task: Quiz" }));
    expect(taskActions.unarchiveTaskAction).toHaveBeenCalledExactlyOnceWith("quiz-task");
  });

  it("asks before it deletes an event", async () => {
    vi.mocked(actions.deleteEventAction).mockResolvedValue(ok);
    const user = show([event("Lecture")]);
    const remove = agenda().getByRole("button", { name: "Delete Lecture" });

    await user.click(remove);
    expect(screen.getByRole("alertdialog").textContent).toContain("“Lecture” will be removed");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(actions.deleteEventAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(remove));

    await user.click(remove);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(actions.deleteEventAction).toHaveBeenCalledExactlyOnceWith("Lecture");
  });
});

describe("deleting a repeating event", () => {
  const KEY = "2025-03-14";
  const series = event("Lecture", { repeats: true, seriesId: "Lecture" });
  const ask = async () => {
    vi.mocked(actions.deleteEventAction).mockResolvedValue(ok);
    const user = show([series], { entries: [{ ...entry("Lecture"), occurrence: KEY }] });
    await user.click(agenda().getByRole("button", { name: "Delete Lecture" }));
    return user;
  };

  it("can take away one date", async () => {
    await (await ask()).click(screen.getByRole("button", { name: "Delete this date" }));
    expect(actions.deleteEventAction).toHaveBeenCalledExactlyOnceWith("Lecture", KEY);
  });

  it("can take away all of them", async () => {
    await (await ask()).click(screen.getByRole("button", { name: "Delete all dates" }));
    expect(actions.deleteEventAction).toHaveBeenCalledExactlyOnceWith("Lecture");
  });

  it("reaches the series from a date that was changed", async () => {
    vi.mocked(actions.deleteEventAction).mockResolvedValue(ok);
    const user = show([event("Exam", { seriesId: "Lecture" })]);
    expect(agenda().getByText("Changed date of a repeating event")).toBeDefined();
    await user.click(agenda().getByRole("button", { name: "Delete Exam" }));
    await user.click(screen.getByRole("button", { name: "Delete all dates" }));
    expect(actions.deleteEventAction).toHaveBeenCalledExactlyOnceWith("Lecture");
  });
});

describe("the upcoming days", () => {
  const upcoming = (...days: string[]) =>
    days.map((day) => ({
      day,
      items: [{ key: `task/${day}`, id: day, kind: "task" as const, title: `Quiz ${day}`, when: "Due" }],
    }));
  const list = () => within(screen.getByRole("region", { name: "Upcoming" }));

  it("shows a chosen day in the calendar and moves the focus there", async () => {
    const replace = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
    const user = show([], { upcoming: upcoming("2025-03-11", "2025-03-20", "2025-04-08") });
    expect(list().getByRole("button", { name: "Tomorrow, Mar 11" })).toBeDefined();

    await user.click(list().getByRole("button", { name: "Thu, Mar 20" }));
    expect(replace).toHaveBeenLastCalledWith(null, "", "/calendar?date=2025-03-20");
    expect(document.activeElement).toBe(day(/March 20/));

    await user.click(list().getByRole("button", { name: "Tue, Apr 8" }));
    expect(router.push).toHaveBeenLastCalledWith("/calendar?date=2025-04-08", { scroll: false });
    replace.mockRestore();
  });

  it("says how many tasks are past due, and nothing when none are", () => {
    show([], { pastDueCount: 2 });
    const link = screen.getByRole("link", { name: "2 tasks past due Open tasks" });
    expect(link.getAttribute("href")).toBe("/tasks");
    cleanup();
    show([], { pastDueCount: 1 });
    expect(screen.getByRole("link", { name: "1 task past due Open tasks" })).toBeDefined();
    cleanup();
    show();
    expect(screen.queryByText(/past due/)).toBeNull();
  });

  it("starts with five days, and continues at the first new one", async () => {
    const days = Array.from({ length: 7 }, (_, i) => `2025-03-${11 + i}`);
    const user = show([], { upcoming: upcoming(...days) });
    expect(list().getAllByRole("heading", { level: 3 })).toHaveLength(5);
    await user.click(list().getByRole("button", { name: "Show 2 more days" }));
    expect(list().getAllByRole("heading", { level: 3 })).toHaveLength(7);
    expect(document.activeElement).toBe(list().getByRole("button", { name: "Sun, Mar 16" }));
    expect(list().queryByRole("button", { name: /more/ })).toBeNull();
  });

  it("counts what doesn't fit on a day, and says when nothing is coming", () => {
    const items = Array.from({ length: 6 }, (_, i) => ({
      key: `${i}`,
      id: `${i}`,
      kind: "event" as const,
      title: `Lecture ${i}`,
      when: "All day",
    }));
    show([], { upcoming: [{ day: "2025-03-10", items }] });
    expect(list().getByRole("button", { name: "Today, Mar 10" })).toBeDefined();
    expect(list().getByText("2 more")).toBeDefined();
    cleanup();
    show();
    expect(list().getByText("Nothing coming up")).toBeDefined();
  });
});

describe("the week and day views", () => {
  const lecture = {
    ...entry("Lecture"),
    startsAt: new Date("2025-03-14T13:00:00Z"),
    endsAt: new Date("2025-03-14T14:00:00Z"),
  };
  const view = (name: string) => screen.getByRole("button", { name });
  /** The day has two sections here: its column of hours, and below it the list with buttons. */
  const agendaPanel = () =>
    within(screen.getAllByRole("region", { name: /^Friday, March 14/ }).at(-1)!);
  let replace: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    replace = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
  });
  afterEach(() => replace.mockRestore());

  it("switches without asking the server, and keeps the day", async () => {
    const user = show();
    expect(view("Month").getAttribute("aria-pressed")).toBe("true");
    await user.click(view("Week"));
    expect(replace).toHaveBeenLastCalledWith(null, "", "/calendar?date=2025-03-14&view=week");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("falls back to the month for a view that doesn't exist", () => {
    router.search = "date=2025-03-14&view=year";
    show();
    expect(view("Month").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("grid")).toBeDefined();
  });

  it("moves by a week or a day, and only loads another month when it leaves this one", async () => {
    router.search = "date=2025-03-14&view=week";
    const user = show();
    await user.click(view("Next week"));
    expect(replace).toHaveBeenLastCalledWith(null, "", "/calendar?date=2025-03-21&view=week");
    cleanup();

    router.search = "date=2025-03-31&view=day";
    const other = show();
    await other.click(view("Previous day"));
    expect(replace).toHaveBeenLastCalledWith(null, "", "/calendar?date=2025-03-30&view=day");
    expect(router.push).not.toHaveBeenCalled();
    await other.click(view("Next day"));
    expect(router.push).toHaveBeenLastCalledWith("/calendar?date=2025-04-01&view=day", { scroll: false });
  });

  it("names the week, also when it is in two months", () => {
    router.search = "date=2025-03-14&view=week";
    show();
    expect(screen.getAllByText("Mar 9 to 15, 2025")).not.toHaveLength(0);
    cleanup();
    router.search = "date=2025-03-31&view=week";
    show();
    expect(screen.getAllByText("Mar 30 to Apr 5, 2025")).not.toHaveLength(0);
  });

  it("lists a day in order of time, and says what is a task, past due or over", () => {
    router.search = "date=2025-03-14&view=day";
    show([event("Lecture"), event("Holiday")], {
      entries: [lecture, entry("Holiday")],
      tasks: [
        { id: "a", title: "Essay", status: "todo", dueDate: null, dueAt: new Date("2025-03-14T12:00:00Z") },
      ],
    });
    const names = screen
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label") ?? "")
      .filter((name) => /^(Lecture|Holiday|Essay),/.test(name));
    expect(names).toEqual([
      "Holiday, All day, over",
      "Essay, task, Due 8:00 AM, past due",
      "Lecture, 9:00 AM to 10:00 AM, over",
    ]);
  });

  it("leads to what can be done about an item", async () => {
    router.search = "date=2025-03-14&view=week";
    const user = show([event("Lecture")], { entries: [lecture] });
    await user.click(screen.getByRole("button", { name: /^Lecture, 9:00 AM/ }));
    const heading = agendaPanel().getByRole("heading", { name: "Lecture" });
    expect(document.activeElement).toBe(heading);
    expect(agendaPanel().getByRole("button", { name: "Delete Lecture" })).toBeDefined();
  });
});

describe("the imported calendars", () => {
  const calendars = [
    { id: "1", name: "Biology", colorToken: "info", isVisible: true },
    { id: "2", name: "Sports", colorToken: "success", isVisible: false },
  ];

  it("shows and hides one, and puts it back when that fails", async () => {
    vi.mocked(actions.setCalendarVisibleAction).mockResolvedValue({ ok: false, error: "It is gone." });
    const user = show([], { calendars });
    const biology = screen.getByRole("checkbox", { name: "Show Biology" });
    expect(screen.getByRole("checkbox", { name: "Show Sports" }).getAttribute("aria-checked")).toBe("false");

    await user.click(biology);
    expect(actions.setCalendarVisibleAction).toHaveBeenCalledExactlyOnceWith("1", false);
    expect((await screen.findByRole("alert")).textContent).toContain("It is gone.");
    await waitFor(() => expect(biology.getAttribute("aria-checked")).toBe("true"));
  });

  it("changes the name, and keeps it when that fails", async () => {
    vi.mocked(actions.editCalendarAction).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const user = show([], { calendars });
    await user.click(screen.getByRole("button", { name: "Edit Sports" }));
    const name = screen.getByRole<HTMLInputElement>("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Swimming");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/connection/);
    expect(name.value).toBe("Swimming");
    // The message is there a moment before the first save is over, and until then "Save" does nothing.
    await waitFor(() => expect(name.readOnly).toBe(false));

    const answer = Promise.withResolvers<typeof ok>();
    vi.mocked(actions.editCalendarAction).mockReturnValue(answer.promise);
    await user.click(screen.getByRole("button", { name: "Save" }));
    // Anything typed now would be lost when the dialog closes.
    await user.type(name, " club");
    expect(name.value).toBe("Swimming");
    expect(screen.getByRole("combobox", { name: "Color" }).hasAttribute("disabled")).toBe(true);
    answer.resolve(ok);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(actions.editCalendarAction).toHaveBeenLastCalledWith("2", { name: "Swimming" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit Sports" }));
  });

  it("asks before it deletes one", async () => {
    vi.mocked(actions.deleteCalendarAction).mockResolvedValue(ok);
    const user = show([], { calendars });
    await user.click(screen.getByRole("button", { name: "Delete Sports" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("all its events");
    expect(actions.deleteCalendarAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(actions.deleteCalendarAction).toHaveBeenCalledExactlyOnceWith("2");
  });
});

describe("reminders", () => {
  const nine = new Date("2025-03-14T13:00:00Z");
  const reminder = (extra: Partial<Reminder> = {}): Reminder => ({
    id: "r",
    title: "Call home",
    startsAt: nine,
    timezone: "America/New_York",
    isAllDay: false,
    rrule: null,
    rruleUntilAt: null,
    repeat: NO_REPEAT,
    byEmail: false,
    due: nine,
    upcoming: [],
    version: "",
    ...extra,
  });
  const showReminder = (extra: Partial<Reminder> = {}, events: CalendarEvent[] = []) => {
    const reminders = [reminder(extra)];
    return show(events, {
      loaded: { reminders, loadedAt: new Date(0) },
      reminderEntries: placeReminders(reminders, monthGrid("2025-03-14"), "America/New_York"),
    });
  };

  it("gives way to events and tasks in the month, but is counted", () => {
    showReminder({ isAllDay: true }, [event("Exam"), event("Lab")]);
    const cell = day(/Friday, March 14, 3 items/);
    expect(within(cell).getByText("Exam")).toBeDefined();
    expect(within(cell).getByText("Lab")).toBeDefined();
    expect(within(cell).queryByText("Call home")).toBeNull();
    expect(cell.textContent).toContain("+1 more");
  });

  it("can be marked as done on its day, and says so when that fails", async () => {
    vi.mocked(reminderActions.finishReminderAction).mockRejectedValueOnce(new Error("Failed to fetch"));
    const user = showReminder();
    expect(agenda().getByText("9:00 AM")).toBeDefined();
    expect(agenda().getByText("Reminder · Due")).toBeDefined();
    await user.click(agenda().getByRole("button", { name: "Done: Call home" }));
    expect((await agenda().findByRole("alert")).textContent).toContain("Check your connection");
    vi.mocked(reminderActions.finishReminderAction).mockResolvedValue(ok);
    await user.click(agenda().getByRole("button", { name: "Done: Call home" }));
    await waitFor(() => expect(agenda().queryByRole("alert")).toBeNull());
    expect(reminderActions.finishReminderAction).toHaveBeenLastCalledWith("r", nine);
  });

  it("offers no Done for a time that is over", () => {
    showReminder({ due: null, isAllDay: true });
    expect(agenda().getByText("All day · Over")).toBeDefined();
    expect(agenda().queryByRole("button", { name: /^Done/ })).toBeNull();
  });

  it("deletes the whole reminder after asking", async () => {
    vi.mocked(reminderActions.deleteReminderAction).mockResolvedValue(ok);
    const repeat = { ...NO_REPEAT, kind: "daily" } as const;
    const user = showReminder({ rrule: "FREQ=DAILY", repeat });
    await user.click(agenda().getByRole("button", { name: "Delete Call home" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("on any date");
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(reminderActions.deleteReminderAction).toHaveBeenCalledWith("r"));
  });
});

describe("the New menu", () => {
  const choose = async (user: ReturnType<typeof show>, name: string) => {
    await user.click(screen.getByRole("button", { name: "New" }));
    await user.click(screen.getByRole("menuitem", { name }));
  };

  it("starts a task on the chosen day, and says where it is without one", async () => {
    vi.mocked(taskActions.createTaskAction).mockResolvedValue(ok);
    const success = vi.spyOn(toast, "success");
    const user = show();
    await choose(user, "Task");
    await user.type(screen.getByRole("textbox", { name: "Title" }), "Essay");
    await user.click(screen.getByRole("button", { name: "Remove due date" }));
    await user.click(screen.getByRole("button", { name: "Add task" }));
    await waitFor(() => expect(success).toHaveBeenCalledWith(expect.stringContaining("only on the Tasks page")));

    await choose(user, "Task");
    await user.type(screen.getByRole("textbox", { name: "Title" }), "Essay");
    await user.click(screen.getByRole("button", { name: "Add task" }));
    await waitFor(() => expect(success).toHaveBeenLastCalledWith("Task added"));
    expect(taskActions.createTaskAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Essay", dueDate: "2025-03-14", dueAt: null }),
    );
  });

  it("starts a reminder today when the chosen day is over", async () => {
    vi.mocked(reminderActions.createReminderAction).mockResolvedValue({ ok: true, data: "an-id" });
    router.search = "date=2025-03-03";
    const user = show();
    await choose(user, "Reminder");
    await user.type(screen.getByRole("textbox", { name: "Remind me to" }), "Call home");
    await user.click(screen.getByRole("button", { name: "Add reminder" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(reminderActions.createReminderAction).toHaveBeenCalledWith(
      expect.objectContaining({ day: "2025-03-10", time: "" }),
    );
  });
});
