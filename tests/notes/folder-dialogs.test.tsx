// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { FolderDialog } from "@/app/(app)/notes/folder-dialog";
import { MoveDialog } from "@/app/(app)/notes/move-dialog";
import { createFolderAction, renameFolderAction } from "@/app/(app)/notes/organize-actions";

vi.mock("@/app/(app)/notes/organize-actions", () => ({ createFolderAction: vi.fn(), renameFolderAction: vi.fn() }));

const folder = { id: "folder-1", name: "Biology" };
beforeEach(() => void vi.resetAllMocks());
afterEach(cleanup);

it("a folder whose name wasn't changed isn't renamed, which would undo a new name from another tab", async () => {
  const onClose = vi.fn();
  render(<FolderDialog folder={folder} onClose={onClose} returnFocus={() => {}} />);
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(onClose).toHaveBeenCalledOnce();
  expect(renameFolderAction).not.toHaveBeenCalled();
});

it.each([
  { way: "saved", answer: { ok: true as const, data: folder }, message: "Folder added" },
  { way: "refused", answer: { ok: false as const, error: "Too many." }, message: "Not saved: Biology. Too many." },
])("a dialog that was closed leaves the page alone once it is $way, and says so", async ({ answer, message }) => {
  const { promise, resolve } = Promise.withResolvers<typeof answer>();
  vi.mocked(createFolderAction).mockReturnValue(promise as ReturnType<typeof createFolderAction>);
  const said = [vi.spyOn(toast, "success"), vi.spyOn(toast, "error")];
  const [onClose, onSaved] = [vi.fn(), vi.fn()];
  const { unmount } = render(<FolderDialog onClose={onClose} onSaved={onSaved} returnFocus={() => {}} />);
  await userEvent.type(screen.getByLabelText("Name"), "Biology");
  await userEvent.click(screen.getByRole("button", { name: "Add folder" }));
  unmount();
  resolve(answer);
  await waitFor(() => expect(said.flatMap(({ mock }) => mock.calls)).toEqual([[message]]));
  expect(onClose).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});

it("a note that was moved doesn't close the dialog that was opened after its own", async () => {
  const { promise, resolve } = Promise.withResolvers<null>();
  const onClose = vi.fn();
  const { unmount } = render(
    <MoveDialog folders={[folder]} folderId={null} onMove={() => promise} onClose={onClose} returnFocus={() => {}} />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Biology" }));
  unmount();
  resolve(null);
  await promise;
  await new Promise(setImmediate);
  expect(onClose).not.toHaveBeenCalled();
});
