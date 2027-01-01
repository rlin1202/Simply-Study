// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/tasks/actions";
import type { LoadedTask } from "@/app/(app)/tasks/actions";
import { TaskDialog } from "@/app/(app)/tasks/task-dialog";
import type { Tag } from "@/db/queries/tasks";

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
const saved: LoadedTask = {
  id: "task-1",
  title: "Essay",
  descriptionMd: "Draft",
  status: "todo",
  priority: "high",
  dueDate: "2027-01-15",
  dueAt: null,
  tagIds: ["tag-math"],
  checklist: [{ id: "step-1", title: "Outline", isCompleted: true }],
  version: "v1",
  planned: [],
  studied: null,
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
  // Chrome answers with a promise. React takes what an effect returns for its cleanup function.
  Element.prototype.scrollIntoView = () => Promise.resolve() as unknown as void;
});
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

function open(taskId: string | null = null) {
  const [onClose, onSaved] = [vi.fn(), vi.fn()];
  render(
    <TaskDialog
      taskId={taskId}
      tags={tags}
      timeZone="Asia/Tokyo"
      onClose={onClose}
      onSaved={onSaved}
      returnFocus={() => {}}
    />,
  );
  return { onClose, onSaved, user: userEvent.setup() };
}

const title = () => screen.findByLabelText<HTMLInputElement>("Title");
const click = async (user: ReturnType<typeof userEvent.setup>, name: string, role = "button") =>
  user.click(screen.getByRole(role, { name }));

describe("saving", () => {
  it("creates a task and leaves out empty checklist rows", async () => {
    mocked.createTaskAction.mockResolvedValue(ok);
    const { user, onClose, onSaved } = open();

    await user.type(await title(), "Lab report");
    await click(user, "Math", "checkbox");
    await click(user, "Add step");
    // Enter starts the next row instead of saving the form.
    await user.keyboard("Measure{Enter}");
    await click(user, "Add task");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSaved).toHaveBeenCalled();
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
    }, "v1");
    expect(mocked.createTaskAction).not.toHaveBeenCalled();
  });

  it("reads and saves a time in the saved timezone, not the device's", async () => {
    // 9:30 AM in Tokyo, which is still the evening of the 14th in New York.
    const dueAt = new Date("2027-01-15T00:30:00Z");
    mocked.loadTaskAction.mockResolvedValue({ ok: true, data: { ...saved, dueDate: null, dueAt } });
    mocked.updateTaskAction.mockResolvedValue(ok);
    const { user, onClose } = open("task-1");

    const time = await screen.findByLabelText<HTMLInputElement>("Time (optional)");
    expect(time.value).toBe("9:30 AM");
    expect(screen.getByRole("button", { name: "Due date Fri, Jan 15, 2027" })).toBeTruthy();
    await user.clear(time);
    await user.type(time, "10:00 am");
    await click(user, "Save");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocked.updateTaskAction).toHaveBeenCalledExactlyOnceWith(
      "task-1",
      expect.objectContaining({ dueDate: null, dueAt: "2027-01-15T01:00:00.000Z" }),
      "v1",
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
    // The message is drawn first. The button gets the focus back once it can be used again.
    const button = screen.getByRole("button", { name: "Add task" });
    await waitFor(() => expect(document.activeElement).toBe(button));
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

it("starts in the title of a task that took a moment to load", async () => {
  const response = deferred<{ ok: true; data: LoadedTask }>();
  mocked.loadTaskAction.mockReturnValue(response.promise);
  open("task-1");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));

  response.resolve({ ok: true, data: saved });
  const input = await title();
  expect(document.activeElement).toBe(input);
});

it("opens the calendar on a day, so the arrow keys work", async () => {
  const { user } = open();
  await title();
  screen.getByRole("button", { name: /Due date/ }).focus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(document.activeElement?.closest("[role=grid]")).toBeTruthy());
});

it("goes back to the date when the due date is removed", async () => {
  mocked.loadTaskAction.mockResolvedValue({ ok: true, data: saved });
  const { user } = open(saved.id);
  await title();
  await click(user, "Remove due date");
  const day = screen.getByRole("button", { name: /^Due date/ });
  expect(day.textContent).toBe("Choose a day");
  expect(document.activeElement).toBe(day);
});

describe("the time of a deadline", () => {
  const field = () => screen.findByLabelText<HTMLInputElement>("Time (optional)");
  const chosen = () => screen.getAllByRole("option", { selected: true }).map((row) => row.textContent);

  async function openSaved() {
    mocked.loadTaskAction.mockResolvedValue({ ok: true, data: saved });
    mocked.updateTaskAction.mockResolvedValue(ok);
    const { user } = open(saved.id);
    return { user, time: await field() };
  }
  const savedDueAt = () => (mocked.updateTaskAction.mock.calls[0][1] as { dueAt: string }).dueAt;

  it("doesn't save a time without AM or PM, and says what is missing", async () => {
    const { user, time } = await openSaved();
    await user.type(time, "9:30{Enter}");

    expect((await screen.findByRole("alert")).textContent).toBe("Add AM or PM: 9:30 AM or 9:30 PM.");
    expect(mocked.updateTaskAction).not.toHaveBeenCalled();
    expect(time.value).toBe("9:30");
    expect(document.activeElement).toBe(time);

    // The message goes away once the time can be read, before saving again.
    await user.type(time, " am");
    expect(screen.queryByRole("alert")).toBeNull();
    await click(user, "Save");
    // Tokyo is 9 hours ahead.
    await waitFor(() => expect(savedDueAt()).toBe("2027-01-15T00:30:00.000Z"));
  });

  it("shows how a time was read when the field is left", async () => {
    const { user, time } = await openSaved();
    await user.type(time, "21:30");
    await user.tab();
    expect(time.value).toBe("9:30 PM");
  });

  it("shows the same time in the field and in the columns", async () => {
    const { user, time } = await openSaved();
    await click(user, "Choose a time");
    // Opening the columns alone chooses nothing.
    expect(screen.queryAllByRole("option", { selected: true })).toEqual([]);
    expect(time.value).toBe("");

    await user.type(time, "11:59 pm");
    expect(chosen()).toEqual(["11", "59", "PM"]);
    await click(user, "AM", "option");
    expect(time.value).toBe("11:59 AM");
    await click(user, "Save");
    await waitFor(() => expect(savedDueAt()).toBe("2027-01-15T02:59:00.000Z"));
  });

  it.each(["Choose a time", "Remove due date"])("closes the columns with %j", async (button) => {
    const { user } = await openSaved();
    await click(user, "Choose a time");
    await click(user, button);
    expect(screen.queryByRole("listbox", { name: "Hour" })).toBeNull();
    expect((await title()).value).toBe("Essay");
  });

  it("only needs a tap on PM after a time without it", async () => {
    const { user, time } = await openSaved();
    await click(user, "Choose a time");
    await user.type(time, "9:30");
    await click(user, "PM", "option");
    expect(time.value).toBe("9:30 PM");
  });

  it("can be chosen with the keyboard alone", async () => {
    const { user, time } = await openSaved();
    await click(user, "Choose a time");
    screen.getByRole("listbox", { name: "Hour" }).focus();
    await user.keyboard("{ArrowDown}");
    expect(time.value).toBe("10:00 AM");
    await user.tab();
    await user.keyboard("{End}{ArrowDown}");
    await user.tab();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(time.value).toBe("10:59 PM");
  });
});

describe("the time columns while a save is on its way", () => {
  it("accept neither a tap nor a key, and work again when it failed", async () => {
    const response = deferred<Awaited<ReturnType<typeof actions.updateTaskAction>>>();
    mocked.loadTaskAction.mockResolvedValue({ ok: true, data: saved });
    mocked.updateTaskAction.mockReturnValue(response.promise);
    const { user } = open(saved.id);
    const time = await screen.findByLabelText<HTMLInputElement>("Time (optional)");
    await user.type(time, "9:30 am");
    await click(user, "Choose a time");
    await click(user, "Save");

    const hour = screen.getByRole("listbox", { name: "Hour" });
    expect(hour.tabIndex).toBe(-1);
    // userEvent does nothing inside a disabled fieldset. Browsers only do that for form fields.
    fireEvent.click(screen.getByRole("option", { name: "PM" }));
    expect(time.value).toBe("9:30 AM");
    fireEvent.keyDown(hour, { key: "ArrowDown" });
    expect(time.value).toBe("9:30 AM");

    response.resolve({ ok: false, error: "That didn't save." });
    await waitFor(() => expect(hour.tabIndex).toBe(0));
    await click(user, "PM", "option");
    expect(time.value).toBe("9:30 PM");
  });
});

describe("the due date on a short screen, such as a phone on its side", () => {
  const height = window.innerHeight;
  beforeEach(() => void (window.innerHeight = 375));
  afterEach(() => void (window.innerHeight = height));
  const day = () => screen.getByRole("button", { name: /^Due date/ });

  it("opens in a dialog of its own, and a chosen day closes it", async () => {
    mocked.loadTaskAction.mockResolvedValue({ ok: true, data: saved });
    mocked.updateTaskAction.mockResolvedValue(ok);
    const { user } = open(saved.id);
    await title();
    day().focus();
    await user.keyboard("{Enter}");

    const picker = screen.getByRole("dialog", { name: "Due date" });
    // A popover has no description. It would not fit on this screen.
    expect(picker.textContent).toContain("Choose a day.");
    expect(document.activeElement?.textContent).toBe("15");
    await user.keyboard("{ArrowRight}{Enter}");

    expect(screen.queryByRole("dialog", { name: "Due date" })).toBeNull();
    expect(day().textContent).toBe("Sat, Jan 16, 2027");
    await waitFor(() => expect(document.activeElement).toBe(day()));
    await click(user, "Save");
    expect(mocked.updateTaskAction.mock.calls[0][1]).toMatchObject({ dueDate: "2027-01-16" });
  });

  it("gives the focus back when it is closed without a choice", async () => {
    const { user, onClose } = open();
    await title();
    await user.click(day());
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "Due date" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(day()));
    expect(day().textContent).toBe("Choose a day");
    // Only the date picker closed, not the task.
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("tags", () => {
  it("does not save while a new tag is typed but not added", async () => {
    const { user, onClose } = open();
    await user.type(await title(), "Lab report");
    await user.type(screen.getByLabelText("New tag"), "Bio");
    await click(user, "Add task");

    expect((await screen.findByRole("alert")).textContent).toContain("Add tag");
    expect(document.activeElement).toBe(screen.getByLabelText("New tag"));
    expect(mocked.createTaskAction).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(screen.getByText("Discard your changes?")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps the keyboard focus after a tag is added with its button", async () => {
    mocked.createTagAction.mockResolvedValue({ ok: true, data: { id: "b", name: "Bio", colorToken: "info" } });
    const { user } = open();
    const name = screen.getByLabelText<HTMLInputElement>("New tag");
    await user.type(name, "Bio");
    await click(user, "Add tag");
    await waitFor(() => expect(name.value).toBe(""));
    expect(document.activeElement).toBe(name);
    expect(screen.getByText("Bio added and selected").getAttribute("role")).toBe("status");
  });

  it("takes no change to the name of a new tag while it is being added", async () => {
    const response = deferred<Awaited<ReturnType<typeof actions.createTagAction>>>();
    mocked.createTagAction.mockReturnValue(response.promise);
    const { user } = open();
    const name = screen.getByLabelText<HTMLInputElement>("New tag");
    await user.type(name, "Bio{Enter}");
    await user.type(name, "logy");
    expect(name.value).toBe("Bio");

    response.resolve({ ok: true, data: { id: "tag-bio", name: "Bio", colorToken: "neutral" } });
    await waitFor(() => expect(name.value).toBe(""));
    await waitFor(() => expect(name.readOnly).toBe(false));
    await user.type(name, "Art");
    expect(name.value).toBe("Art");
  });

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
