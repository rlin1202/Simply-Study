// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/tasks/actions";
import { TaskDialog } from "@/app/(app)/tasks/task-dialog";
import type { Tag, TaskDetails } from "@/db/queries/tasks";

// The actions have their own tests against the database. Here only the form is under test.
vi.mock("@/app/(app)/tasks/actions", () => ({
  createTaskAction: vi.fn(),
  updateTaskAction: vi.fn(),
  loadTaskAction: vi.fn(),
  createTagAction: vi.fn(),
}));

const mocked = vi.mocked(actions);
const ok = { ok: true, data: undefined } as const;
const tags: Tag[] = [
  { id: "tag-math", name: "Math", colorToken: "info" },
  { id: "tag-art", name: "Art", colorToken: "neutral" },
];
const saved: TaskDetails = {
  id: "task-1",
  title: "Essay",
  descriptionMd: "Draft",
  status: "todo",
  priority: "high",
  dueDate: "2027-01-15",
  dueAt: null,
  tagIds: ["tag-math"],
  checklist: [{ title: "Outline", isCompleted: true }],
};

/** A promise that the test settles by hand, to stand in for a slow server. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

function open(taskId: string | null = null) {
  const onClose = vi.fn();
  render(
    <TaskDialog
      taskId={taskId}
      tags={tags}
      timeZone="Asia/Tokyo"
      onClose={onClose}
      returnFocus={() => {}}
    />,
  );
  return { onClose, user: userEvent.setup() };
}

const title = () => screen.findByLabelText<HTMLInputElement>("Title");
const click = async (user: ReturnType<typeof userEvent.setup>, name: string, role = "button") =>
  user.click(screen.getByRole(role, { name }));

describe("saving", () => {
  it("creates a task and leaves out empty checklist rows", async () => {
    mocked.createTaskAction.mockResolvedValue(ok);
    const { user, onClose } = open();

    await user.type(await title(), "Lab report");
    await click(user, "Math", "checkbox");
    await click(user, "Add step");
    // Enter starts the next row instead of saving the form.
    await user.keyboard("Measure{Enter}");
    await click(user, "Add task");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocked.createTaskAction).toHaveBeenCalledExactlyOnceWith({
      title: "Lab report",
      descriptionMd: "",
      priority: "none",
      dueDate: null,
      dueAt: null,
      tagIds: ["tag-math"],
      checklist: [{ title: "Measure", isCompleted: false }],
    });
    expect(mocked.updateTaskAction).not.toHaveBeenCalled();
  });

  it("loads a task and updates that one, keeping what was not touched", async () => {
    mocked.loadTaskAction.mockResolvedValue({ ok: true, data: saved });
    mocked.updateTaskAction.mockResolvedValue(ok);
    const { user, onClose } = open("task-1");

    await user.type(await title(), " 2");
    await click(user, "Save");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocked.updateTaskAction).toHaveBeenCalledExactlyOnceWith("task-1", {
      title: "Essay 2",
      descriptionMd: "Draft",
      priority: "high",
      dueDate: "2027-01-15",
      dueAt: null,
      tagIds: ["tag-math"],
      checklist: [{ title: "Outline", isCompleted: true }],
    });
    expect(mocked.createTaskAction).not.toHaveBeenCalled();
  });

  it("reads and saves a time in the saved timezone, not the device's", async () => {
    // 9:30 AM in Tokyo, which is still the evening of the 14th in New York.
    const dueAt = new Date("2027-01-15T00:30:00Z");
    mocked.loadTaskAction.mockResolvedValue({ ok: true, data: { ...saved, dueDate: null, dueAt } });
    mocked.updateTaskAction.mockResolvedValue(ok);
    const { user, onClose } = open("task-1");

    const time = await screen.findByLabelText<HTMLInputElement>("Time (optional)");
    expect(time.value).toBe("09:30");
    expect(screen.getByRole("button", { name: "Due date Fri, Jan 15, 2027" })).toBeTruthy();
    await user.clear(time);
    await user.type(time, "10:00");
    await click(user, "Save");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocked.updateTaskAction).toHaveBeenCalledExactlyOnceWith(
      "task-1",
      expect.objectContaining({ dueDate: null, dueAt: "2027-01-15T01:00:00.000Z" }),
    );
  });

  it("shows the server's message on the title and keeps the form open", async () => {
    mocked.createTaskAction.mockResolvedValue({ ok: false, error: "Enter a title", field: "title" });
    const { user, onClose } = open();

    await title();
    await click(user, "Add task");

    expect(await screen.findByText("Enter a title")).toBeDefined();
    const input = await title();
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps what was typed when the connection fails", async () => {
    mocked.createTaskAction.mockRejectedValue(new Error("offline"));
    const { user, onClose } = open();

    await user.type(await title(), "Lab report");
    await click(user, "Add task");

    expect((await screen.findByRole("alert")).textContent).toContain("didn't save");
    expect((await title()).value).toBe("Lab report");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("accepts no edits while a save is on its way", async () => {
    const response = deferred<typeof ok>();
    mocked.createTaskAction.mockReturnValue(response.promise);
    const { user, onClose } = open();

    await user.type(await title(), "Lab report");
    await click(user, "Add task");
    await user.type(await title(), " changed late");

    expect((await title()).value).toBe("Lab report");
    response.resolve(ok);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

describe("closing", () => {
  it("closes at once when nothing changed", async () => {
    const { user, onClose } = open();
    await title();
    await click(user, "Close");
    expect(onClose).toHaveBeenCalled();
  });

  it("asks before it discards changes", async () => {
    const { user, onClose } = open();
    await user.type(await title(), "Lab");
    await user.keyboard("{Escape}");

    await click(user, "Keep editing");
    expect(onClose).not.toHaveBeenCalled();
    expect((await title()).value).toBe("Lab");
    // Typing can go on where it stopped.
    await waitFor(async () => expect(document.activeElement).toBe(await title()));

    await click(user, "Close");
    await click(user, "Discard");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("tags", () => {
  it("keeps a selection made while a new tag is being added", async () => {
    const response = deferred<Awaited<ReturnType<typeof actions.createTagAction>>>();
    mocked.createTagAction.mockReturnValue(response.promise);
    mocked.createTaskAction.mockResolvedValue(ok);
    const { user, onClose } = open();

    await user.type(await title(), "Lab report");
    await click(user, "Math", "checkbox");
    await user.type(screen.getByLabelText("New tag"), "Bio{Enter}");
    await click(user, "Math", "checkbox");
    await click(user, "Art", "checkbox");
    // Saving now would leave out the new tag, so neither the button nor Enter does it.
    await click(user, "Add task");
    await user.type(await title(), "{Enter}");
    expect(mocked.createTaskAction).not.toHaveBeenCalled();
    response.resolve({ ok: true, data: { id: "tag-bio", name: "Bio", colorToken: "neutral" } });
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>("New tag").value).toBe(""),
    );
    // The button turns on a moment after the field is cleared.
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add task" }).disabled).toBe(false),
    );
    await click(user, "Add task");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocked.createTaskAction).toHaveBeenCalledWith(
      expect.objectContaining({ tagIds: ["tag-art", "tag-bio"] }),
    );
  });
});
