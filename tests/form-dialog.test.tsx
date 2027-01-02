// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { FormDialog } from "@/components/form-dialog";

vi.mock("@/lib/back-step", () => ({ addBackStep: (onBack: () => boolean) => void (pressBack = onBack) }));
let pressBack: () => boolean;
// jsdom has no layout.
Element.prototype.scrollIntoView = () => {};
afterEach(cleanup);

const escape = () =>
  void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
const isOpen = (name: string) => screen.queryByRole("dialog", { name }) !== null;

function Forms() {
  const [open, setOpen] = useState(["Task"]);
  const close = (name: string) => () => setOpen((before) => before.filter((one) => one !== name));
  if (!open.includes("Task")) return null;
  return (
    <FormDialog title="Task" description="Below" isDirty={false} onClose={close("Task")} returnFocus={() => {}}>
      <button onClick={() => setOpen(["Task", "Link"])}>Open</button>
      {open.includes("Link") && (
        <FormDialog title="Link" description="Above" isDirty={false} onClose={close("Link")} returnFocus={() => {}}>
          Address
        </FormDialog>
      )}
    </FormDialog>
  );
}

it.each([
  ["Escape", escape],
  ["Back", () => void pressBack()],
])("%s closes only the upper form, also in the moment when that opens", async (_, press) => {
  render(<Forms />);
  // Radix moves the focus first, and only then hears of the new layer.
  const pressed = new Promise<void>((done) => {
    document.addEventListener("focusin", function first(event) {
      if (!screen.getByRole("dialog", { name: "Link" }).contains(event.target as Node)) return;
      document.removeEventListener("focusin", first);
      press();
      done();
    });
  });
  await userEvent.click(screen.getByRole("button", { name: "Open" }));
  await pressed;
  await waitFor(() => expect(isOpen("Link")).toBe(false));
  expect(isOpen("Task")).toBe(true);

  await act(async () => press());
  expect(isOpen("Task")).toBe(false);
});
