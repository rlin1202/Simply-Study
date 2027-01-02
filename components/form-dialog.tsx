"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";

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

const OPEN_LAYERS = '[data-slot$="-content"][data-state="open"]';

/** Closes what is open over the form, such as its date picker. Returns whether there was anything. */
function closeLayerAbove(form: Element | null): boolean {
  // Each layer is added at the end of the page, so what comes after the form is above it.
  const isAbove = (layer: Element) =>
    form !== null && Boolean(form.compareDocumentPosition(layer) & Node.DOCUMENT_POSITION_FOLLOWING);
  if (![...document.querySelectorAll(OPEN_LAYERS)].some(isAbove)) return false;
  // Radix knows which one is on top, and closes that on Escape.
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  return true;
}

const TYPED = {
  title: "Discard your changes?",
  text: "What you typed has not been saved.",
  keep: "Keep editing",
};

/** Whether this is inside an open form, such as the link dialog of a task's description. */
const IsInForm = createContext(false);

/**
 * An open dialog with a form. It asks before it throws away what was typed, also on the browser's
 * Back button. Before a reload, the browser asks. Render it only while it is open.
 */
export function FormDialog({
  title,
  description,
  isDirty,
  isLocked = false,
  question = TYPED,
  titleRef,
  focusFirst,
  onClose,
  returnFocus,
  children,
}: {
  title: string;
  description: string;
  isDirty: boolean;
  /** Keeps the form open, for a save that closing could no longer stop. */
  isLocked?: boolean;
  /** What is asked before the form closes, for one where nothing was typed. */
  question?: { title: string; text: string; keep: string };
  /** For a form with steps, where the button that had the focus can be gone. */
  titleRef?: React.Ref<HTMLHeadingElement>;
  /** For a form whose first button isn't where the student starts, such as one above a text. */
  focusFirst?: () => void;
  onClose: () => void;
  /** Called after closing. */
  returnFocus: (event: Event) => void;
  children: React.ReactNode;
}) {
  const [isConfirming, setIsConfirming] = useState(false);
  // Saving to go on with an empty form can end while the question is open. Nothing is left to ask.
  if (isConfirming && !isDirty) setIsConfirming(false);
  const lastFocused = useRef<Element | null>(null);
  useLeaveWarning(isDirty);

  /** Returns whether the form stays open. */
  function close(): boolean {
    if (isLocked) return true;
    if (!isDirty) {
      onClose();
      return false;
    }
    lastFocused.current = document.activeElement;
    setIsConfirming(true);
    return true;
  }

  // Back closes what is on top, which can also be the question or a date picker.
  const content = useRef<HTMLDivElement>(null);
  const onBack = useRef(close);
  useEffect(() => {
    onBack.current = () => {
      // Not with Escape: Radix misses that in the first moment, and a second Back can come right away.
      if (isConfirming) {
        setIsConfirming(false);
        return true;
      }
      return closeLayerAbove(content.current) || close();
    };
  });
  // There is one step for all open forms. The lowest has it, and closes those above it first.
  const isAboveForm = useContext(IsInForm);
  useEffect(() => (isAboveForm ? undefined : addBackStep(() => onBack.current())), [isAboveForm]);

  return (
    <>
      <Dialog
        open
        onOpenChange={close}
      >
        <DialogContent
          ref={content}
          onOpenAutoFocus={(event) => {
            if (!focusFirst) return;
            event.preventDefault();
            focusFirst();
          }}
          onCloseAutoFocus={returnFocus}
        >
          <DialogHeader>
            <DialogTitle ref={titleRef} tabIndex={titleRef ? -1 : undefined}>
              {title}
            </DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <IsInForm value>{children}</IsInForm>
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
            <AlertDialogTitle>{question.title}</AlertDialogTitle>
            <AlertDialogDescription>{question.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{question.keep}</AlertDialogCancel>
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
