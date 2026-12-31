// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { StartForm } from "@/app/(app)/focus/start-form";

afterEach(cleanup);

const PROBLEM = "Enter a whole number from 5 to 90.";

function show() {
  const onStart = vi.fn();
  render(<StartForm note={null} taskOptions={[]} noteOptions={[]} week={[]} isPending={false} onStart={onStart} />);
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
