// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/tasks/actions";

vi.mock("@/app/(app)/tasks/actions", () => ({
  createTaskAction: vi.fn(),
  updateTaskAction: vi.fn(),
  createTagAction: vi.fn(),
}));
const { createTaskAction, updateTaskAction } = vi.mocked(actions);
const EDITOR = "@/app/(app)/tasks/description-editor";

beforeAll(() => {
  // Radix and ProseMirror measure elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => Promise.resolve() as unknown as void;
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  document.elementFromPoint = () => null;
});
beforeEach(() => {
  vi.resetAllMocks();
  // The form remembers the loaded editor, so each test starts with a new copy of it.
  vi.resetModules();
});
afterEach(() => {
  cleanup();
  vi.doUnmock(EDITOR);
  vi.useRealTimers();
});

/** A table, an image, numbers that don't go up and a star as a bullet: the editor would write some of it differently. */
const MARKDOWN = "* one\n* two\n\n1. a\n   * b\n| x | y |\n|---|---|\n![plan](https://example.org/plan.png)\n__init__  ";

async function open(descriptionMd: string | null) {
  const { TaskForm } = await import("@/app/(app)/tasks/task-form");
  const [onDirty, onSaved] = [vi.fn(), vi.fn()];
  const task = descriptionMd === null ? null : {
    id: "task-1", title: "Essay", descriptionMd, status: "todo" as const, priority: "none" as const,
    dueDate: null, dueAt: null, tagIds: [], checklist: [], version: "v1", planned: [], studied: null,
  };
  render(<TaskForm task={task} tags={[]} timeZone="UTC" onDirty={onDirty} onSaved={onSaved} />);
  return { onDirty, onSaved, user: userEvent.setup() };
}
const field = () => screen.getByRole("textbox", { name: "Description" });
const editor = () =>
  waitFor(() => {
    expect(field().getAttribute("contenteditable")).toBe("true");
    return field();
  });

it("saves a description that nobody touched exactly as it was, also after a failed try", async () => {
  updateTaskAction.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ok: true, data: undefined });
  const { user, onDirty, onSaved } = await open(MARKDOWN);
  await editor();
  await user.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText(/That didn't save/);
  await editor();
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());

  const sent = updateTaskAction.mock.calls.map(([, values]) => (values as { descriptionMd: string }).descriptionMd);
  expect(sent).toEqual([MARKDOWN, MARKDOWN]);
  expect(onDirty).not.toHaveBeenCalled();
});

it("can't be changed while it is being saved, and can after that failed", async () => {
  const answer = Promise.withResolvers<never>();
  updateTaskAction.mockReturnValue(answer.promise);
  const { user } = await open("Draft");
  await editor();
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(field().getAttribute("contenteditable")).toBe("false"));
  answer.reject(new Error("offline"));
  await editor();
});

it("points at the description when the server refuses it, and keeps the text", async () => {
  const error = "Keep the description to 20,000 characters";
  updateTaskAction.mockResolvedValue({ ok: false, error, field: "descriptionMd" });
  const { user, onSaved } = await open("Far too long");
  await editor();
  await user.click(screen.getByRole("button", { name: "Save" }));

  const message = await screen.findByText(error);
  const text = await editor();
  await waitFor(() => expect(document.activeElement).toBe(text));
  expect(text.getAttribute("aria-invalid")).toBe("true");
  expect(text.getAttribute("aria-describedby")).toBe(message.id);
  expect(text.textContent).toBe("Far too long");
  expect(onSaved).not.toHaveBeenCalled();
});

it("falls back to a plain field when the editor can't load", async () => {
  vi.doMock(EDITOR, () => {
    throw new Error("offline");
  });
  createTaskAction.mockResolvedValue({ ok: true, data: undefined });
  const { user, onDirty, onSaved } = await open(null);
  // The student was there first, and must be able to go on.
  act(() => field().focus());
  await screen.findByText(/formatting buttons didn't load/);
  const plain = field() as HTMLTextAreaElement;
  await waitFor(() => expect(document.activeElement).toBe(plain));
  await user.type(plain, "- [[ ] Bring *goggles*");
  expect(onDirty).toHaveBeenCalledWith(true);
  await user.type(screen.getByLabelText("Title"), "Lab");
  await user.click(screen.getByRole("button", { name: "Add task" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(createTaskAction).toHaveBeenCalledWith(expect.objectContaining({ descriptionMd: "- [ ] Bring *goggles*" }));
});

it("stops waiting for an editor that never comes, and then stays as it is", async () => {
  const arrives = Promise.withResolvers<object>();
  vi.doMock(EDITOR, () => arrives.promise);
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await open("Draft");
  expect(field().textContent).toBe("Draft");
  expect(field().getAttribute("aria-readonly")).toBe("true");
  await act(() => vi.advanceTimersByTimeAsync(6_000));
  const plain = field() as HTMLTextAreaElement;
  expect(plain.value).toBe("Draft");
  // Changing the field now would take the cursor from someone who writes.
  await act(async () => {
    arrives.resolve({ DescriptionEditor: () => null });
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(field()).toBe(plain);
});
