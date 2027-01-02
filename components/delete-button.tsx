"use client";

import { cn } from "cn";
import { Trash2Icon } from "lucide-react";
import { useLayoutEffect, useState } from "react";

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

/** A delete button that asks before it deletes. */
export function DeleteButton({
  id,
  name,
  question,
  explanation,
  disabled,
  className = "ml-auto",
  confirmLabel = "Delete",
  onConfirm,
  alternative,
}: {
  id?: string;
  /** What it deletes, for a screen reader. */
  name: string;
  question: string;
  explanation: string;
  /** It keeps the keyboard focus, which comes back here when the question closes. */
  disabled: boolean;
  className?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  /** Another thing that can be deleted instead, such as all of them. */
  alternative?: { label: string; onConfirm: () => void };
}) {
  const [isOpen, setIsOpen] = useState(false);
  // Next.js keeps a page that you leave, so an open question would still be there on return.
  useLayoutEffect(() => () => setIsOpen(false), []);

  return (
    <AlertDialog open={isOpen} onOpenChange={(next) => setIsOpen(next && !disabled)}>
      <AlertDialogTrigger asChild>
        <Button
          id={id}
          variant="ghost"
          size="icon"
          aria-label={`Delete ${name}`}
          className={cn("aria-disabled:cursor-default aria-disabled:opacity-50", className)}
          aria-disabled={disabled || undefined}
        >
          <Trash2Icon aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{question}</AlertDialogTitle>
          <AlertDialogDescription className="break-words">{explanation}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          {alternative && (
            <AlertDialogAction onClick={alternative.onConfirm}>{alternative.label}</AlertDialogAction>
          )}
          <AlertDialogAction onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
