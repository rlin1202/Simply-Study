import { useState, useTransition } from "react";
import { toast } from "sonner";

import type { Reminder } from "@/db/queries/own-reminders";
import { actionError } from "@/lib/action-error";

import type { ActionResult } from "../tasks/actions";
import { finishReminderAction, unfinishReminderAction } from "./actions";

const UNREACHABLE = "That didn't save. Check your connection and try again.";
/** Reading a message and reaching its button takes longer than the usual 4 seconds. */
const UNDO_TIME = 10_000;

type Named = Pick<Reminder, "id" | "title">;

/** Runs an action and returns what went wrong, or null. */
export async function problemOf(action: () => Promise<ActionResult>): Promise<string | null> {
  try {
    const result = await action();
    return result.ok ? null : result.error;
  } catch (reason) {
    return actionError(reason, UNREACHABLE);
  }
}

/** Marks one time of a reminder as done, and offers to undo it. */
export async function finish({ id, title }: Named, due: Date): Promise<string | null> {
  const problem = await problemOf(() => finishReminderAction(id, due));
  if (problem) return problem;
  const undo = async () => {
    const failure = await problemOf(() => unfinishReminderAction(id, due));
    // The list may be gone by now, so the answer goes where the button was.
    if (failure) toast.error(failure, { duration: UNDO_TIME });
    else toast.success(`Undone: ${title}`);
  };
  toast.success(`Done: ${title}`, { action: { label: "Undo", onClick: undo }, duration: UNDO_TIME });
  return null;
}

/** For a list with Done buttons: which one is being saved, and what went wrong with the last one. */
export function useFinish() {
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  return {
    error,
    setError,
    savingId: isSaving ? savingId : null,
    finish(reminder: Named, due: Date) {
      if (isSaving) return;
      setError(null);
      setSavingId(reminder.id);
      startSaving(async () => setError(await finish(reminder, due)));
    },
  };
}
