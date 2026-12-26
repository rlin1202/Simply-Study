"use client";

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
  name,
  question,
  explanation,
  disabled,
  className = "ml-auto",
  onConfirm,
}: {
  /** What it deletes, for a screen reader. */
  name: string;
  question: string;
  explanation: string;
  disabled: boolean;
  className?: string;
  onConfirm: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // Next.js keeps a page that you leave, so an open question would still be there on return.
  useLayoutEffect(() => () => setIsOpen(false), []);

  return (
    <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Delete ${name}`}
          className={className}
          disabled={disabled}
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
          <AlertDialogAction onClick={onConfirm}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
