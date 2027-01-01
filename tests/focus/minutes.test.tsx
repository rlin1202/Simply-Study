// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { StartForm } from "@/app/(app)/focus/start-form";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(cleanup);

const PROBLEM = "Enter a whole number from 5 to 90.";

function show(plannedLongBreakMinutes: number | null = null) {
  const onStart = vi.fn();
  const lengths = { plannedWorkMinutes: 25, plannedBreakMinutes: 5, plannedLongBreakMinutes };
  render(<StartForm note={null} taskOptions={[]} noteOptions={[]} week={[]} lengths={lengths} isPending={false} onStart={onStart} />);
  return { onStart, work: screen.getByLabelText("Work minutes") };
}

it("reads a wrong number out when Enter is pressed in its field", async () => {
  const { onStart, work } = show();
  await userEvent.clear(work);
  await userEvent.type(work, "3{Enter}");
  expect(screen.getByRole("alert").textContent).toBe(PROBLEM);
  expect(work.getAttribute("aria-describedby")).toBe(screen.getByText(PROBLEM).id);

  // Not again at every digit.
  await userEvent.type(work, "0");
  expect(screen.queryByText(PROBLEM)).toBeNull();
  await userEvent.type(work, "{Enter}");
  expect(onStart).toHaveBeenCalledOnce();
});

it("leaves the reading to the field when the focus moves there", async () => {
  const { work } = show();
  await userEvent.clear(work);
  await userEvent.click(screen.getByRole("button", { name: "Start focusing" }));
  expect(document.activeElement).toBe(work);
  expect(screen.getByText(PROBLEM)).toBeDefined();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("starts flowtime without looking at the lengths", async () => {
  const { onStart, work } = show();
  await userEvent.clear(work);
  await userEvent.click(screen.getByRole("button", { name: "Flowtime" }));
  expect(screen.queryByLabelText("Work minutes")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Start focusing" }));
  expect(onStart).toHaveBeenCalledExactlyOnceWith({ taskId: null, isFlowtime: true }, null);
});

it("sends the long break only while its box is ticked", async () => {
  const { onStart } = show(20);
  const start = () => userEvent.click(screen.getByRole("button", { name: "Start focusing" }));
  await start();
  expect(onStart.mock.lastCall![0]).toMatchObject({ plannedWorkMinutes: 25, plannedLongBreakMinutes: 20 });

  // A wrong length in a field that is gone must not stop the start.
  const long = screen.getByLabelText("Long break minutes");
  await userEvent.clear(long);
  await start();
  expect(onStart).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(long);
  await userEvent.click(screen.getByRole("checkbox", { name: "Long break after every 4th work phase" }));
  expect(screen.queryByLabelText("Long break minutes")).toBeNull();
  await start();
  expect(onStart.mock.lastCall![0]).toMatchObject({ plannedLongBreakMinutes: null });
});

it("takes over lengths that were changed in the settings meanwhile", async () => {
  const form = (work: number) => (
    <StartForm
      note={null}
      taskOptions={[]}
      noteOptions={[]}
      week={[]}
      lengths={{ plannedWorkMinutes: work, plannedBreakMinutes: 5, plannedLongBreakMinutes: null }}
      isPending={false}
      onStart={() => {}}
    />
  );
  const { rerender } = render(form(25));
  const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
  await userEvent.type(field("Break minutes"), "{Backspace}7");
  // Loading the page again without a change keeps what was typed.
  rerender(form(25));
  expect(field("Break minutes").value).toBe("7");
  rerender(form(50));
  expect(field("Work minutes").value).toBe("50");
});
