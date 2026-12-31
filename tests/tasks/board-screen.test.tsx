// @vitest-environment jsdom
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { toast, Toaster } from "sonner";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/tasks/actions";
import { Board } from "@/app/(app)/tasks/board";
import type { BoardTask, TaskStatus } from "@/db/queries/tasks";

// The actions have their own tests against the database. Here only the screen is under test.
vi.mock("@/app/(app)/tasks/actions", () => ({
  moveTaskAction: vi.fn(),
  changeDueAction: vi.fn(),
  archiveTaskAction: vi.fn(),
  unarchiveTaskAction: vi.fn(),
  deleteTaskAction: vi.fn(),
}));
// The page frame has the navigation, which needs a running Next.js router.
vi.mock("@/components/shell/app-page", () => ({
  AppPage: ({ action, children }: { action?: React.ReactNode; children: React.ReactNode }) => (
    <main>
      {action}
      {children}
    </main>
  ),
}));

const mocked = vi.mocked(actions);
const ok = { ok: true, data: undefined } as const;

const task = (id: string, status: TaskStatus = "todo"): BoardTask => ({
  id,
  title: id,
  status,
  priority: "none",
  dueDate: null,
  dueAt: null,
  completedAt: null,
  tags: [],
  checklistDone: 0,
  checklistTotal: 0,
  planned: [],
});
const tasks = [task("A"), task("B"), task("C", "in_progress")];

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  // jsdom has no layout, and focusFirst skips what has no offsetParent.
  Object.defineProperty(HTMLElement.prototype, "offsetParent", { get: () => document.body });
});
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

function column(name: string) {
  const section = screen.getByRole("heading", { level: 2, name: new RegExp(`^${name}`) }).closest("section")!;
  return within(section)
    .queryAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);
}

async function choose(card: string, item: string | RegExp) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: `Actions for ${card}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
  return user;
}

describe("moving", () => {
  it("shows the move before the server answers, and sends where the card should go", async () => {
    let answer!: (value: typeof ok) => void;
    mocked.moveTaskAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);

    await choose("A", "Move to In-Progress");

    await waitFor(() => expect(column("In-Progress")).toEqual(["C", "A"]));
    expect(column("To-Do")).toEqual(["B"]);
    expect(mocked.moveTaskAction).toHaveBeenCalledExactlyOnceWith("A", {
      status: "in_progress",
      afterId: "C",
    });
    expect(screen.getByText("A moved to In-Progress, 2 of 2")).toBeDefined();
    answer(ok);
  });

  it("puts the card back and says why when the server refuses", async () => {
    mocked.moveTaskAction.mockResolvedValue({ ok: false, error: "The board changed." });
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);

    await choose("A", "Move down");

    expect((await screen.findByRole("alert")).textContent).toContain("The board changed.");
    await waitFor(() => expect(column("To-Do")).toEqual(["A", "B"]));
  });
});

describe("undoing a move to another column", () => {
  const four = [task("A"), task("B"), task("C"), task("D", "done")];
  const show = (list: BoardTask[]) => <Board tasks={list} tags={[]} timeZone="Asia/Tokyo" />;

  // As on a phone, where the column that the card went to is hidden.
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(null);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    toast.dismiss();
  });

  async function moveAway(id: string) {
    mocked.moveTaskAction.mockResolvedValue(ok);
    await choose(id, "Move to Complete");
    return screen.findByRole("button", { name: "Undo" });
  }

  it("puts it back below the card it was under", async () => {
    render(<><Toaster />{show(four)}</>);
    await userEvent.click(await moveAway("C"));
    await waitFor(() =>
      expect(mocked.moveTaskAction).toHaveBeenLastCalledWith("C", { status: "todo", afterId: "B", from: "done" }),
    );
  });

  it("goes further up when that card has moved away meanwhile", async () => {
    const { rerender } = render(<><Toaster />{show(four)}</>);
    const undo = await moveAway("C");
    rerender(<><Toaster />{show([task("A"), task("D", "done"), task("C", "done"), task("B", "done")])}</>);
    await userEvent.click(undo);
    await waitFor(() =>
      expect(mocked.moveTaskAction).toHaveBeenLastCalledWith("C", { status: "todo", afterId: "A", from: "done" }),
    );
  });

  it("says so when the server can't be reached", async () => {
    render(<><Toaster />{show(four)}</>);
    const undo = await moveAway("C");
    mocked.moveTaskAction.mockRejectedValue(new Error("Failed to fetch"));
    await userEvent.click(undo);
    expect(await screen.findByText(/didn't save/)).toBeDefined();
  });
});

describe("dragging", () => {
  const card = (id: string) =>
    screen.getByRole("heading", { level: 3, name: id }).closest<HTMLElement>("li")!;

  /** jsdom has no layout, so every card measures 0 and any point below that is the end. */
  function dragOnto(id: string, status: string) {
    const target = document.getElementById(`column-${status}`)!.closest("section")!;
    const dataTransfer = { setData: () => {}, effectAllowed: "" };
    const source = card(id);
    fireEvent.dragStart(source, { dataTransfer });
    for (const type of ["dragOver", "drop"] as const) {
      const event = createEvent[type](target, { dataTransfer });
      Object.defineProperty(event, "clientY", { value: 500 });
      fireEvent(target, event);
    }
    // Browsers send this to the element that was picked up, which may be gone by now.
    fireEvent.dragEnd(source, { dataTransfer });
  }

  it("moves a card to the column it is dropped on", () => {
    mocked.moveTaskAction.mockResolvedValue(ok);
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);

    dragOnto("A", "in_progress");

    expect(mocked.moveTaskAction).toHaveBeenCalledExactlyOnceWith("A", {
      status: "in_progress",
      afterId: "C",
    });
    // The drag is over: the card is not faded any more.
    expect(card("A").className).not.toContain("opacity-50");
  });

  it("saves nothing when a card is dropped where it was", () => {
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);

    dragOnto("B", "todo");

    expect(mocked.moveTaskAction).not.toHaveBeenCalled();
  });
});

describe("keyboard focus", () => {
  const menuOf = (id: string) => screen.getByRole("button", { name: `Actions for ${id}` });

  // jsdom has no layout, so it reports every element as hidden.
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
  });
  afterEach(() => vi.restoreAllMocks());

  it("follows a card to its new column, and back when the server refuses", async () => {
    let answer!: (value: actions.ActionResult) => void;
    mocked.moveTaskAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);

    await choose("A", "Move to In-Progress");
    await waitFor(() => expect(column("In-Progress")).toEqual(["C", "A"]));
    await waitFor(() => expect(document.activeElement).toBe(menuOf("A")));

    answer({ ok: false, error: "The board changed." });
    await waitFor(() => expect(column("To-Do")).toEqual(["A", "B"]));
    await waitFor(() => expect(document.activeElement).toBe(menuOf("A")));
  });

  const newTask = () => screen.getByRole("button", { name: "New task" });

  it("returns to the button that opened a dialog", async () => {
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);
    let user = userEvent.setup();
    await user.click(newTask());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(newTask()));

    user = await choose("A", "Delete");
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(menuOf("A")));
  });

  it.each(["Archive", "Delete"])("moves to New task when %s removes the card", async (item) => {
    const { promise, resolve } = Promise.withResolvers<typeof ok>();
    mocked.archiveTaskAction.mockReturnValue(promise);
    mocked.deleteTaskAction.mockReturnValue(promise);
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);

    const user = await choose("A", item);
    if (item === "Delete") await user.click(await screen.findByRole("button", { name: "Delete" }));

    await waitFor(() => expect(column("To-Do")).toEqual(["B"]));
    await waitFor(() => expect(document.activeElement).toBe(newTask()));
    // React ends all pending transitions together, so this one would hold up the next tests.
    await act(async () => resolve(ok));
  });
});

describe("removing", () => {
  it("deletes only after the student confirms", async () => {
    mocked.deleteTaskAction.mockResolvedValue(ok);
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);

    let user = await choose("B", "Delete");
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(mocked.deleteTaskAction).not.toHaveBeenCalled();

    user = await choose("B", "Delete");
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(mocked.deleteTaskAction).toHaveBeenCalledExactlyOnceWith("B");
  });

  it("archives without asking, because it can be undone", async () => {
    mocked.archiveTaskAction.mockResolvedValue(ok);
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);

    await choose("B", "Archive");

    expect(mocked.archiveTaskAction).toHaveBeenCalledExactlyOnceWith("B");
  });

  it("leaves enough time to reach Undo", async () => {
    mocked.archiveTaskAction.mockResolvedValue(ok);
    const success = vi.spyOn(toast, "success");
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);
    await choose("B", "Archive");
    await waitFor(() => expect(success).toHaveBeenCalled());
    expect(success.mock.calls[0][1]?.duration).toBeGreaterThanOrEqual(10_000);
  });

  it("tells a screen reader that Undo worked", async () => {
    mocked.archiveTaskAction.mockResolvedValue(ok);
    mocked.unarchiveTaskAction.mockResolvedValue(ok);
    const success = vi.spyOn(toast, "success");
    render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);
    await choose("B", "Archive");
    await waitFor(() => expect(success).toHaveBeenCalled());
    const { onClick } = success.mock.calls[0][1]!.action as unknown as { onClick: () => void };
    act(onClick);
    const announcement = await screen.findByText("B is back on the board");
    expect(announcement.closest("[aria-live], [role=status]")).not.toBeNull();
  });
});

it.each([
  ["goes to the card that came back, also when the message closed first", false],
  ["stays where the student has gone meanwhile", true],
])("the focus after Undo %s", async (_, hasGoneOn) => {
  const answer = Promise.withResolvers<typeof ok>();
  mocked.archiveTaskAction.mockResolvedValue(ok);
  mocked.unarchiveTaskAction.mockReturnValue(answer.promise);
  const success = vi.spyOn(toast, "success");
  render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);
  await choose("B", "Archive");
  await waitFor(() => expect(success).toHaveBeenCalled());
  const { onClick } = success.mock.calls[0][1]!.action as unknown as { onClick: () => void };
  act(onClick);
  // Sonner gives the focus to what had it before the message.
  act(() => screen.getByRole("button", { name: "Actions for A" }).focus());
  if (hasGoneOn) await userEvent.tab();
  const before = document.activeElement;
  await act(async () => answer.resolve(ok));
  await screen.findByText("B is back on the board");
  const card = screen.getByRole("button", { name: "Actions for B" });
  if (hasGoneOn) expect(before).not.toBe(screen.getByRole("button", { name: "Actions for A" }));
  expect(document.activeElement).toBe(hasGoneOn ? before : card);
});

describe("a new date for a late task", () => {
  const late = { ...task("Essay"), dueDate: "2020-01-15" };

  it("is only offered while the task is past due", async () => {
    render(<Board tasks={[late, task("Books")]} tags={[]} timeZone="Asia/Tokyo" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Actions for Essay" }));
    expect(screen.getAllByRole("menuitem", { name: /^Due / })).toHaveLength(3);
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Actions for Books" }));
    expect(screen.queryAllByRole("menuitem", { name: /^Due / })).toHaveLength(0);
  });

  it("shows at once, stays in its place, and can be undone", async () => {
    mocked.changeDueAction.mockResolvedValue(ok);
    const success = vi.spyOn(toast, "success");
    render(<Board tasks={[late, task("Books")]} tags={[]} timeZone="Asia/Tokyo" />);
    await choose("Essay", /^Due tomorrow/);
    const [id, change] = mocked.changeDueAction.mock.calls[0] as [string, { from: object; to: object }];
    expect(id).toBe("Essay");
    expect(change.from).toEqual({ dueDate: "2020-01-15", dueAt: null });
    expect(column("To-Do")).toEqual(["Essay", "Books"]);

    await waitFor(() => expect(success).toHaveBeenCalled());
    const { onClick } = success.mock.calls[0][1]!.action as unknown as { onClick: () => void };
    act(onClick);
    await screen.findByText("Essay has its old date again");
    // The message with the button is gone, and the focus would be with it.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Actions for Essay" }));
    expect(mocked.changeDueAction).toHaveBeenLastCalledWith("Essay", { from: change.to, to: change.from });
  });

  it("says that an Undo failed where the button was, because the board may be gone", async () => {
    mocked.changeDueAction.mockResolvedValueOnce(ok).mockRejectedValueOnce(new Error("offline"));
    const [success, error] = [vi.spyOn(toast, "success"), vi.spyOn(toast, "error")];
    render(<Board tasks={[late]} tags={[]} timeZone="Asia/Tokyo" />);
    await choose("Essay", /^Due tomorrow/);
    await waitFor(() => expect(success).toHaveBeenCalled());
    const { onClick } = success.mock.calls[0][1]!.action as unknown as { onClick: () => void };
    act(onClick);
    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(error.mock.calls[0][0]).toContain("Check your connection");
  });

  it("goes back and says why when it can't be saved", async () => {
    mocked.changeDueAction.mockRejectedValue(new Error("offline"));
    render(<Board tasks={[late]} tags={[]} timeZone="Asia/Tokyo" />);
    await choose("Essay", /^Due next week/);
    expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
    expect(await screen.findByText(/^Past due/)).toBeTruthy();
  });
});

it("shows a deadline in the saved timezone", () => {
  const dueAt = new Date("2020-01-15T00:30:00Z");
  render(<Board tasks={[{ ...task("Essay"), dueAt }]} tags={[]} timeZone="Asia/Tokyo" />);

  expect(screen.getByText("Past due · Jan 15, 2020, 9:30 AM")).toBeTruthy();
});

it("tells the planned time from the due date, until it is over", () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-14T10:30Z") });
  const planned = [
    { startsAt: new Date("2027-01-14T10:00Z"), endsAt: new Date("2027-01-14T11:00Z") },
    { startsAt: new Date("2027-01-14T14:00Z"), endsAt: new Date("2027-01-14T15:00Z") },
  ];
  const board = () => <Board tasks={[{ ...task("Essay"), dueDate: "2027-01-15", planned }]} tags={[]} timeZone="Asia/Tokyo" />;
  const { rerender } = render(board());
  expect(screen.getByText("Planned Jan 14, 7:00 PM")).toBeTruthy();
  expect(screen.getByText("Due Jan 15")).toBeTruthy();
  // The tab stays open, with what it has loaded before.
  vi.setSystemTime(new Date("2027-01-14T11:00Z"));
  rerender(board());
  expect(screen.getByText("Planned Jan 14, 11:00 PM")).toBeTruthy();
  vi.setSystemTime(new Date("2027-01-14T15:00Z"));
  rerender(board());
  expect(screen.queryByText(/^Planned/)).toBeNull();
  vi.useRealTimers();
});

it("keeps room for a deadline in the server's HTML, so that cards don't move later", () => {
  const placeholders = (one: BoardTask) =>
    renderToString(<Board tasks={[one]} tags={[]} timeZone="Asia/Tokyo" />).split("h-5.5").length - 1;

  expect(placeholders({ ...task("Essay"), dueDate: "2027-01-15" })).toBe(1);
  const planned = [{ startsAt: new Date("2027-01-15T12:00Z"), endsAt: new Date("2027-01-15T13:00Z") }];
  expect(placeholders({ ...task("Essay"), planned })).toBe(1);
  expect(placeholders(task("Essay"))).toBe(0);
});

it("announces a move even while the menu still hides the page", async () => {
  mocked.moveTaskAction.mockResolvedValue(ok);
  render(<Board tasks={tasks} tags={[]} timeZone="Asia/Tokyo" />);
  await choose("A", "Move down");
  // The menu hides everything from screen readers except what has aria-live itself.
  const region = screen.getByText("A moved to To-Do, 2 of 2");
  expect(region.getAttribute("aria-live")).toBe("polite");
});

describe("many finished tasks", () => {
  // F0 is the oldest and stands first, as when each one was moved to the end.
  const finished = Array.from({ length: 52 }, (_, n) => ({
    ...task(`F${n}`, "done"),
    completedAt: new Date(Date.UTC(2027, 0, 1, n)),
  }));
  const show = () => render(<Board tasks={[task("A"), ...finished]} tags={[]} timeZone="UTC" />);

  it("shows the 50 finished last, counts all, and shows the rest on request", async () => {
    show();
    expect(column("Complete")).toHaveLength(50);
    expect(column("Complete")[0]).toBe("F2");
    expect(screen.getByRole("heading", { name: /^Complete\s*52\s*tasks$/ })).toBeDefined();

    await userEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(column("Complete")).toHaveLength(52);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Actions for F0" }));
  });

  it("moves past the hidden cards", async () => {
    mocked.moveTaskAction.mockResolvedValue(ok);
    show();
    await choose("F3", "Move up");
    // Above F2, the first one shown. Null is the top of the whole column.
    expect(mocked.moveTaskAction).toHaveBeenCalledWith("F3", { status: "done", afterId: null });
  });

  it("puts a card that is finished now at the top, as Done on Home does", async () => {
    mocked.moveTaskAction.mockReturnValue(new Promise(() => {}));
    show();
    await choose("A", "Move to Complete");
    expect(column("Complete")[0]).toBe("A");
    expect(mocked.moveTaskAction).toHaveBeenCalledWith("A", { status: "done", afterId: null });
    expect(column("Complete")).toHaveLength(50);
  });
});
