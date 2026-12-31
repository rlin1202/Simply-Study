// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PastDuePanel } from "@/app/(app)/(home)/past-due-panel";
import * as actions from "@/app/(app)/tasks/actions";
import type { PastDueTask } from "@/lib/home/agenda";

// The actions have their own tests against the database. Here only the panel is under test.
vi.mock("@/app/(app)/tasks/actions", () => ({
  changeDueAction: vi.fn(),
  changeDuesAction: vi.fn(),
  moveTaskAction: vi.fn(),
}));

const mocked = vi.mocked(actions);
const ok = { ok: true, data: undefined } as const;

const late = (id: string, extra: Partial<PastDueTask> = {}): PastDueTask => ({
  id,
  title: id,
  when: "Dec 23",
  status: "todo",
  dueDate: "2025-12-23",
  dueAt: null,
  ...extra,
});
const show = (tasks: PastDueTask[], max = 5) =>
  render(
    <main id="main-content" tabIndex={-1}>
      <PastDuePanel tasks={tasks} max={max} timeZone="America/New_York" />
    </main>,
  );
const links = () => screen.getAllByRole("link").map((link) => link.textContent);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  // Radix measures elements, which jsdom does not support. It also has no layout, and
  // focusFirst skips what has no offsetParent.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  Object.defineProperty(HTMLElement.prototype, "offsetParent", { get: () => document.body });
});
// React ends all pending transitions together, so one that never ends would hold up later tests.
let answer = Promise.withResolvers<typeof ok>();
beforeEach(() => {
  answer = Promise.withResolvers();
  vi.resetAllMocks();
  // Only the time, so that waiting for the screen still works. 9 PM on January 1 in New York.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-02T02:00:00Z") });
});
afterEach(async () => {
  await act(async () => answer.resolve(ok));
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The message that confirms a change, once it is there. */
async function undoOf(success: ReturnType<typeof vi.spyOn>) {
  await waitFor(() => expect(success).toHaveBeenCalled());
  const [message, options] = success.mock.calls[0] as Parameters<typeof toast.success>;
  expect(options?.duration).toBeGreaterThanOrEqual(10_000);
  const { onClick } = options!.action as unknown as { onClick: () => void };
  return { message, undo: () => act(onClick) };
}

it("says in words that a task is past due, and links to the rest", () => {
  show([late("Books"), late("Quiz", { when: "9:59 AM" })], 1);
  expect(links()).toEqual(["All tasks", "Books Past due · Dec 23", "1 more past due"]);
});

it("shows nothing when nothing is past due", () => {
  show([]);
  expect(screen.queryByText("Past due")).toBeNull();
});

describe("Done", () => {
  it("takes the task away at once, and Undo puts it back in its column", async () => {
    mocked.moveTaskAction.mockResolvedValue(ok);
    const success = vi.spyOn(toast, "success");
    show([late("Books", { status: "in_progress" }), late("Quiz")]);
    await press("Done: Books");
    expect(mocked.moveTaskAction).toHaveBeenCalledExactlyOnceWith("Books", { status: "done", afterId: null });

    const { undo } = await undoOf(success);
    await undo();
    expect(mocked.moveTaskAction).toHaveBeenLastCalledWith("Books", {
      status: "in_progress",
      afterId: null,
      from: "done",
    });
  });

  it("finishes one task on a double click, although the next one moves up", async () => {
    mocked.moveTaskAction.mockReturnValue(answer.promise);
    show([late("Books"), late("Quiz")]);
    fireEvent.click(screen.getByRole("button", { name: "Done: Books" }), { detail: 1 });
    await waitFor(() => expect(screen.queryByText("Books")).toBeNull());
    // The browser counts clicks by place and time, not by element.
    fireEvent.click(screen.getByRole("button", { name: "Done: Quiz" }), { detail: 2 });
    expect(mocked.moveTaskAction).toHaveBeenCalledTimes(1);
  });

  it("moves the keyboard focus to the next task, and to the page after the last one", async () => {
    mocked.moveTaskAction.mockReturnValue(answer.promise);
    show([late("Books"), late("Quiz")]);
    screen.getByRole("button", { name: "Done: Books" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Done: Quiz" }));
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });
});

describe("the focus after Undo", () => {
  /** Presses Undo, and the message closes before the server has answered. */
  async function undoSlowly() {
    mocked.moveTaskAction.mockResolvedValueOnce(ok).mockReturnValueOnce(answer.promise);
    const success = vi.spyOn(toast, "success");
    const panel = (tasks: PastDueTask[]) => <PastDuePanel tasks={tasks} max={5} timeZone="America/New_York" />;
    const { rerender } = render(panel([late("Books"), late("Quiz")]));
    await press("Done: Books");
    const { undo } = await undoOf(success);
    rerender(panel([late("Quiz")]));
    await undo();
    // Sonner gives the focus to what had it before the message.
    act(() => screen.getByRole("button", { name: "Done: Quiz" }).focus());
    return async () => {
      await act(async () => answer.resolve(ok));
      rerender(panel([late("Books"), late("Quiz")]));
      return screen.getByRole("button", { name: "Done: Books" });
    };
  }

  it("goes to the task that came back, also when the message closed first", async () => {
    const comeBack = await undoSlowly();
    const button = await comeBack();
    expect(document.activeElement).toBe(button);
  });

  it("stays where the student has gone meanwhile", async () => {
    const comeBack = await undoSlowly();
    await userEvent.tab();
    const chosen = document.activeElement;
    await comeBack();
    expect(chosen).not.toBe(document.body);
    expect(document.activeElement).toBe(chosen);
  });
});

describe("New date", () => {
  it("offers the student's own days, and Undo gives the old deadline back", async () => {
    mocked.changeDueAction.mockResolvedValue(ok);
    const success = vi.spyOn(toast, "success");
    const dueAt = new Date("2026-01-01T14:00:00Z");
    show([late("Quiz", { dueDate: null, dueAt })]);
    await press("New date: Quiz");
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Today Thu, Jan 1",
      "Tomorrow Fri, Jan 2",
      "Next week Thu, Jan 8",
      "Choose a day…",
    ]);
    await userEvent.click(screen.getByRole("menuitem", { name: /Tomorrow/ }));

    const old = { dueDate: null, dueAt: dueAt.toISOString() };
    const next = { dueDate: "2026-01-02", dueAt: null };
    expect(mocked.changeDueAction).toHaveBeenCalledExactlyOnceWith("Quiz", { from: old, to: next });
    const { message, undo } = await undoOf(success);
    expect(message).toBe("Due Friday, Jan 2");
    await undo();
    expect(mocked.changeDueAction).toHaveBeenLastCalledWith("Quiz", { from: next, to: old });
  });

  it("lets any day be chosen that isn't over", async () => {
    mocked.changeDueAction.mockResolvedValue(ok);
    show([late("Quiz")]);
    await press("New date: Quiz");
    await userEvent.click(screen.getByRole("menuitem", { name: "Choose a day…" }));
    expect(screen.getByRole("dialog", { name: "New date" }).textContent).toContain("Quiz");
    expect(screen.getByRole("button", { name: /December 31, 2025/ }).hasAttribute("disabled")).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: /January 20, 2026/ }));
    expect(mocked.changeDueAction.mock.calls[0][1]).toMatchObject({ to: { dueDate: "2026-01-20", dueAt: null } });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("returns to its button when no day is chosen", async () => {
    show([late("Quiz")]);
    await press("New date: Quiz");
    await userEvent.click(screen.getByRole("menuitem", { name: "Choose a day…" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "New date: Quiz" })),
    );
  });
});

describe("when a change can't be saved", () => {
  it("puts the task back and says why", async () => {
    mocked.moveTaskAction.mockResolvedValue({ ok: false, error: "The board changed." });
    show([late("Books")]);
    await press("Done: Books");
    expect((await screen.findByRole("alert")).textContent).toBe("The board changed.");
    expect(await screen.findByText("Books")).toBeTruthy();
  });

  it("gives the focus back to the button that was used", async () => {
    mocked.moveTaskAction.mockResolvedValue({ ok: false, error: "The board changed." });
    show([late("Books"), late("Quiz")]);
    screen.getByRole("button", { name: "Done: Books" }).focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("alert");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Done: Books" })));
  });

  it("does the same when the server can't be reached", async () => {
    mocked.changeDueAction.mockRejectedValue(new Error("offline"));
    show([late("Books")]);
    await press("New date: Books");
    await userEvent.click(screen.getByRole("menuitem", { name: /Today/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
    expect(await screen.findByText("Books")).toBeTruthy();
  });

  it("says that an Undo failed where the button was, because Home may be gone", async () => {
    mocked.moveTaskAction.mockResolvedValueOnce(ok).mockRejectedValueOnce(new Error("offline"));
    const [success, error] = [vi.spyOn(toast, "success"), vi.spyOn(toast, "error")];
    show([late("Books")]);
    await press("Done: Books");
    const { undo } = await undoOf(success);
    await undo();
    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(error.mock.calls[0][0]).toContain("Check your connection");
  });
});

describe("New date for all", () => {
  const old = { dueDate: "2025-12-23", dueAt: null };
  const next = { dueDate: "2026-01-02", dueAt: null };

  it("moves the ones without a row too, and one Undo takes everything back", async () => {
    mocked.changeDuesAction.mockResolvedValue(ok);
    const success = vi.spyOn(toast, "success");
    show([late("Books"), late("Quiz"), late("Lab")], 2);
    await press("New date for all 3");
    await userEvent.click(screen.getByRole("menuitem", { name: /Tomorrow/ }));

    const ids = ["Books", "Quiz", "Lab"];
    expect(mocked.changeDuesAction).toHaveBeenCalledExactlyOnceWith(
      ids.map((taskId) => ({ taskId, from: old, to: next })),
    );
    const { message, undo } = await undoOf(success);
    expect(message).toBe("3 tasks due Friday, Jan 2");
    await undo();
    expect(mocked.changeDuesAction).toHaveBeenLastCalledWith(
      ids.map((taskId) => ({ taskId, from: next, to: old })),
    );
    await waitFor(() => expect(success).toHaveBeenLastCalledWith("Undone: 3 tasks"));
  });

  it("puts them all back when the server can't be reached", async () => {
    mocked.changeDuesAction.mockRejectedValue(new TypeError("Failed to fetch"));
    show([late("Books"), late("Quiz")]);
    await press("New date for all 2");
    await userEvent.click(screen.getByRole("menuitem", { name: /Today/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/connection/);
    // They come back when the change ends, which can be a moment after the message.
    expect(await screen.findByRole("button", { name: "Done: Books" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Done: Quiz" })).toBeDefined();
  });

  it("isn't there for one task", () => {
    show([late("Books")]);
    expect(screen.queryByRole("button", { name: /for all/ })).toBeNull();
  });

  it("says so when there are more than it can move", () => {
    show(Array.from({ length: 101 }, (_, i) => late(`Task ${i}`)));
    expect(screen.getByRole("button", { name: "New date for the first 100" })).toBeDefined();
  });
});
