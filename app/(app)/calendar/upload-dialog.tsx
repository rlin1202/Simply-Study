"use client";

import { UploadIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { UploadedCalendar } from "@/db/queries/calendar-import";
import type { UploadPreview } from "@/lib/calendar/upload-preview";

import { UploadChecklist } from "./upload-checklist";
import { UploadForm, type UploadTarget } from "./upload-form";

/** Imports an .ics file in two steps: choose the file, then choose the events. */
export function UploadDialog({ calendars }: { calendars: UploadedCalendar[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [review, setReview] = useState<{ target: UploadTarget; preview: UploadPreview } | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  // Once the events are on their way, closing the dialog would no longer stop them.
  const [isSaving, setIsSaving] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);

  function close() {
    setIsOpen(false);
    setIsConfirming(false);
    setReview(null);
  }
  // Next.js hides a page instead of unmounting it, so Back would otherwise leave this open.
  useLayoutEffect(() => close, []);

  return (
    <>
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (isSaving) return;
          if (open) setIsOpen(true);
          else if (review && review.preview.rows.length > 0) setIsConfirming(true);
          else close();
        }}
      >
        <DialogTrigger asChild>
          <Button variant="outline" aria-label="Import" className="max-sm:px-2.5">
            <UploadIcon aria-hidden />
            <span className="max-sm:hidden">Import</span>
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle ref={title} tabIndex={-1}>
              {review ? "Choose what to import" : "Import a calendar"}
            </DialogTitle>
            <DialogDescription>
              {review
                ? "Nothing is saved until you confirm."
                : "Add events from an .ics file, for example from Canvas or Google Calendar."}
            </DialogDescription>
          </DialogHeader>
          {review ? (
            <UploadChecklist
              {...review}
              onSaving={setIsSaving}
              onImported={() => {
                close();
                toast.success(review.target.calendarId ? "Calendar updated" : "Calendar imported");
              }}
              onClose={close}
            />
          ) : (
            <UploadForm
              calendars={calendars}
              onPreview={(target, preview) => {
                setReview({ target, preview });
                // The button that was pressed goes away with the first step.
                title.current?.focus();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            title.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this import?</AlertDialogTitle>
            <AlertDialogDescription>None of these events have been saved.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep choosing</AlertDialogCancel>
            <AlertDialogAction onClick={close}>Discard</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
