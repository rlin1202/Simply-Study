"use client";

import { CircleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { FormDialog, FormSkeleton } from "@/components/form-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { OwnEvent } from "@/db/queries/own-events";
import { actionError } from "@/lib/action-error";
import { formatDate } from "@/lib/calendar/agenda";

import type { ActionResult } from "../tasks/actions";
import { loadEventAction } from "./actions";
import { EventForm } from "./event-form";

/** What the student chose to edit. */
export type EditedEvent = {
  /** The row in the day agenda, whose button gets the focus back. */
  itemKey: string;
  eventId: string;
  /** Which date of the series was chosen. Empty for a one-time event and for a changed date. */
  occurrence: string;
  /** On which it starts. With an event over midnight, the calendar can be on the day after. */
  firstDay: string;
  seriesId: string | null;
};

/** Which row the form is for. `occurrence` is null for the whole row. */
type Target = { eventId: string; occurrence: string | null };

/** Adds an event on `day` when `edited` is null, and otherwise loads that event and edits it. */
export function EventDialog({
  edited,
  day,
  timeZone,
  onClose,
  onSaved,
  returnFocus,
}: {
  edited: EditedEvent | null;
  day: string;
  timeZone: string;
  onClose: () => void;
  /** Gets the day to show now: the one on which the event starts, or `day` for a whole series. */
  onSaved: (day: string) => void;
  /** Called after closing. */
  returnFocus: (event: Event) => void;
}) {
  const [isDirty, setIsDirty] = useState(false);
  const [target, setTarget] = useState<Target | null>(
    edited && !edited.seriesId ? { eventId: edited.eventId, occurrence: null } : null,
  );
  const formProps = { day, timeZone, onDirty: () => setIsDirty(true), onSaved };
  const isAsking = edited !== null && target === null;

  return (
    <FormDialog
      title={edited === null ? "New event" : isAsking ? "Edit a repeating event" : "Edit event"}
      description={
        isAsking ? "What do you want to change?" : "Only the title and the times are required."
      }
      isDirty={isDirty}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      {edited === null ? (
        <EventForm event={null} {...formProps} />
      ) : target === null ? (
        <div className="flex flex-col gap-2">
          <Button
            variant="outline"
            onClick={() =>
              setTarget({ eventId: edited.eventId, occurrence: edited.occurrence || null })
            }
          >
            Only {formatDate(edited.firstDay, { weekday: "long", month: "long", day: "numeric" })}
          </Button>
          <Button
            variant="outline"
            onClick={() => setTarget({ eventId: edited.seriesId!, occurrence: null })}
          >
            All dates
          </Button>
        </div>
      ) : (
        <EditForm target={target} {...formProps} />
      )}
    </FormDialog>
  );
}

/** When the dialog opened, only its Close button was there, so it has the focus. */
const focusTitle = (input: HTMLInputElement | null) => input?.focus();

function EditForm({
  target: { eventId, occurrence },
  ...formProps
}: { target: Target } & Omit<React.ComponentProps<typeof EventForm>, "event" | "occurrence">) {
  const [result, setResult] = useState<ActionResult<OwnEvent> | null>(null);
  useEffect(() => {
    // Ignores the answer if the dialog was closed before it arrived.
    let isCurrent = true;
    loadEventAction(eventId, occurrence)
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
  }, [eventId, occurrence]);

  if (result === null) return <FormSkeleton label="Loading the event" />;
  if (!result.ok) {
    return (
      <Alert variant="destructive">
        <CircleAlertIcon aria-hidden />
        {result.error}
      </Alert>
    );
  }
  return <EventForm event={result.data} occurrence={occurrence} titleRef={focusTitle} {...formProps} />;
}
