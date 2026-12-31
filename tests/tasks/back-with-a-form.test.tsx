// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EditCalendarDialog } from "@/app/(app)/calendar/edit-calendar-dialog";
import { EditTagDialog } from "@/app/(app)/settings/tags/edit-tag-dialog";
import { PlanDialog } from "@/app/(app)/tasks/plan-dialog";
import { TaskDialog } from "@/app/(app)/tasks/task-dialog";
import { backStepGone, hearBackBeforeNext } from "@/lib/back-step";

// The browser tests try this with Next.js and every form. Here only the history is real.
vi.mock("@/app/(app)/tasks/actions", () => ({
  createTaskAction: vi.fn(),
  updateTaskAction: vi.fn(),
  loadTaskAction: vi.fn(),
  createTagAction: vi.fn(),
}));
vi.mock("@/app/(app)/tasks/plan-actions", () => ({ savePlanAction: vi.fn(), deletePlanAction: vi.fn() }));

vi.mock("@/app/(app)/settings/tags/actions", () => ({ updateTagAction: vi.fn() }));
vi.mock("@/app/(app)/calendar/actions", () => ({ editCalendarAction: vi.fn() }));

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = () => Promise.resolve() as unknown as void;
  hearBackBeforeNext();
});
beforeEach(() => {
  history.pushState(null, "", "/notes");
  history.pushState(null, "", "/tasks");
});
afterEach(async () => {
  cleanup();
  await backStepGone();
});

const common = { timeZone: "America/New_York", returnFocus: () => {} };
const FORMS = [
  {
    name: "a new task",
    field: "Title",
    form: (close: () => void) => <TaskDialog {...common} taskId={null} tags={[]} onClose={close} onSaved={close} />,
  },
  {
    name: "planned time",
    field: "Start time",
    form: (close: () => void) => (
      <PlanDialog
        {...common}
        target={{ taskId: "essay", title: "Essay", planned: null }}
        day="2027-03-12"
        onClose={close}
        onSaved={close}
      />
    ),
  },
];

function Page({ form }: { form: (close: () => void) => React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(true);
  return isOpen && form(() => setIsOpen(false));
}

/** Presses Back, and waits until the browser has done it. */
async function goBack() {
  const done = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true, capture: true }));
  await act(async () => {
    history.back();
    await done;
  });
}
const question = () => screen.queryByRole("alertdialog", { name: "Discard your changes?" });

const EDITED = [
  {
    name: "a tag",
    form: (close: () => void) => (
      <EditTagDialog tag={{ id: "math", name: "Math", colorToken: "info" }} onClose={close} returnFocus={() => {}} />
    ),
  },
  {
    name: "a calendar",
    form: (close: () => void) => (
      <EditCalendarDialog
        calendar={{ id: "canvas", name: "Canvas", colorToken: "info", isVisible: true }}
        onClose={close}
        returnFocus={() => {}}
      />
    ),
  },
];

it.each(EDITED)("Back keeps a new name for $name and asks, but not for the old one", async ({ form }) => {
  render(<Page form={form} />);
  const user = userEvent.setup();
  const input = await screen.findByRole<HTMLInputElement>("textbox", { name: "Name", hidden: true });
  await user.type(input, "!");
  history.back();
  await waitFor(() => expect(question()).not.toBeNull());
  expect(input.value).toMatch(/!$/);
  await user.click(screen.getByRole("button", { name: "Keep editing" }));

  await user.type(input, "{Backspace}");
  history.back();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(question()).toBeNull();
  expect(location.pathname).toBe("/tasks");
});

describe.each(FORMS)("Back with $name open", ({ field, form }) => {
  const input = () => screen.findByRole<HTMLInputElement>("textbox", { name: field, hidden: true });

  it("keeps what was typed and asks", async () => {
    render(<Page form={form} />);
    const user = userEvent.setup();
    await user.clear(await input());
    await user.type(await input(), "11:15 PM");
    history.back();
    await waitFor(() => expect(question()).not.toBeNull());
    expect((await input()).value).toBe("11:15 PM");
    expect(location.pathname).toBe("/tasks");

    await user.click(screen.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await backStepGone();
    await goBack();
    expect(location.pathname).toBe("/notes");
  });

  it("closes an untouched form and takes its step away", async () => {
    render(<Page form={form} />);
    await input();
    history.back();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(location.pathname).toBe("/tasks");
    await backStepGone();
    await goBack();
    expect(location.pathname).toBe("/notes");
  });

  it("closes an open date picker before the form", async () => {
    render(<Page form={form} />);
    await input();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^(Due date|Day)/ }));
    await screen.findByRole("grid");
    history.back();
    await waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
    expect(question()).toBeNull();
    expect((await input()).isConnected).toBe(true);
  });
});
