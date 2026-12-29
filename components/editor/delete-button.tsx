"use client";

import { LoaderCircleIcon, Trash2Icon } from "lucide-react";
import { useRef, useState, useTransition } from "react";

import { Alert } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/** Asks first, and stays open with a message if deleting fails. */
export function DeleteButton({
  noun,
  onDelete,
}: {
  noun: string;
  /** Deletes the item and leaves its page. */
  onDelete: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [isDeleting, startDeleting] = useTransition();
  const isDeleted = useRef(false);

  function confirm(event: React.MouseEvent) {
    // The dialog would close before the answer is known.
    event.preventDefault();
    // The button stays enabled, because disabling it would drop the keyboard focus.
    if (isDeleting) return;
    startDeleting(async () => {
      try {
        await onDelete();
        isDeleted.current = true;
        setOpen(false);
      } catch {
        setHasFailed(true);
      }
    });
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setHasFailed(false);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Delete ${noun}`}>
          <Trash2Icon aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          // After a delete, this button goes away together with the page it is on.
          if (!isDeleted.current) return;
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this {noun}?</AlertDialogTitle>
          <AlertDialogDescription>This can&apos;t be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        {hasFailed && (
          <Alert variant="destructive">Couldn&apos;t delete the {noun}. Try again.</Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={confirm} aria-busy={isDeleting}>
            {isDeleting && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
