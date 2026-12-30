import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import type { Reminder } from "@/db/queries/own-reminders";
import { actionError } from "@/lib/action-error";
import { followUndo } from "@/lib/focus-after-undo";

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

/**
 * Marks one time of a reminder as done, and offers to undo it. `onUndo` is called when Undo is
 * pressed, before anything has changed.
 */
export async function finish(
  { id, title }: Named,
  due: Date,
  onUndo = () => {},
): Promise<string | null> {
  const problem = await problemOf(() => finishReminderAction(id, due));
  if (problem) return problem;
  const undo = async () => {
    onUndo();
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
  /** The Done button that Undo is bringing back, which gets the focus. */
  const restored = useRef<{ button: string; focus: (id: string) => void } | null>(null);
  useEffect(() => {
    const back = restored.current;
    if (!back || !document.getElementById(back.button)) return;
    restored.current = null;
    back.focus(back.button);
  });
  return {
    error,
    setError,
    savingId: isSaving ? savingId : null,
    /** `button` is the id of the one that was pressed. */
    finish(reminder: Named, due: Date, button: string) {
      if (isSaving) return;
      setError(null);
      setSavingId(reminder.id);
      const onUndo = () => {
        restored.current = { button, focus: followUndo() };
      };
      startSaving(async () => setError(await finish(reminder, due, onUndo)));
    },
  };
}
