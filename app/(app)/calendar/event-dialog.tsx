"use client";

import { CircleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { FormDialog, FormSkeleton } from "@/components/form-dialog";
import { Alert } from "@/components/ui/alert";
import type { OwnEvent } from "@/db/queries/own-events";
import { actionError } from "@/lib/action-error";

import type { ActionResult } from "../tasks/actions";
import { loadEventAction } from "./actions";
import { EventForm } from "./event-form";

/** Adds an event on `day` when `eventId` is null, and otherwise loads that event and edits it. */
export function EventDialog({
  eventId,
  day,
  timeZone,
  onClose,
  onSaved,
  returnFocus,
}: {
  eventId: string | null;
  day: string;
  timeZone: string;
  onClose: () => void;
  /** Gets the day on which the event now starts. */
  onSaved: (day: string) => void;
  /** Called after closing. */
  returnFocus: (event: Event) => void;
}) {
  const [isDirty, setIsDirty] = useState(false);
  const formProps = { day, timeZone, onDirty: () => setIsDirty(true), onSaved };

  return (
    <FormDialog
      title={eventId === null ? "New event" : "Edit event"}
      description="Only the title and the times are required."
      isDirty={isDirty}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      {eventId === null ? (
        <EventForm event={null} {...formProps} />
      ) : (
        <EditForm eventId={eventId} {...formProps} />
      )}
    </FormDialog>
  );
}

/** When the dialog opened, only its Close button was there, so it has the focus. */
const focusTitle = (input: HTMLInputElement | null) => input?.focus();

function EditForm({
  eventId,
  ...formProps
}: { eventId: string } & Omit<React.ComponentProps<typeof EventForm>, "event">) {
  const [result, setResult] = useState<ActionResult<OwnEvent> | null>(null);
  useEffect(() => {
    // Ignores the answer if the dialog was closed before it arrived.
    let isCurrent = true;
    loadEventAction(eventId)
      .catch((reason) => ({
        ok: false as const,
        error: actionError(
          reason,
          "This event couldn't load. Check your connection, then open it again.",
        ),
      }))
      .then((loaded) => {
        if (isCurrent) setResult(loaded);
      });
    return () => {
      isCurrent = false;
    };
  }, [eventId]);

  if (result === null) return <FormSkeleton label="Loading the event" />;
  if (!result.ok) {
    return (
      <Alert variant="destructive">
        <CircleAlertIcon aria-hidden />
        {result.error}
      </Alert>
    );
  }
  return <EventForm event={result.data} titleRef={focusTitle} {...formProps} />;
}
