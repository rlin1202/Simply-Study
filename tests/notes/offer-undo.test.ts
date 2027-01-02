// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

import { offerUndo, type RestoreResult } from "@/components/editor/undo-delete";

type Message = { text: string; options?: { duration: number; action?: { label: string; onClick: () => void } } };
const shown = vi.hoisted(() => ({ success: [] as Message[], error: [] as Message[] }));
vi.mock("sonner", () => ({
  toast: {
    success: (text: string, options?: Message["options"]) => void shown.success.push({ text, options }),
    error: (text: string, options?: Message["options"]) => void shown.error.push({ text, options }),
  },
}));
// Only Next.js can tell that the app was updated.
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));

beforeEach(() => {
  shown.success = [];
  shown.error = [];
});

const note = (restore: () => Promise<RestoreResult>, extra = {}) =>
  offerUndo({ name: "Note", wasSaved: true, editor: null, focusId: "note", restore, ...extra });
const pressUndo = (message?: Message) => message!.options!.action!.onClick();
const settled = () => vi.waitFor(() => expect(shown.success.length + shown.error.length).toBeGreaterThan(1));

it("brings back the note first and then the text that was never saved", async () => {
  const order: string[] = [];
  const heard = vi.fn();
  window.addEventListener("storage", heard, { once: true });
  note(async () => (order.push("server"), "restored"), { editor: { hasUnsaved: true, putBack: () => order.push("browser") } });
  expect(shown.success[0]).toMatchObject({ text: "Note deleted", options: { duration: 10_000 } });
  pressUndo(shown.success[0]);
  await settled();
  expect(shown.success[1].text).toBe("Note restored");
  expect(order).toEqual(["server", "browser"]);
  // The list looks again for text that only this browser has.
  expect(heard).toHaveBeenCalledOnce();
});

it.each<[string, () => Promise<RestoreResult>, string]>([
  ["without a connection", () => Promise.reject(new TypeError("Failed to fetch")), "Check your connection"],
  ["when signed out", async () => "signed-out", "Sign in again"],
])("says so when Undo fails %s, and it can be pressed again", async (_, fails, reason) => {
  const restore = vi.fn(fails);
  const putBack = vi.fn();
  note(restore, { editor: { hasUnsaved: true, putBack } });
  pressUndo(shown.success[0]);
  await settled();
  expect(shown.error[0].text).toContain("The note is still deleted.");
  expect(shown.error[0].text).toContain(reason);
  expect(putBack).not.toHaveBeenCalled();

  restore.mockResolvedValueOnce("restored");
  pressUndo(shown.error[0]);
  await vi.waitFor(() => expect(shown.success[1]?.text).toBe("Note restored"));
  expect(putBack).toHaveBeenCalledOnce();
});

it("offers no second try for one that is really gone", async () => {
  note(async () => "gone");
  pressUndo(shown.success[0]);
  await settled();
  expect(shown.error[0].text).toContain("It can't be brought back any more.");
  expect(shown.error[0].options?.action).toBeUndefined();
});

it("offers nothing for a page on which nothing was written, and the browser's copy for text that never arrived", async () => {
  const restore = vi.fn();
  note(restore, { wasSaved: false, editor: { hasUnsaved: false, putBack: vi.fn() } });
  expect(shown.success[0]).toEqual({ text: "Note deleted", options: undefined });

  const putBack = vi.fn();
  note(restore, { wasSaved: false, editor: { hasUnsaved: true, putBack } });
  pressUndo(shown.success[1]);
  await vi.waitFor(() => expect(putBack).toHaveBeenCalledOnce());
  expect(restore).not.toHaveBeenCalled();
});
