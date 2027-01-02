// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Toaster } from "@/components/ui/sonner";

const TIME = 10_000;
/** In steps, because each message takes its time from the render before. */
const wait = async (ms: number) => {
  for (let passed = 0; passed < ms; passed += 100) await act(() => vi.advanceTimersByTimeAsync(100));
};
const undo = () => screen.queryByRole("button", { name: "Undo" });
const focus = (element: HTMLElement) => act(() => element.focus());

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  render(
    <>
      <main id="main-content" tabIndex={-1}>
        <button type="button">Last button</button>
      </main>
      <Toaster />
    </>,
  );
  await act(async () => void toast("Note deleted", { duration: TIME, action: { label: "Undo", onClick: () => {} } }));
  await wait(200);
});
afterEach(async () => {
  toast.dismiss();
  await wait(1_000);
  cleanup();
  vi.useRealTimers();
});

it("a message stays while its button has the focus, and closes some time after that", async () => {
  const last = screen.getByRole("button", { name: "Last button" });
  await focus(last);
  await focus(undo()!);
  await wait(3 * TIME);
  expect(document.activeElement).toBe(undo());
  // The mouse only passes by.
  const list = undo()!.closest("ol")!;
  await act(async () => {
    list.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    list.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
  });
  // Another message comes and goes.
  await act(async () => void toast("Saved", { duration: 1_000 }));
  await wait(2 * TIME);
  expect(document.activeElement).toBe(undo());

  await focus(last);
  await wait(TIME + 1_000);
  expect(undo()).toBeNull();
  expect(document.activeElement).toBe(last);
});

it("without the focus, a message closes as before", async () => {
  await wait(TIME + 1_000);
  expect(undo()).toBeNull();
});

it.each([
  ["what had it before", false, "Last button"],
  ["the page, if that can't have it any more", true, null],
])("when a message closes with the focus in it, the focus goes to %s", async (_, isGone, name) => {
  const last = screen.getByRole<HTMLButtonElement>("button", { name: "Last button" });
  await focus(last);
  await focus(undo()!);
  last.disabled = isGone;
  await act(async () => undo()!.click());
  await wait(1_000);
  expect(undo()).toBeNull();
  expect(document.activeElement).toBe(name ? last : screen.getByRole("main"));
});
