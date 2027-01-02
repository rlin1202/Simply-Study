"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { actionError } from "@/lib/action-error";
import { useIsOpen } from "@/lib/hooks/use-is-open";

import type { Result } from "./result";

/** Names something new, or renames something that is there. */
export function NameDialog({
  title,
  description,
  currentName = "",
  maxLength,
  submitLabel,
  savedMessage,
  save: send,
  onClose,
  onSaved,
  returnFocus,
}: {
  title: string;
  description: string;
  /** Left out for something new. */
  currentName?: string;
  maxLength: number;
  submitLabel: string;
  savedMessage: string;
  save: (name: string) => Promise<Result>;
  onClose: () => void;
  /** Called after closing. */
  onSaved?: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  // Kept as it was when the dialog opened, also if the page behind it loads again.
  const [openedName] = useState(currentName);
  const [name, setName] = useState(openedName);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  const isOpen = useIsOpen();

  function refuse(problem: string) {
    if (isOpen()) setError(problem);
    // The dialog was closed, so the message goes where it can be seen.
    else toast.error(`Not saved: ${name.trim() || "the name"}. ${problem}`);
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    // The button stays enabled, because disabling it would drop the keyboard focus.
    if (isSaving) return;
    // Sending the old name would undo a change from another tab.
    if (openedName && name === openedName) return onClose();
    setError(null);
    startSaving(async () => {
      try {
        const result = await send(name);
        if (result.ok) {
          toast.success(savedMessage);
          if (!isOpen()) return;
          onClose();
          return onSaved?.();
        }
        refuse(result.error);
      } catch (reason) {
        refuse(actionError(reason, "That didn't save. Check your connection and try again."));
      }
      document.getElementById(`${id}-name`)?.focus();
    });
  }

  return (
    <FormDialog
      title={title}
      description={description}
      isDirty={name !== openedName}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <form noValidate onSubmit={save} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            dir="auto"
            value={name}
            onChange={(event) => setName(event.target.value)}
            // What is typed now would be lost when the dialog closes. Disabled would lose the focus.
            readOnly={isSaving}
            maxLength={maxLength}
            autoComplete="off"
            aria-invalid={error !== null}
            aria-describedby={error ? `${id}-error` : undefined}
          />
          {error && (
            <p id={`${id}-error`} role="alert" className="text-sm text-status-danger">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" aria-busy={isSaving}>
            {isSaving && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
            {submitLabel}
          </Button>
        </DialogFooter>
      </form>
    </FormDialog>
  );
}
