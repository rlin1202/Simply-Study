"use client";

import { UploadIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import type { UploadedCalendar } from "@/db/queries/calendar-import";
import type { UploadPreview } from "@/lib/calendar/upload-preview";

import { UploadChecklist } from "./upload-checklist";
import { UploadForm, type UploadTarget } from "./upload-form";

const DISCARD = {
  title: "Discard this import?",
  text: "None of these events have been saved.",
  keep: "Keep choosing",
};

/** Imports an .ics file in two steps: choose the file, then choose the events. */
export function UploadDialog({ calendars }: { calendars: UploadedCalendar[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [review, setReview] = useState<{ target: UploadTarget; preview: UploadPreview } | null>(null);
  // Once the events are on their way, closing the dialog would no longer stop them.
  const [isSaving, setIsSaving] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function close() {
    setIsOpen(false);
    setReview(null);
  }
  // Next.js hides a page instead of unmounting it, so leaving would otherwise keep this open.
  useLayoutEffect(() => close, []);

  return (
    <>
      <Button
        ref={trigger}
        variant="outline"
        aria-label="Import"
        aria-haspopup="dialog"
        className="max-sm:px-2.5"
        onClick={() => setIsOpen(true)}
      >
        <UploadIcon aria-hidden />
        <span className="max-sm:hidden">Import</span>
      </Button>
      {isOpen && (
        <FormDialog
          title={review ? "Choose what to import" : "Import a calendar"}
          description={
            review
              ? "Nothing is saved until you confirm."
              : "Add events from an .ics file, for example from Canvas or Google Calendar."
          }
          titleRef={title}
          isDirty={review !== null && review.preview.rows.length > 0}
          isLocked={isSaving}
          question={DISCARD}
          onClose={close}
          returnFocus={() => trigger.current?.focus()}
        >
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
        </FormDialog>
      )}
    </>
  );
}
