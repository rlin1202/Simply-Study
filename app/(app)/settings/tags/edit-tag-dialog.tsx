"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormDialog } from "@/components/form-dialog";
import { focusHexField, TagColorField } from "@/components/tag-color-field";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Tag } from "@/db/queries/tasks";
import { actionError } from "@/lib/action-error";
import { changedFields } from "@/lib/changed-fields";
import { useIsOpen } from "@/lib/hooks/use-is-open";
import { LIMITS } from "@/lib/tasks/limits";
import { isTagColor } from "@/lib/tasks/tag-colors";

import { updateTagAction } from "./actions";

export function EditTagDialog({
  tag,
  onClose,
  returnFocus,
}: {
  tag: Tag;
  onClose: () => void;
  /** Called after closing. */
  returnFocus: () => void;
}) {
  const id = useId();
  // Kept as it was when the dialog opened, also if the list behind it loads again.
  const [opened] = useState({
    name: tag.name,
    colorToken: isTagColor(tag.colorToken) ? tag.colorToken : "neutral",
  });
  const [name, setName] = useState(opened.name);
  const [color, setColor] = useState<string>(opened.colorToken);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  const isOpen = useIsOpen();

  function refuse(problem: string) {
    if (isOpen()) setError(problem);
    // The dialog was closed, so the message goes where it can be seen.
    else toast.error(`Not saved: ${name.trim() || "your tag"}. ${problem}`);
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    // The field already says what is wrong.
    if (!isTagColor(color)) return focusHexField(`${id}-color`);
    setError(null);
    startSaving(async () => {
      try {
        const result = await updateTagAction(tag.id, changedFields(opened, { name, colorToken: color }));
        if (result.ok) {
          toast.success("Tag saved");
          if (isOpen()) onClose();
          return;
        }
        refuse(result.error);
      } catch (reason) {
        refuse(actionError(reason, "That tag didn't save. Check your connection and try again."));
      }
      document.getElementById(`${id}-name`)?.focus();
    });
  }

  return (
    <FormDialog
      title="Edit tag"
      description="Every task with this tag shows the change."
      isDirty={name !== opened.name || color !== opened.colorToken}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <form noValidate onSubmit={save} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            // What is typed now would be lost when the dialog closes. Disabled would lose the focus.
            readOnly={isSaving}
            maxLength={LIMITS.tagName}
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
        <div className="flex flex-wrap gap-3">
          <TagColorField
            id={`${id}-color`}
            value={color}
            onChange={setColor}
            tagName={name}
            disabled={isSaving}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" aria-busy={isSaving}>
            {isSaving && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </form>
    </FormDialog>
  );
}
