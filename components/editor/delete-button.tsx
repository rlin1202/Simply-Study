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
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/** For the bar of an open document. */
export function DeleteButton({
  noun,
  onDelete,
}: {
  noun: string;
  /** Deletes the item and leaves its page. */
  onDelete: () => Promise<void>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        variant="ghost"
        size="icon"
        aria-label={`Delete ${noun}`}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        <Trash2Icon aria-hidden />
      </Button>
      <DeleteDialog
        noun={noun}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        onDelete={onDelete}
        returnFocus={(isDeleted) => {
          // After a delete, this button goes away together with the page it is on.
          if (isDeleted) document.getElementById("main-content")?.focus();
          else button.current?.focus();
        }}
      />
    </>
  );
}

/** Asks first, and stays open with a message if deleting fails. */
export function DeleteDialog({
  noun,
  isOpen,
  onOpenChange,
  onDelete,
  returnFocus,
}: {
  noun: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onDelete: () => Promise<void>;
  /** Called after closing. */
  returnFocus: (isDeleted: boolean) => void;
}) {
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
        onOpenChange(false);
      } catch {
        setHasFailed(true);
      }
    });
  }

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(next) => {
        onOpenChange(next);
        setHasFailed(false);
      }}
    >
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus(isDeleted.current);
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this {noun}?</AlertDialogTitle>
          <AlertDialogDescription>You can undo this right after.</AlertDialogDescription>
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
