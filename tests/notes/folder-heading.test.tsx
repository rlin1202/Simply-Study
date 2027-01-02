// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { toast } from "sonner";
import { afterEach, expect, it, vi } from "vitest";

import { FolderHeading } from "@/app/(app)/notes/folder-heading";
import { deleteFolderAction } from "@/app/(app)/notes/organize-actions";

const replace = vi.hoisted(() => vi.fn());
vi.mock("@/app/(app)/notes/organize-actions", () => ({ deleteFolderAction: vi.fn(), renameFolderAction: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ replace }) }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const page = (mode: "visible" | "hidden") => (
  <Activity mode={mode}>
    <FolderHeading id="heading" folder={{ id: "folder", name: "Biology", noteCount: 2 }} />
  </Activity>
);

it.each([
  ["is refused", (answer: PromiseWithResolvers<never>) => answer.resolve({ ok: false, error: "You're signed out." } as never), "You're signed out."],
  ["gets lost", (answer: PromiseWithResolvers<never>) => answer.reject(new TypeError("Failed to fetch")), "The folder wasn't deleted."],
])("a delete that %s after the student has left says so where they are now", async (_, end, message) => {
  const answer = Promise.withResolvers<never>();
  vi.mocked(deleteFolderAction).mockReturnValue(answer.promise);
  const said = vi.spyOn(toast, "error");
  const { rerender } = render(page("visible"));
  await userEvent.click(screen.getByRole("button", { name: "Delete Biology" }));
  await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
  rerender(page("hidden"));
  await act(async () => end(answer));
  expect(said).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(message));
  expect(replace).not.toHaveBeenCalled();
  // An old error must not wait there for when they come back.
  rerender(page("visible"));
  expect(screen.queryByText(message, { exact: false })).toBeNull();
});
