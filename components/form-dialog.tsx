"use client";

import { useEffect, useRef, useState } from "react";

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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { addBackStep } from "@/lib/back-step";
import { useLeaveWarning } from "@/lib/hooks/use-leave-warning";

/**
 * An open dialog with a form. It asks before it throws away what was typed, also on the browser's
 * Back button. Before a reload, the browser asks.
 */
export function FormDialog({
  title,
  description,
  isDirty,
  onClose,
  returnFocus,
  children,
}: {
  title: string;
  description: string;
  isDirty: boolean;
  onClose: () => void;
  /** Called after closing. */
  returnFocus: (event: Event) => void;
  children: React.ReactNode;
}) {
  const [isConfirming, setIsConfirming] = useState(false);
  const lastFocused = useRef<Element | null>(null);
  useLeaveWarning(isDirty);

  /** Returns whether the form stays open. */
  function close(): boolean {
    if (!isDirty) {
      onClose();
      return false;
    }
    lastFocused.current = document.activeElement;
    setIsConfirming(true);
    return true;
  }

  // Back closes what is on top, which can be the question.
  const onBack = useRef(close);
  useEffect(() => {
    onBack.current = () => {
      if (!isConfirming) return close();
      setIsConfirming(false);
      return true;
    };
  });
  useEffect(() => addBackStep(() => onBack.current()), []);

  return (
    <>
      <Dialog
        open
        onOpenChange={close}
      >
        <DialogContent onCloseAutoFocus={returnFocus}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
      <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
        <AlertDialogContent
          onCloseAutoFocus={() => {
            // Gone after "Discard", and then the dialog above returns focus.
            if (lastFocused.current instanceof HTMLElement) lastFocused.current.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
            <AlertDialogDescription>What you typed has not been saved.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={onClose}>Discard</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function FormSkeleton({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="sr-only">
        {label}
      </p>
      <Skeleton className="h-9 touch:h-11" />
      <Skeleton className="h-20" />
      <Skeleton className="h-9 touch:h-11" />
    </div>
  );
}
