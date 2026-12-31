"use client";

import { cn } from "cn";
import { CircleAlertIcon, FileIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { UploadedCalendar } from "@/db/queries/calendar-import";
import { actionError } from "@/lib/action-error";
import type { UploadPreview } from "@/lib/calendar/upload-preview";
import { MAX_FILE_BYTES } from "@/lib/ics/limits";

import { previewUploadAction } from "./actions";

/** What to import, and into which calendar. Null makes a new one. */
export type UploadTarget = { file: File; calendarId: string | null };

const NEW_CALENDAR = "new";

/** Step 1. Asks where the events should go only if there is a calendar that could be updated. */
export function UploadForm({
  calendars,
  onPreview,
}: {
  calendars: UploadedCalendar[];
  onPreview: (target: UploadTarget, preview: UploadPreview) => void;
}) {
  const id = useId();
  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState(calendars.length === 0 ? NEW_CALENDAR : "");
  const [error, setError] = useState<{ message: string; field: "file" | "target" } | null>(null);
  const [isPending, startTransition] = useTransition();
  // Closing the dialog removes this form, and an answer that arrives later must not reopen it.
  const isShown = useRef(false);
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);

  function refuse(field: "file" | "target", message: string) {
    setError({ field, message });
    document.getElementById(`${id}-${field}`)?.focus();
  }
  const errorFor = (field: "file" | "target") =>
    error?.field === field
      ? { "aria-invalid": true, "aria-describedby": `${id}-error` }
      : undefined;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    // The button stays enabled, because disabling it would drop the keyboard focus.
    if (isPending) return;
    if (!file) return refuse("file", "Choose an .ics file.");
    // Next.js would refuse a much larger request without saying why.
    if (file.size > MAX_FILE_BYTES) {
      return refuse(
        "file",
        "This file is larger than 2 MB. Export a shorter time span and try again.",
      );
    }
    if (!target) return refuse("target", "Choose where the events should go.");

    const calendarId = target === NEW_CALENDAR ? null : target;
    const form = new FormData();
    form.set("file", file);
    form.set("calendarId", calendarId ?? "");
    setError(null);
    startTransition(async () => {
      try {
        const result = await previewUploadAction(form);
        if (!isShown.current) return;
        if (result.ok) onPreview({ file, calendarId }, result.data);
        else setError({ field: "file", message: result.error });
      } catch (reason) {
        setError({
          field: "file",
          message: actionError(
            reason,
            "The file couldn't be sent. Check your connection and try again.",
          ),
        });
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {error && (
        <Alert id={`${id}-error`} variant="destructive">
          <CircleAlertIcon aria-hidden />
          {error.message}
        </Alert>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Calendar file</span>
        {/* The browser's own control can't be styled, so its label is the button. */}
        <div className="flex min-w-0 items-center gap-3">
          <input
            id={`${id}-file`}
            type="file"
            accept=".ics,text/calendar"
            {...errorFor("file")}
            className="peer sr-only"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setError(null);
            }}
          />
          <label
            htmlFor={`${id}-file`}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
            )}
          >
            <FileIcon aria-hidden />
            Choose a file
          </label>
          <span dir="auto" className="min-w-0 truncate text-sm text-muted-foreground">
            {file?.name ?? "No file yet"}
          </span>
        </div>
      </div>
      {calendars.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-target`}>Update a calendar or add a new one?</Label>
          <Select
            value={target}
            onValueChange={(next) => {
              setTarget(next);
              setError(null);
            }}
          >
            <SelectTrigger id={`${id}-target`} {...errorFor("target")}>
              <SelectValue placeholder="Choose" />
            </SelectTrigger>
            <SelectContent>
              {calendars.map((calendar) => (
                <SelectItem key={calendar.id} value={calendar.id}>
                  Update existing: <bdi>{calendar.name}</bdi>
                </SelectItem>
              ))}
              <SelectItem value={NEW_CALENDAR}>Import as new calendar</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        Canvas files can be up to 24 hours behind, and they leave out to-do items that aren&apos;t
        graded.
      </p>
      <DialogFooter>
        <Button type="submit" aria-busy={isPending}>
          {isPending && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
          Preview events
        </Button>
      </DialogFooter>
    </form>
  );
}
