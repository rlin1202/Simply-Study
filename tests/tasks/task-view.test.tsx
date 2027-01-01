// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/tasks/actions";
import type { LoadedTask } from "@/app/(app)/tasks/actions";
import { Board } from "@/app/(app)/tasks/board";
import type { BoardTask } from "@/db/queries/tasks";

// The actions have their own tests against the database. Here only the screen is under test.
vi.mock("@/app/(app)/tasks/actions", () => ({
  loadTaskAction: vi.fn(),
  tickStepAction: vi.fn(),
  deleteTaskAction: vi.fn(),
  moveTaskAction: vi.fn(),
}));
vi.mock("@/components/shell/app-page", () => ({
  AppPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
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
vi.mock("next/link", () => ({
  default: ({ onNavigate, prefetch, ...props }: React.ComponentProps<"a"> & { onNavigate?: (e: { preventDefault(): void }) => void; prefetch?: boolean }) => (
    <a
      {...props}
      data-prefetch={prefetch}
      onClick={(event) => {
        event.preventDefault();
        onNavigate?.({ preventDefault() {} });
      }}
    />
  ),
}));

const mocked = vi.mocked(actions);
const ok = { ok: true, data: undefined } as const;
const card: BoardTask = {
  id: "essay",
  title: "Essay",
  status: "todo",
  priority: "high",
  dueDate: "2099-01-15",
  dueAt: null,
  completedAt: null,
  tags: [{ id: "tag-math", name: "Math", colorToken: "info" }],
  checklistDone: 1,
  checklistTotal: 2,
  planned: [],
};
const details: LoadedTask = {
  id: "essay",
  title: "Essay",
  descriptionMd: "Keep it **short**",
  status: "todo",
  priority: "high",
  dueDate: "2099-01-15",
  dueAt: null,
  tagIds: ["tag-math"],
  checklist: [
    { id: "step-1", title: "Outline", isCompleted: true },
    { id: "step-2", title: "Draft", isCompleted: false },
  ],
  version: "v1",
  planned: [],
  studied: null,
};

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => {};
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    window.history[method] = (...args) => {
      original(...args);
      window.dispatchEvent(new Event("address"));
    };
  }
});
beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/tasks");
  mocked.loadTaskAction.mockResolvedValue({ ok: true, data: details });
});
/** React waits for every open action before it ends any other, so the test must not leave one behind. */
let answerAll: (() => void)[] = [];
const noAnswerYet = () => new Promise<typeof ok>((resolve) => answerAll.push(() => resolve(ok)));
afterEach(async () => {
  await act(async () => answerAll.forEach((answer) => answer()));
  answerAll = [];
  cleanup();
});

const show = (tasks = [card]) => {
  render(<Board tasks={tasks} tags={card.tags} timeZone="Asia/Tokyo" />);
  return userEvent.setup();
};
const view = () => screen.findByRole("dialog", { name: "Essay" });

describe("opening a task", () => {
  it("shows the time studied for it, where the student is", async () => {
    const studied = { seconds: 7_500, sessions: 4, lastStartedAt: new Date("2027-01-12T22:10:00Z") };
    mocked.loadTaskAction.mockResolvedValue({ ok: true, data: { ...details, studied } });
    await show().click(screen.getByRole("link", { name: "Essay" }));
    const dialog = within(await view());
    expect(await dialog.findByText("2 h 5 min in 4 sessions")).toBeDefined();
    expect(dialog.getByText("Last one Wed, Jan 13, 2027, 7:10 AM")).toBeDefined();
  });

  it("shows the deadline, description and checklist together", async () => {
    const user = show();
    await user.click(screen.getByRole("link", { name: "Essay" }));

    const dialog = within(await view());
    expect(await dialog.findByText("short")).toBeDefined();
    for (const text of ["Due Thu, Jan 15, 2099", "High priority", "Math", "To-Do", "Checklist · 1 of 2"]) {
      expect(dialog.getByText(text)).toBeDefined();
    }
    expect(window.location.search).toBe("?task=essay");
  });

  it("works from anywhere on the card, but not from its menu", async () => {
    const user = show();
    await user.click(screen.getByRole("button", { name: "Actions for Essay" }));
    // No answer, or the card would go back to its old column during the next click.
    mocked.moveTaskAction.mockReturnValue(noAnswerYet());
    await user.click(await screen.findByRole("menuitem", { name: "Move to Complete" }));
    const complete = within(screen.getByRole("region", { name: /^Complete/ }));
    const count = await complete.findByText("1/2");
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(count);
    expect(await view()).toBeDefined();
  });

  it("makes web addresses clickable, and nothing else", async () => {
    mocked.loadTaskAction.mockResolvedValue({
      ok: true,
      data: {
        ...details,
        descriptionMd: "Read https://a.example/page. [x](javascript:alert(1)) <img src=x onerror=alert(1)>",
        checklist: [
          { id: "step-1", title: "Watch (https://b.example/v?id=1), then rest", isCompleted: false },
          { id: "step-2", title: "javascript:alert(1) <b>no</b>", isCompleted: false },
        ],
      },
    });
    const user = show();
    await user.click(screen.getByRole("link", { name: "Essay" }));
    const dialog = within(await view());
    await dialog.findByText("javascript:alert(1) <b>no</b>");

    const links = dialog.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://a.example/page",
      "https://b.example/v?id=1",
    ]);
    for (const link of links) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
    }
    expect(dialog.queryByRole("img")).toBeNull();
  });

  it("says so when the task can't be loaded, and still shows what the card knows", async () => {
    mocked.loadTaskAction.mockRejectedValue(new Error("offline"));
    const user = show();
    await user.click(screen.getByRole("link", { name: "Essay" }));

    const dialog = within(await view());
    expect((await dialog.findByRole("alert")).textContent).toContain("couldn't load");
    expect(dialog.getByText("Due Thu, Jan 15, 2099")).toBeDefined();
  });

  it("only reads a task that is not on the board, such as an archived one", async () => {
    window.history.replaceState(null, "", "/tasks?task=essay");
    show([]);
    const dialog = within(await view());
    expect(dialog.getByText("Archived")).toBeDefined();
    expect(dialog.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(dialog.getByRole("checkbox", { name: "Draft" }).hasAttribute("disabled")).toBe(true);
  });
});

describe("ticking a step", () => {
  it("shows at once and saves that step", async () => {
    mocked.tickStepAction.mockReturnValue(noAnswerYet());
    const user = show();
    await user.click(screen.getByRole("link", { name: "Essay" }));
    const dialog = within(await view());
    await user.click(await dialog.findByText("Draft"));

    expect(dialog.getByText("Checklist · 2 of 2")).toBeDefined();
    expect(mocked.tickStepAction).toHaveBeenCalledExactlyOnceWith("essay", {
      stepId: "step-2",
      isCompleted: true,
    });
  });

  it.each([
    ["the server refuses it", () => Promise.resolve({ ok: false as const, error: "Changed elsewhere." }), "Changed elsewhere."],
    ["the connection is lost", () => Promise.reject(new Error("offline")), "didn't save"],
  ])("takes the tick back and says why when %s", async (_, answer, message) => {
    mocked.tickStepAction.mockImplementation(answer);
    const user = show();
    await user.click(screen.getByRole("link", { name: "Essay" }));
    const dialog = within(await view());
    await user.click(await dialog.findByRole("checkbox", { name: "Draft" }));

    expect((await dialog.findByRole("alert")).textContent).toContain(message);
    // Not on the board behind it as well, or a screen reader would read it twice.
    expect(screen.getAllByRole("alert", { hidden: true })).toHaveLength(1);
    expect(dialog.getByText("Checklist · 1 of 2")).toBeDefined();
  });
});

describe("a task that another tab takes off the board", () => {
  const leave = async (answer: Awaited<ReturnType<typeof actions.loadTaskAction>>) => {
    const board = (tasks: BoardTask[]) => <Board tasks={tasks} tags={card.tags} timeZone="Asia/Tokyo" />;
    window.history.replaceState(null, "", "/tasks?task=essay");
    const { rerender } = render(board([card]));
    await within(await view()).findByText("short");
    mocked.loadTaskAction.mockResolvedValue(answer);
    rerender(board([]));
    return within(screen.getByRole("dialog"));
  };

  it("is not called archived when it was deleted", async () => {
    const dialog = await leave({ ok: false, error: "This task is no longer there." });
    expect((await dialog.findByRole("alert")).textContent).toContain("no longer there");
    expect(dialog.queryByText("Archived")).toBeNull();
    expect(dialog.queryByRole("checkbox")).toBeNull();
  });

  it("can still be read when it was archived", async () => {
    const dialog = await leave({ ok: true, data: details });
    expect(await dialog.findByText("Archived")).toBeDefined();
    expect(dialog.getByRole("checkbox", { name: "Draft" }).hasAttribute("disabled")).toBe(true);
  });
});

describe("leaving the page", () => {
  const isAsked = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

  it("asks first while a tick is on its way", async () => {
    let answer: (result: typeof ok) => void = () => {};
    mocked.tickStepAction.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const user = show();
    await user.click(screen.getByRole("link", { name: "Essay" }));
    const draft = await within(await view()).findByRole("checkbox", { name: "Draft" });
    expect(isAsked()).toBe(false);
    await user.click(draft);
    expect(isAsked()).toBe(true);
    await act(async () => answer(ok));
    await waitFor(() => expect(isAsked()).toBe(false));
  });
});

describe("ticking a step twice before the first answer", () => {
  type Answer = Awaited<ReturnType<typeof actions.tickStepAction>>;
  const refused = { ok: false, error: "Down." } as const;

  it.each([
    { answers: [refused, refused], done: 1, what: "neither was saved" },
    { answers: [ok, refused], done: 2, what: "only the first was saved" },
    { answers: [refused, ok], done: 1, what: "only the second was saved" },
  ])("shows what the server has when $what", async ({ answers, done }) => {
    const settle: ((answer: Answer) => void)[] = [];
    mocked.tickStepAction.mockImplementation(() => new Promise((resolve) => settle.push(resolve)));
    const user = show();
    await user.click(screen.getByRole("link", { name: "Essay" }));
    const dialog = within(await view());
    const draft = await dialog.findByRole("checkbox", { name: "Draft" });
    await user.click(draft);
    await user.click(draft);

    expect(settle).toHaveLength(2);
    for (const [i, answer] of answers.entries()) await act(async () => settle[i](answer));
    expect(dialog.getByText(`Checklist · ${done} of 2`)).toBeDefined();
  });
});

describe("deleting from the view", () => {
  it("takes the question back when Back closes the view", async () => {
    const user = show();
    await user.click(screen.getByRole("link", { name: "Essay" }));
    await user.click(within(await view()).getByRole("button", { name: "Delete" }));
    await screen.findByRole("alertdialog");

    window.history.back();
    await waitFor(() => expect(screen.queryByRole("dialog", { hidden: true })).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(window.location.search).toBe("");
    expect(mocked.deleteTaskAction).not.toHaveBeenCalled();
  });

  it("asks first, and Cancel leads back to the view", async () => {
    mocked.deleteTaskAction.mockResolvedValue(ok);
    const user = show();
    await user.click(screen.getByRole("link", { name: "Essay" }));
    await user.click(within(await view()).getByRole("button", { name: "Delete" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(mocked.deleteTaskAction).not.toHaveBeenCalled();

    await user.click(within(await view()).getByRole("button", { name: "Delete" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocked.deleteTaskAction).toHaveBeenCalledExactlyOnceWith("essay"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(window.location.search).toBe("");
  });
});

describe("planning time from the view", () => {
  it("comes back to where it was opened, and Back closes both", async () => {
    window.history.replaceState(null, "", "/tasks?task=essay");
    const user = show();
    await user.click(await within(await view()).findByRole("button", { name: /^Plan time/ }));
    await screen.findByRole("textbox", { name: "Start time" });
    await user.keyboard("{Escape}");
    await waitFor(async () =>
      expect(document.activeElement).toBe(within(await view()).getByRole("button", { name: /^Plan time/ })),
    );

    await user.click(within(await view()).getByRole("button", { name: /^Plan time/ }));
    await screen.findByRole("textbox", { name: "Start time" });
    act(() => window.history.replaceState(null, "", "/tasks"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
