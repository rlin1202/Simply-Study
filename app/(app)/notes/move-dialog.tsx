"use client";

import { cn } from "cn";
import { CheckIcon, CircleAlertIcon, FolderIcon, FolderMinusIcon, LoaderCircleIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormDialog } from "@/components/form-dialog";
import { Alert } from "@/components/ui/alert";
import { insetFocusRing } from "@/components/ui/styles";
import type { NoteFolder } from "@/db/queries/note-folders";
import { useIsOpen } from "@/lib/hooks/use-is-open";

/** Every folder as a button, and a press moves the note. */
export function MoveDialog({
  folders,
  folderId,
  onMove,
  onClose,
  returnFocus,
}: {
  folders: NoteFolder[];
  /** Where the note is now. */
  folderId: string | null;
  /** Resolves to what went wrong, or null. */
  onMove: (folder: NoteFolder | null) => Promise<string | null>;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const [moving, setMoving] = useState<{ to: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isOpen = useIsOpen();

  async function move(folder: NoteFolder | null) {
    if (moving) return;
    const to = folder?.id ?? null;
    if (to === folderId) return onClose();
    setError(null);
    setMoving({ to });
    const failure = await onMove(folder);
    // The dialog was closed, so the message goes where it can be seen.
    if (!isOpen()) return failure && toast.error(`Not moved. ${failure}`);
    if (!failure) return onClose();
    setError(failure);
    setMoving(null);
  }

  return (
    <FormDialog
      title="Move to a folder"
      description={
        folders.length > 0
          ? "A note can be in one folder or in none."
          : "You have no folders yet. Make one with “New folder” above your notes."
      }
      isDirty={false}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      {error && (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          {error}
        </Alert>
      )}
      <ul className="flex flex-col gap-2">
        {[null, ...folders].map((folder) => {
          const to = folder?.id ?? null;
          const isCurrent = to === folderId;
          const isBusy = moving !== null && moving.to === to;
          const Icon = isBusy ? LoaderCircleIcon : folder ? FolderIcon : FolderMinusIcon;
          return (
            <li key={to}>
              <button
                type="button"
                aria-current={isCurrent ? "true" : undefined}
                aria-busy={isBusy}
                onClick={() => void move(folder)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-start text-sm hover:bg-accent hover:text-accent-foreground aria-[current=true]:font-bold [&>svg]:size-4 [&>svg]:shrink-0",
                  insetFocusRing,
                )}
              >
                <Icon aria-hidden className={isBusy ? "motion-safe:animate-spin" : "text-muted-foreground"} />
                <span dir="auto" className="min-w-0 flex-1 wrap-anywhere">
                  {folder?.name ?? "No folder"}
                </span>
                {isCurrent && <CheckIcon aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
    </FormDialog>
  );
}
