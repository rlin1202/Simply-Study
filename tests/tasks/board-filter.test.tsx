// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/tasks/actions";
import { Board } from "@/app/(app)/tasks/board";
import type { BoardTask, TaskStatus } from "@/db/queries/tasks";

// The actions have their own tests against the database. Here only the screen is under test.
vi.mock("@/app/(app)/tasks/actions", () => ({ moveTaskAction: vi.fn(), createTaskAction: vi.fn() }));
vi.mock("@/components/shell/app-page", () => ({
  AppPage: ({ action, children }: { action?: React.ReactNode; children: React.ReactNode }) => (
    <main>
      {action}
      {children}
    </main>
  ),
}));
// Next.js reads changes of the address like this. The browser tests use the real one.
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useSearchParams: () => {
    const search = useSyncExternalStore(
      (onChange) => {
        const events = ["popstate", "address"];
        for (const event of events) window.addEventListener(event, onChange);
        return () => events.forEach((event) => window.removeEventListener(event, onChange));
      },
      () => window.location.search,
    );
    return new URLSearchParams(search);
  },
}));

const mocked = vi.mocked(actions);
const math = { id: "math", name: "Math", colorToken: "info" };
const task = (id: string, extra: Partial<BoardTask> = {}): BoardTask => ({
  id,
  title: id,
  status: "todo",
  priority: "none",
  dueDate: null,
  dueAt: null,
  completedAt: null,
  tags: [],
  checklistDone: 0,
  checklistTotal: 0,
  planned: null,
  ...extra,
});
const high = { priority: "high" } as const;
const inProgress = { status: "in_progress" as TaskStatus };
// B, D and F are hidden by a filter for high priority.
const tasks = [
  task("A", { ...high, tags: [math] }),
  task("B"),
  task("C", high),
  task("D"),
  task("E", { ...high, ...inProgress }),
  task("F", inProgress),
];

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  // jsdom has no layout, and focusFirst skips what has no offsetParent.
  Object.defineProperty(HTMLElement.prototype, "offsetParent", { get: () => document.body });
  const original = window.history.replaceState.bind(window.history);
  window.history.replaceState = (...args) => {
    original(...args);
    window.dispatchEvent(new Event("address"));
  };
});
beforeEach(() => {
  vi.resetAllMocks();
  mocked.moveTaskAction.mockResolvedValue({ ok: true, data: undefined });
});
afterEach(cleanup);

function show(address: string) {
  window.history.replaceState(null, "", address);
  render(<Board tasks={tasks} tags={[math]} timeZone="UTC" />);
}
const cards = () => screen.queryAllByRole("heading", { level: 3 }).map((title) => title.textContent);
async function choose(card: string, item: string) {
  await userEvent.click(screen.getByRole("button", { name: `Actions for ${card}` }));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
}

it("filters by what is ticked, says how many are left, and clears", async () => {
  show("/tasks");
  // It has to be there before it says something, and while the open list hides the page.
  const regions = screen.getAllByRole("status");
  await userEvent.click(await screen.findByRole("button", { name: "Filter" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "High" }));
  expect(cards()).toEqual(["A", "C", "E"]);
  const status = regions.find((region) => region.textContent === "Showing 3 of 6");
  expect(status?.getAttribute("aria-live")).toBe("polite");
  await userEvent.click(screen.getByRole("checkbox", { name: "Math" }));
  expect(cards()).toEqual(["A"]);
  expect(location.search).toBe("?tag=math&priority=high");
  expect(within(screen.getByRole("region", { name: /^In-Progress/ })).getByText("Nothing matches the filter")).toBeDefined();

  await userEvent.click(screen.getByRole("button", { name: "Clear filter" }));
  expect(cards()).toHaveLength(6);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filter" }));
});

it("moves a card past the hidden ones", async () => {
  show("/tasks?priority=high");
  await choose("A", "Move down");
  expect(mocked.moveTaskAction).toHaveBeenCalledWith("A", { status: "todo", afterId: "C" });
});

it("moves to the end of a column, below its hidden cards, and counts what is seen", async () => {
  show("/tasks?priority=high");
  await choose("A", "Move to In-Progress");
  expect(mocked.moveTaskAction).toHaveBeenCalledWith("A", { status: "in_progress", afterId: "F" });
  await waitFor(() => expect(screen.getByText("A moved to In-Progress, 2 of 2")).toBeDefined());
});

it("says so when the filter hides a new task, and can show it", async () => {
  mocked.createTaskAction.mockResolvedValue({ ok: true, data: undefined });
  const success = vi.spyOn(toast, "success");
  show("/tasks?priority=high");
  await userEvent.click(screen.getByRole("button", { name: "New task" }));
  await userEvent.type(screen.getByLabelText("Title"), "Lab report");
  await userEvent.click(screen.getByRole("button", { name: "Add task" }));
  await waitFor(() => expect(success).toHaveBeenCalled());
  const [message, options] = success.mock.calls[0];
  expect(message).toBe("Task added. The filter hides it.");
  act((options!.action as unknown as { onClick: () => void }).onClick);
  expect(cards()).toHaveLength(6);
  // Sonner gives the focus to what had it before the message, but only once.
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filter" }));
});

it("shows the priority on a card, and nothing for none", () => {
  show("/tasks");
  const card = (id: string) => screen.getByRole("heading", { level: 3, name: id }).closest("li")!;
  expect(card("A").textContent).toContain("High priority");
  expect(card("B").textContent).not.toMatch(/priority/i);
});
