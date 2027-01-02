import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { actionError } from "@/lib/action-error";
import { useIsOpen } from "@/lib/hooks/use-is-open";
import { useLeaveWarning } from "@/lib/hooks/use-leave-warning";

import type { ActionError, Result } from "./result";

/**
 * Saves the form of a card, a question or a quiz, which stays open until the server has answered. It can be
 * saved to go on with an empty one, and keeps its text and the focus when something is refused.
 */
export function useTextForm({
  noun,
  isNew,
  send,
  focusOn,
  onClose,
  onNext,
}: {
  /** What is saved, such as "Card". */
  noun: string;
  isNew: boolean;
  send: () => Promise<Result>;
  /** Focuses this field, or the first one for null. */
  focusOn: (field: string | null) => void;
  onClose: () => void;
  /** Empties the form for the next one. */
  onNext: () => void;
}) {
  const [error, setError] = useState<ActionError | null>(null);
  const [isSaving, startSaving] = useTransition();
  const isOpen = useIsOpen();
  useLeaveWarning(isSaving);
  const submittedFrom = useRef<HTMLElement | null>(null);
  /** Set after saving one of several, until the first field of the next has the focus. */
  const startsNext = useRef(false);

  function save(goesOn: boolean) {
    if (isSaving) return;
    const refuse = (problem: ActionError) => {
      if (isOpen()) setError(problem);
      // The form was closed, so the message goes where it can be seen.
      else toast.error(`The ${noun.toLowerCase()} wasn't saved. ${problem.error}`);
    };
    setError(null);
    submittedFrom.current = document.activeElement as HTMLElement | null;
    startSaving(async () => {
      try {
        const result = await send();
        if (!result.ok) return refuse(result);
        toast.success(`${noun} ${isNew ? "added" : "saved"}`);
        if (!isOpen()) return;
        if (!goesOn) return onClose();
        onNext();
        startsNext.current = true;
      } catch (reason) {
        const problem = actionError(reason, "That didn't save. Check your connection and try again.");
        refuse({ ok: false, error: problem });
      }
    });
  }

  const latestFocusOn = useRef(focusOn);
  useEffect(() => {
    latestFocusOn.current = focusOn;
  });
  useEffect(() => {
    // A disabled field cannot take focus, so wait until saving has ended.
    if (isSaving) return;
    if (startsNext.current) latestFocusOn.current(null);
    startsNext.current = false;
    if (error?.field) latestFocusOn.current(error.field);
    // Disabling the fields took the focus from the button.
    else if (error && document.activeElement === document.body) submittedFrom.current?.focus();
  }, [error, isSaving]);

  return { error, isSaving, save, clearError: () => setError(null) };
}
