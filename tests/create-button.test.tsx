// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { CreateButton } from "@/components/editor/create-button";

afterEach(cleanup);

it("explains a refusal and gives the focus back", async () => {
  const action = vi.fn(async () => "You have reached the limit of 1,000 notes.");
  const user = userEvent.setup();
  render(<CreateButton action={action} label="New note" />);

  await user.click(screen.getByRole("button", { name: "New note" }));
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog.textContent).toContain("You have reached the limit of 1,000 notes.");

  await user.click(screen.getByRole("button", { name: "OK" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "New note" }));
  expect(action).toHaveBeenCalledOnce();
});

it("doesn't claim to know what happened when the answer is lost", async () => {
  const user = userEvent.setup();
  render(<CreateButton action={() => Promise.reject(new Error("lost"))} label="New note" />);

  await user.click(screen.getByRole("button", { name: "New note" }));
  const dialog = await screen.findByRole("alertdialog", { name: "We didn't get an answer" });
  expect(dialog.textContent).toContain("It may have been created anyway.");
});
