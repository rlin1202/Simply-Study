"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NoteFolder } from "@/db/queries/note-folders";
import { actionError } from "@/lib/action-error";
import { useIsOpen } from "@/lib/hooks/use-is-open";
import { MAX_FOLDER_NAME } from "@/lib/notes/draft";

import { createFolderAction, renameFolderAction } from "./organize-actions";

/** Names a new folder, or renames `folder`. */
export function FolderDialog({
  folder,
  onClose,
  onSaved,
  returnFocus,
}: {
  folder?: NoteFolder;
  onClose: () => void;
  /** Called after closing with the folder as it is now. */
  onSaved?: (folder: NoteFolder) => void;
  returnFocus: () => void;
}) {
  const id = useId();
  // Kept as it was when the dialog opened, also if the page behind it loads again.
  const [openedName] = useState(folder?.name ?? "");
  const [name, setName] = useState(openedName);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  const isOpen = useIsOpen();

  function refuse(problem: string) {
    if (isOpen()) setError(problem);
    // The dialog was closed, so the message goes where it can be seen.
    else toast.error(`Not saved: ${name.trim() || "your folder"}. ${problem}`);
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    // The button stays enabled, because disabling it would drop the keyboard focus.
    if (isSaving) return;
    // Sending the old name would undo a change from another tab.
    if (folder && name === openedName) return onClose();
    setError(null);
    startSaving(async () => {
      try {
        const result = folder ? await renameFolderAction(folder.id, name) : await createFolderAction(name);
        if (result.ok) {
          toast.success(folder ? "Folder renamed" : "Folder added");
          if (!isOpen()) return;
          onClose();
          return onSaved?.(result.data ?? { id: folder!.id, name: name.trim() });
        }
        refuse(result.error);
      } catch (reason) {
        refuse(actionError(reason, "The folder didn't save. Check your connection and try again."));
      }
      document.getElementById(`${id}-name`)?.focus();
    });
  }

  return (
    <FormDialog
      title={folder ? "Rename folder" : "New folder"}
      description={folder ? "Its notes stay in it." : "A note can be in one folder or in none."}
      isDirty={name !== openedName}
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
            maxLength={MAX_FOLDER_NAME}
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
            {folder ? "Save" : "Add folder"}
          </Button>
        </DialogFooter>
      </form>
    </FormDialog>
  );
}
