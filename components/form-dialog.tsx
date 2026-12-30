"use client";

import { useRef, useState } from "react";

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

/** An open dialog with a form. It asks before it throws away what was typed. */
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

  return (
    <>
      <Dialog
        open
        onOpenChange={() => {
          if (!isDirty) return onClose();
          lastFocused.current = document.activeElement;
          setIsConfirming(true);
        }}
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
