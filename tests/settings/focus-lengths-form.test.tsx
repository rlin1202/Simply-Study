// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { setFocusLengthsAction } from "@/app/(app)/settings/preferences/actions";
import { FocusLengthsForm } from "@/app/(app)/settings/preferences/focus-lengths-form";

vi.mock("@/app/(app)/settings/preferences/actions", () => ({ setFocusLengthsAction: vi.fn() }));
const save = vi.mocked(setFocusLengthsAction);

afterEach(cleanup);

it("keeps what was typed when the server can't be reached, and saves on the next try", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  render(
    <FocusLengthsForm
      saved={{ plannedWorkMinutes: 25, plannedBreakMinutes: 5, plannedLongBreakMinutes: 15 }}
    />,
  );
  const work = screen.getByLabelText<HTMLInputElement>("Work minutes");
  await userEvent.clear(work);
  await userEvent.type(work, "50");
  const press = () => userEvent.click(screen.getByRole("button", { name: "Save" }));

  save.mockRejectedValueOnce(new Error("offline"));
  await press();
  expect(screen.getByRole("alert").textContent).toContain("Check your connection");
  expect(work.value).toBe("50");

  save.mockResolvedValueOnce({ ok: true });
  await press();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(save).toHaveBeenLastCalledWith({
    plannedWorkMinutes: 50,
    plannedBreakMinutes: 5,
    plannedLongBreakMinutes: 15,
  });
});
