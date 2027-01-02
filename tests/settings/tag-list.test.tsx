// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import * as actions from "@/app/(app)/settings/tags/actions";
import { TagList } from "@/app/(app)/settings/tags/tag-list";

// The actions have their own tests against the database. Here only the screen is under test.
vi.mock("@/app/(app)/settings/tags/actions", () => ({
  updateTagAction: vi.fn(),
  deleteTagAction: vi.fn(),
}));

const mocked = vi.mocked(actions);
const math = { id: "tag-math", name: "Math", colorToken: "info", taskCount: 2 };
const art = { id: "tag-art", name: "Art", colorToken: "neutral", taskCount: 0 };

beforeAll(() => {
  // Radix measures elements, which jsdom does not support.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });

it("saves a new name, closes and returns to the edit button", async () => {
  mocked.updateTagAction.mockResolvedValue({ ok: true });
  const user = userEvent.setup();
  render(<TagList tags={[math]} />);

  await user.click(button("Edit Math"));
  await user.clear(screen.getByLabelText("Name"));
  await user.type(screen.getByLabelText("Name"), "Algebra{Enter}");

  expect(mocked.updateTagAction).toHaveBeenCalledExactlyOnceWith("tag-math", {
    name: "Algebra",
  });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(document.activeElement).toBe(button("Edit Math"));
});

it("keeps the dialog and the text when the name is taken", async () => {
  mocked.updateTagAction.mockResolvedValue({ ok: false, error: "You already have it." });
  const user = userEvent.setup();
  render(<TagList tags={[math]} />);

  await user.click(button("Edit Math"));
  await user.type(screen.getByLabelText("Name"), "s{Enter}");

  expect((await screen.findByRole("alert")).textContent).toBe("You already have it.");
  expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Maths");
});

it("saves a color of its own, but never an unfinished code", async () => {
  mocked.updateTagAction.mockResolvedValue({ ok: true });
  const user = userEvent.setup();
  render(<TagList tags={[math]} />);

  await user.click(button("Edit Math"));
  await user.click(button("Color Blue"));
  const code = screen.getByLabelText<HTMLInputElement>("Hex code");
  await user.clear(code);
  await user.type(code, "7c3a");
  await user.click(button("Save"));

  expect(mocked.updateTagAction).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("Use 6 digits");
  expect(document.activeElement).toBe(code);

  await user.type(code, "ed");
  await user.click(button("Save"));
  expect(mocked.updateTagAction).toHaveBeenCalledExactlyOnceWith("tag-math", {
    colorToken: "#7c3aed",
  });
});

it("says how many tasks use a tag before it deletes", async () => {
  mocked.deleteTagAction.mockResolvedValue({ ok: true });
  const user = userEvent.setup();
  render(<TagList tags={[art, math]} />);

  await user.click(button("Delete Art"));
  expect(screen.getByRole("alertdialog").textContent).toContain("No task uses “Art”.");
  await user.click(button("Cancel"));
  expect(mocked.deleteTagAction).not.toHaveBeenCalled();

  await user.click(button("Delete Math"));
  expect(screen.getByRole("alertdialog").textContent).toContain("removed from 2 tasks");
  await user.click(button("Delete"));
  expect(mocked.deleteTagAction).toHaveBeenCalledExactlyOnceWith("tag-math");
});

it("explains where tags come from when there are none", () => {
  render(<TagList tags={[]} />);

  expect(screen.getByRole("heading", { name: "No tags yet" })).toBeTruthy();
});

it("shows why a tag wasn't deleted until the next try", async () => {
  mocked.deleteTagAction.mockResolvedValueOnce({ ok: false, error: "It is gone." });
  const user = userEvent.setup();
  render(<TagList tags={[math]} />);

  await user.click(button("Delete Math"));
  await user.click(button("Delete"));
  expect((await screen.findByRole("alert")).textContent).toBe("It is gone.");

  mocked.deleteTagAction.mockResolvedValue({ ok: true });
  await user.click(button("Delete Math"));
  await user.click(button("Delete"));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("gives the focus back to the button when deleting fails after a while", async () => {
  let refuse!: () => void;
  mocked.deleteTagAction.mockReturnValue(
    new Promise((resolve) => (refuse = () => resolve({ ok: false, error: "It is gone." }))),
  );
  const user = userEvent.setup();
  render(<TagList tags={[math]} />);

  await user.click(button("Delete Math"));
  await user.click(button("Delete"));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  // A second delete has to wait for the first.
  await user.click(button("Delete Math"));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  refuse();
  await screen.findByRole("alert");
  expect(document.activeElement).toBe(button("Delete Math"));
});
