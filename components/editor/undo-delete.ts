import { toast } from "sonner";

import { actionError } from "@/lib/action-error";
import type { UndoDelete } from "@/lib/autosave/autosaver";

import { focusOnReturn, stopWaiting } from "./list-focus";

export type RestoreResult = "restored" | "gone" | "signed-out";

/** Reading a message and reaching its button takes longer than the usual 4 seconds. */
const UNDO_TIME = 10_000;

type Deleted = {
  /** For the messages, for example "Note". */
  name: string;
  /** Whether the server had it. */
  wasSaved: boolean;
  /** From Autosaver.delete, if it was open. */
  editor: UndoDelete | null;
  restore: () => Promise<RestoreResult>;
  /** The element in the list that gets the focus once it is back. */
  focusId: string;
};

/** Says that something was deleted, and offers to undo it. If Undo fails, it can be pressed again. */
export function offerUndo(deleted: Deleted) {
  const { name, wasSaved, editor } = deleted;
  const canUndo = wasSaved || editor?.hasUnsaved;
  toast.success(`${name} deleted`, canUndo ? undoButton(deleted) : undefined);
}

const undoButton = (deleted: Deleted) => ({
  duration: UNDO_TIME,
  action: { label: "Undo", onClick: () => void undo(deleted) },
});

async function undo(deleted: Deleted) {
  const { name, wasSaved, editor, restore, focusId } = deleted;
  focusOnReturn(focusId);
  const fail = (reason: string, canRetry: boolean) => {
    stopWaiting();
    toast.error(`The ${name.toLowerCase()} is still deleted. ${reason}`, canRetry ? undoButton(deleted) : { duration: UNDO_TIME });
  };

  if (wasSaved) {
    let result: RestoreResult;
    try {
      result = await restore();
    } catch (error) {
      return fail(actionError(error, "Check your connection and try again."), true);
    }
    if (result === "signed-out") return fail("Sign in again in another tab, then try again.", true);
    if (result === "gone") return fail("It can't be brought back any more.", false);
  }
  editor?.putBack();
  // Only other tabs hear of a change by themselves. UnsavedDrafts listens for this.
  window.dispatchEvent(new StorageEvent("storage"));
  toast.success(`${name} restored`);
}
